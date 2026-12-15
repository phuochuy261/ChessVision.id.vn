import sys
import argparse
import json
import base64
import io
import os
import cv2
import numpy as np

cv2.setNumThreads(1)

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)
from chess_recognition.pipeline import recognize_chessboard

# -------------------------------------------------------------
# Chỉ dùng 1 model ResNet-18 (13 classes): best_model.onnx (ưu tiên) hoặc best_model.pth
# -------------------------------------------------------------
CLASS_TO_FEN = {
    "bishop_b": "b",
    "bishop_w": "B",
    "empty": " ",
    "king_b": "k",
    "king_w": "K",
    "knight_b": "n",
    "knight_w": "N",
    "pawn_b": "p",
    "pawn_w": "P",
    "queen_b": "q",
    "queen_w": "Q",
    "rook_b": "r",
    "rook_w": "R",
}


def _recognition_quality(result):
    """Rank alternative board normalizations by classifier confidence and margin."""
    predictions = result.get("predictions") or []
    if len(predictions) != 64:
        return float("-inf")
    confidences = []
    margins = []
    uncertain = 0
    for item in predictions:
        confidence = float(item.get("confidence", 0.0))
        top3 = item.get("top3") or []
        second = float(top3[1].get("confidence", 0.0)) if len(top3) > 1 else 0.0
        confidences.append(confidence)
        margins.append(max(0.0, confidence - second))
        uncertain += int(bool(item.get("uncertain")))
    return float(np.mean(confidences) + 0.15 * np.mean(margins) - 0.20 * uncertain / 64.0)


def _square_alignment_variants(image):
    """Generate small scale corrections for a hand crop with imperfect edges."""
    height, width = image.shape[:2]
    variants = [("cropped_original", image)]
    # Inset removes a thin UI/border strip left around the board.
    for fraction in (0.005, 0.01, 0.02):
        dx = max(1, round(width * fraction))
        dy = max(1, round(height * fraction))
        if width - 2 * dx >= 64 and height - 2 * dy >= 64:
            variants.append((f"cropped_inset_{fraction:.3f}", image[dy:height-dy, dx:width-dx]))
    # Outset compensates when the manual selection cuts a few outer pixels.
    for fraction in (0.005, 0.01, 0.02):
        dx = max(1, round(width * fraction))
        dy = max(1, round(height * fraction))
        padded = cv2.copyMakeBorder(image, dy, dy, dx, dx, cv2.BORDER_REPLICATE)
        variants.append((f"cropped_outset_{fraction:.3f}", padded))
    return variants

def resolve_model_path(base_dir="."):
    """Find the model: CHESS_MODEL_PATH (relative to project root), then models/, then root.

    best_model.onnx (ONNX Runtime, no PyTorch) is preferred over best_model.pth.
    """
    configured = os.environ.get("CHESS_MODEL_PATH", "").strip()
    candidates = []
    if configured:
        candidates.append(configured if os.path.isabs(configured) else os.path.join(base_dir, configured))
    candidates += [
        os.path.join(base_dir, "models", "best_model.onnx"),
        os.path.join(base_dir, "models", "best_model.pth"),
        os.path.join(base_dir, "best_model.onnx"),
        os.path.join(base_dir, "best_model.pth"),
    ]
    for candidate in candidates:
        if os.path.isfile(candidate):
            return candidate
    raise FileNotFoundError(
        "Không tìm thấy file mô hình (best_model.onnx hoặc best_model.pth). Đã tìm: " + ", ".join(candidates)
        + ". Hãy đặt file vào thư mục models/ hoặc cấu hình CHESS_MODEL_PATH / MODEL_URL."
    )


def grid_to_fen(grid):
    fen_rows = []
    for row in range(8):
        empty_count = 0
        row_str = ""
        for col in range(8):
            ch = grid[row][col]
            if ch == " ":
                empty_count += 1
            else:
                if empty_count > 0:
                    row_str += str(empty_count)
                    empty_count = 0
                row_str += ch
        if empty_count > 0:
            row_str += str(empty_count)
        fen_rows.append(row_str)
    return "/".join(fen_rows)


def normalize_grid_orientation(grid, orientation="white"):
    """Converts an image-order grid to standard rank-8/file-a FEN order."""
    if orientation == "white":
        return [row[:] for row in grid]
    if orientation == "black":
        return [list(reversed(row)) for row in reversed(grid)]
    raise ValueError("orientation must be 'white' or 'black'")


def orientation_plausibility_score(grid):
    """Scores how naturally colors are arranged in canonical FEN orientation."""
    score = 0.0
    white_king_count = 0
    black_king_count = 0
    piece_count = 0

    for row, rank in enumerate(grid):
        for piece in rank:
            if piece == " ":
                continue
            piece_count += 1
            is_white = piece.isupper()
            direction_score = (row - 3.5) if is_white else (3.5 - row)

            if piece.lower() == "p":
                score += direction_score * 1.5
                if row in (0, 7):
                    score -= 30.0
            else:
                score += direction_score * 0.2

            if piece == "K":
                white_king_count += 1
            elif piece == "k":
                black_king_count += 1

    score -= abs(white_king_count - 1) * 20.0
    score -= abs(black_king_count - 1) * 20.0
    return score / max(piece_count, 1)


def detect_grid_orientation(raw_grid):
    candidates = {
        "white": normalize_grid_orientation(raw_grid, "white"),
        "black": normalize_grid_orientation(raw_grid, "black"),
    }
    scores = {
        name: orientation_plausibility_score(grid)
        for name, grid in candidates.items()
    }
    selected = max(scores, key=scores.get)
    confidence_margin = abs(scores["white"] - scores["black"])
    return selected, scores, confidence_margin


def prediction_grid_to_result(raw_grid, orientation="white"):
    orientation_input = orientation
    orientation_scores = None
    orientation_confidence = None
    orientation_ambiguous = False

    if orientation == "auto":
        orientation, orientation_scores, orientation_confidence = detect_grid_orientation(raw_grid)
        orientation_ambiguous = orientation_confidence < 1.0

    normalized_grid = normalize_grid_orientation(raw_grid, orientation)
    final_fen = f"{grid_to_fen(normalized_grid)} w - - 0 1"
    return {
        "orientation_input": orientation_input,
        "orientation": orientation,
        "orientation_scores": orientation_scores,
        "orientation_confidence": orientation_confidence,
        "orientation_ambiguous": orientation_ambiguous,
        "raw_prediction_grid": raw_grid,
        "normalized_grid": normalized_grid,
        "fen": final_fen,
    }


def predict_board(image_bytes, base_dir=".", orientation="white", input_mode="auto"):
    """
    Ảnh đầu vào nên là đúng vùng 8x8 bàn cờ (đã crop tay):
    - Hàng 8 ở trên, cột a bên trái
    - Không còn khung UI / tọa độ a-h, 1-8 nếu có thể
    Code KHÔNG tự cắt bàn — chỉ chia đều ảnh thành 64 ô.
    """
    encoded = np.frombuffer(image_bytes, dtype=np.uint8)
    image = cv2.imdecode(encoded, cv2.IMREAD_COLOR)
    if image is None or image.size == 0:
        raise ValueError("Image is empty or unreadable")
    height, width = image.shape[:2]
    max_side = 1600
    if max(height, width) > max_side:
        scale = max_side / max(height, width)
        image = cv2.resize(image, (max(1, round(width * scale)), max(1, round(height * scale))), interpolation=cv2.INTER_AREA)
    if input_mode not in {"cropped", "screenshot"}:
        if input_mode != "auto":
            raise ValueError("input_mode must be auto, cropped or screenshot")
    checkpoint = resolve_model_path(base_dir)
    if input_mode == "auto":
        height, width = image.shape[:2]
        near_square = 0.88 <= width / height <= 1.12
        # Even a hand-cropped square can retain a border/coordinate strip or be
        # offset by a few pixels. Prefer geometric detection for both full
        # screenshots and square crops; direct 8x8 slicing is only a fallback.
        modes = ("screenshot",) if near_square else ("screenshot",)
        candidates = []
        errors = []
        for mode in modes:
            try:
                candidate = recognize_chessboard(image, checkpoint, input_mode=mode, orientation=orientation)
                candidates.append((_recognition_quality(candidate), mode, candidate))
            except Exception as exc:
                errors.append(f"{mode}: {exc}")
        if near_square:
            for variant_name, variant_image in _square_alignment_variants(image):
                try:
                    candidate = recognize_chessboard(
                        variant_image, checkpoint, input_mode="cropped", orientation=orientation
                    )
                    candidates.append((_recognition_quality(candidate), variant_name, candidate))
                except Exception as exc:
                    errors.append(f"{variant_name}: {exc}")
        if not candidates:
            raise ValueError("Không thể chuẩn hóa ảnh bàn cờ: " + "; ".join(errors))
        detected = next((item for item in candidates
                         if item[1] == "screenshot" and
                         float(item[2].get("board_detection_confidence", 0.0)) >= 0.70), None)
        if detected is not None:
            _, selected_mode, recognition = detected
        else:
            _, selected_mode, recognition = max(candidates, key=lambda item: item[0])
        recognition["warnings"] = list(recognition.get("warnings") or []) + [f"auto_selected_{selected_mode}"]
    else:
        recognition = recognize_chessboard(image, checkpoint, input_mode=input_mode, orientation=orientation)
    raw_names = recognition["raw_prediction_grid"]
    normalized_names = recognition["normalized_grid"]
    to_symbols = lambda grid: [[CLASS_TO_FEN[name] for name in row] for row in grid]
    return {
        "orientation_input": orientation,
        "orientation": recognition["orientation"],
        "orientation_scores": recognition["orientation_scores"],
        "orientation_confidence": recognition["orientation_confidence"],
        "orientation_ambiguous": "orientation_uncertain" in recognition["warnings"],
        "raw_prediction_grid": to_symbols(raw_names),
        "normalized_grid": to_symbols(normalized_names),
        "fen": recognition["full_fen"],
        "board_detection_confidence": recognition["board_detection_confidence"],
        "predictions": recognition["predictions"],
        "warnings": recognition["warnings"],
    }


def predict_board_fen(image_bytes, base_dir=".", orientation="white"):
    return predict_board(image_bytes, base_dir, orientation)["fen"]


def _decode_image_payload(raw):
    raw = (raw or "").strip()
    if raw.startswith("data:image"):
        raw = raw.split(",", 1)[1]
    return base64.b64decode(raw)


def serve(base_dir):
    """Persistent worker: one JSON request per stdin line, one JSON reply per stdout line.

    Request:  {"id": "...", "imageBase64": "...", "orientation": "auto"}
    Reply:    {"id": "...", "status": "success", ...result} or {"id": ..., "status": "error", "message": ...}
    The model is loaded once at startup, so each request only pays for recognition.
    """
    protocol = sys.stdout
    sys.stdout = sys.stderr  # stray prints from libraries must not corrupt the protocol

    def reply(payload):
        protocol.write(json.dumps(payload) + "\n")
        protocol.flush()

    try:
        from chess_recognition.tile_classifier import load_classifier
        load_classifier(resolve_model_path(base_dir))
        reply({"id": None, "status": "ready"})
    except Exception as exc:
        reply({"id": None, "status": "fatal", "message": str(exc)})
        return 1

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        request_id = None
        try:
            request = json.loads(line)
            request_id = request.get("id")
            orientation = str(request.get("orientation") or "auto")
            if orientation not in {"white", "black", "auto"}:
                raise ValueError("orientation must be 'white', 'black', or 'auto'")
            result = predict_board(_decode_image_payload(request.get("imageBase64")), base_dir=base_dir,
                                   orientation=orientation, input_mode=str(request.get("inputMode") or "auto"))
            reply({"id": request_id, "status": "success", **result})
        except Exception as exc:
            reply({"id": request_id, "status": "error", "message": str(exc)})
    return 0


if __name__ == "__main__":
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if "--serve" in sys.argv[1:]:
        sys.exit(serve(base_dir))
    try:
        parser = argparse.ArgumentParser(description="Predict a chess position from a board image")
        parser.add_argument("image", nargs="?", help="Image path or base64 data; stdin if omitted")
        parser.add_argument("--orientation", choices=("white", "black", "auto"), default="auto")
        parser.add_argument("--input-mode", choices=("auto", "cropped", "screenshot"), default="auto")
        parser.add_argument("--serve", action="store_true", help="Run as a persistent JSON-lines worker")
        args = parser.parse_args()

        if args.image and os.path.exists(args.image):
            with open(args.image, "rb") as f:
                img_bytes = f.read()
        else:
            img_bytes = _decode_image_payload(args.image if args.image else sys.stdin.read())

        result = predict_board(img_bytes, base_dir=base_dir, orientation=args.orientation, input_mode=args.input_mode)
        print(json.dumps({"status": "success", **result}))
    except Exception as e:
        print(json.dumps({"status": "error", "message": str(e)}))
        sys.exit(1)
