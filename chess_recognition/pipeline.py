"""End-to-end board detection, classification, orientation and FEN pipeline."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from .board_detector import detect_board, normalize_cropped_board, read_bgr
from .fen_builder import build_full_fen, build_piece_placement, validate_grid
from .orientation import normalize_orientation, resolve_orientation
from .tile_classifier import classify_tiles, split_tiles


def _save_cropped_debug(image: str | Path | np.ndarray, board_rgb: np.ndarray, directory: Path) -> list[str]:
    directory.mkdir(parents=True, exist_ok=True)
    original = read_bgr(image)
    overlay = cv2.cvtColor(board_rgb, cv2.COLOR_RGB2BGR)
    for pos in range(0, 401, 50):
        cv2.line(overlay, (min(pos,399),0), (min(pos,399),399), (0,0,255), 1)
        cv2.line(overlay, (0,min(pos,399)), (399,min(pos,399)), (0,0,255), 1)
    files = []
    for name, value in (("01_original.png", original), ("08_warped_board.png", cv2.cvtColor(board_rgb, cv2.COLOR_RGB2BGR)),
                        ("09_grid_overlay.png", overlay)):
        path = directory/name
        if not cv2.imwrite(str(path), value): raise OSError(f"Cannot save {path}")
        files.append(str(path))
    detection_path = directory/"detection.json"
    detection_path.write_text(json.dumps({"input_mode":"cropped", "method":"center_crop",
        "corners":None, "confidence":1.0, "warnings":[]}, indent=2), encoding="utf-8")
    files.append(str(detection_path))
    return files


def recognize_chessboard(image_path: str | Path | np.ndarray, checkpoint_path: str | Path,
                         input_mode: str = "screenshot", orientation: str = "auto",
                         detection_method: str = "auto", detection_min_confidence: float = 0.70,
                         tile_confidence_threshold: float = 0.60, save_debug: bool = False,
                         output_dir: str | Path | None = None, active_color: str = "w",
                         castling: str = "-", en_passant: str = "-", halfmove: int = 0,
                         fullmove: int = 1) -> dict[str, Any]:
    if input_mode not in {"cropped", "screenshot"}: raise ValueError("input_mode must be cropped or screenshot")
    debug_dir = Path(output_dir or "outputs/recognition")
    if input_mode == "screenshot":
        detection = detect_board(image_path, detection_method, detection_min_confidence, save_debug, debug_dir)
        board_rgb, confidence = detection["board_rgb"], detection["confidence"]
        debug_files, warnings = detection["debug_files"], list(detection["warnings"])
    else:
        board_rgb, confidence, warnings = normalize_cropped_board(image_path), 1.0, []
        debug_files = _save_cropped_debug(image_path, board_rgb, debug_dir) if save_debug else []
    predictions = classify_tiles(board_rgb, checkpoint_path, tile_confidence_threshold)
    if len(predictions) != 64: raise RuntimeError("Classifier did not return 64 predictions")
    raw_grid = [[predictions[r*8+c]["class_name"] for c in range(8)] for r in range(8)]
    orientation_result = resolve_orientation(raw_grid, orientation)
    normalized_grid = normalize_orientation(raw_grid, orientation_result["orientation"])
    if orientation_result["uncertain"]: warnings.append("orientation_uncertain")
    warnings.extend(validate_grid(normalized_grid, any(item["uncertain"] for item in predictions)))
    warnings = list(dict.fromkeys(warnings))
    piece_placement = build_piece_placement(normalized_grid)
    full_fen = build_full_fen(piece_placement, active_color, castling, en_passant, halfmove, fullmove)
    if save_debug:
        tile_dir = debug_dir/"tiles"; tile_dir.mkdir(parents=True, exist_ok=True)
        for index, tile in enumerate(split_tiles(board_rgb)):
            path = tile_dir/f"tile_{index//8}_{index%8}.png"
            cv2.imwrite(str(path), cv2.cvtColor(tile, cv2.COLOR_RGB2BGR)); debug_files.append(str(path))
        result_path = debug_dir/"recognition.json"
        result_path.write_text(json.dumps({"orientation_input":orientation, "orientation":orientation_result,
            "raw_prediction_grid":raw_grid, "normalized_grid":normalized_grid, "piece_placement":piece_placement,
            "full_fen":full_fen, "predictions":predictions, "warnings":warnings}, indent=2), encoding="utf-8")
        debug_files.append(str(result_path))
    return {"piece_placement":piece_placement, "full_fen":full_fen,
            "orientation":orientation_result["orientation"], "orientation_confidence":orientation_result["confidence"],
            "orientation_scores":orientation_result["scores"], "board_detection_confidence":confidence,
            "predictions":predictions, "warnings":warnings, "debug_files":debug_files,
            "raw_prediction_grid":raw_grid, "normalized_grid":normalized_grid}
