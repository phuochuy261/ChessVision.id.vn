"""OpenCV board localisation, validation and perspective rectification."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

import cv2
import numpy as np

BOARD_SIZE = 400


class BoardDetectionError(RuntimeError):
    """Raised when an image does not contain a sufficiently reliable board."""


@dataclass
class DetectionCandidate:
    corners: np.ndarray
    confidence: float
    method: str
    warnings: list[str] = field(default_factory=list)


def read_bgr(image: str | Path | np.ndarray) -> np.ndarray:
    if isinstance(image, (str, Path)):
        path = Path(image)
        if not path.is_file():
            raise FileNotFoundError(f"Image file not found: {path}")
        data = np.fromfile(str(path), dtype=np.uint8)
        value = cv2.imdecode(data, cv2.IMREAD_UNCHANGED)
    elif isinstance(image, np.ndarray):
        value = image
    else:
        raise TypeError("image must be a path or numpy.ndarray")
    if value is None or value.size == 0:
        raise ValueError("Image is empty or unreadable")
    if value.dtype != np.uint8:
        raise ValueError("Image dtype must be uint8")
    if value.ndim == 2:
        value = cv2.cvtColor(value, cv2.COLOR_GRAY2BGR)
    elif value.ndim == 3 and value.shape[2] == 4:
        value = cv2.cvtColor(value, cv2.COLOR_BGRA2BGR)
    elif value.ndim != 3 or value.shape[2] != 3:
        raise ValueError("Image shape must be HxW, HxWx3 or HxWx4")
    return np.ascontiguousarray(value)


def order_points(points: np.ndarray) -> np.ndarray:
    pts = np.asarray(points, dtype=np.float32)
    if pts.shape != (4, 2) or not np.isfinite(pts).all():
        raise ValueError("Four finite corner points with shape (4, 2) are required")
    result = np.empty((4, 2), dtype=np.float32)
    sums, diffs = pts.sum(axis=1), np.diff(pts, axis=1).ravel()
    result[0], result[2] = pts[np.argmin(sums)], pts[np.argmax(sums)]
    result[1], result[3] = pts[np.argmin(diffs)], pts[np.argmax(diffs)]
    if len(np.unique(result, axis=0)) != 4:
        raise ValueError("Corner points are degenerate")
    return result


def warp_board(image_bgr: np.ndarray, corners: np.ndarray) -> np.ndarray:
    source = order_points(corners)
    destination = np.float32([[0, 0], [399, 0], [399, 399], [0, 399]])
    matrix = cv2.getPerspectiveTransform(source, destination)
    return cv2.warpPerspective(image_bgr, matrix, (BOARD_SIZE, BOARD_SIZE))


def _checker_score(board: np.ndarray) -> float:
    lab = cv2.cvtColor(board, cv2.COLOR_BGR2LAB).astype(np.float32)
    samples: list[np.ndarray] = []
    for row in range(8):
        for col in range(8):
            y, x = row * 50, col * 50
            # Corners avoid most piece silhouettes and coordinate labels.
            patches = [lab[y+5:y+13, x+5:x+13], lab[y+5:y+13, x+37:x+45],
                       lab[y+37:y+45, x+5:x+13], lab[y+37:y+45, x+37:x+45]]
            samples.append(np.median(np.concatenate([p.reshape(-1, 3) for p in patches]), axis=0))
    cells = np.asarray(samples).reshape(8, 8, 3)
    even = cells[(np.indices((8, 8)).sum(axis=0) % 2) == 0]
    odd = cells[(np.indices((8, 8)).sum(axis=0) % 2) == 1]
    separation = np.linalg.norm(np.median(even, axis=0) - np.median(odd, axis=0))
    spread = np.mean(np.linalg.norm(even - np.median(even, axis=0), axis=1)) + np.mean(
        np.linalg.norm(odd - np.median(odd, axis=0), axis=1))
    return float(np.clip((separation - 0.25 * spread) / 45.0, 0.0, 1.0))


def _grid_score(board: np.ndarray) -> float:
    gray = cv2.cvtColor(board, cv2.COLOR_BGR2GRAY).astype(np.float32)
    gx = np.mean(np.abs(np.diff(gray, axis=1)), axis=0)
    gy = np.mean(np.abs(np.diff(gray, axis=0)), axis=1)
    boundary = np.array([49, 99, 149, 199, 249, 299, 349])
    def ratio(profile: np.ndarray) -> float:
        signal = np.mean([profile[max(0, i-2):i+3].max() for i in boundary])
        return float(np.clip((signal / (np.mean(profile) + 1e-6) - 0.8) / 2.5, 0, 1))
    return (ratio(gx) + ratio(gy)) / 2.0


def _geometry_score(corners: np.ndarray, image_shape: tuple[int, ...]) -> float:
    pts = order_points(corners)
    widths = [np.linalg.norm(pts[1]-pts[0]), np.linalg.norm(pts[2]-pts[3])]
    heights = [np.linalg.norm(pts[3]-pts[0]), np.linalg.norm(pts[2]-pts[1])]
    ratio = np.mean(widths) / max(np.mean(heights), 1.0)
    square = max(0.0, 1.0 - abs(np.log(ratio)) / 0.35)
    area_ratio = abs(cv2.contourArea(pts)) / float(image_shape[0] * image_shape[1])
    size = float(np.clip((area_ratio - 0.04) / 0.20, 0, 1))
    return 0.7 * square + 0.3 * size


def _score_candidate(image: np.ndarray, corners: np.ndarray, method: str) -> DetectionCandidate:
    warped = warp_board(image, corners)
    geometry = _geometry_score(corners, image.shape)
    checker = _checker_score(warped)
    grid = _grid_score(warped)
    confidence = 0.25 * geometry + 0.45 * checker + 0.30 * grid
    warnings = []
    if checker < 0.35: warnings.append("weak_checkerboard_pattern")
    if grid < 0.25: warnings.append("weak_8x8_grid_pattern")
    return DetectionCandidate(order_points(corners), float(confidence), method, warnings)


def _contour_candidates(image: np.ndarray, edges: np.ndarray) -> list[DetectionCandidate]:
    contours, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    minimum = image.shape[0] * image.shape[1] * 0.04
    result: list[DetectionCandidate] = []
    for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:100]:
        if cv2.contourArea(contour) < minimum:
            break
        perimeter = cv2.arcLength(contour, True)
        approx = cv2.approxPolyDP(contour, 0.02 * perimeter, True)
        if len(approx) == 4 and cv2.isContourConvex(approx):
            try: result.append(_score_candidate(image, approx[:, 0, :], "contour"))
            except (ValueError, cv2.error): pass
    return result


def _line_candidate(image: np.ndarray, edges: np.ndarray) -> tuple[list[DetectionCandidate], np.ndarray]:
    visual = image.copy()
    threshold = max(50, min(image.shape[:2]) // 10)
    lines = cv2.HoughLinesP(edges, 1, np.pi/180, threshold=threshold,
                            minLineLength=min(image.shape[:2])//5, maxLineGap=12)
    horizontal: list[float] = []
    vertical: list[float] = []
    if lines is not None:
        for x1, y1, x2, y2 in np.asarray(lines).reshape(-1, 4):
            angle = abs(np.degrees(np.arctan2(y2-y1, x2-x1)))
            if angle < 12 or angle > 168:
                horizontal.append((y1+y2)/2); color = (0, 200, 0)
            elif 78 < angle < 102:
                vertical.append((x1+x2)/2); color = (255, 100, 0)
            else: continue
            cv2.line(visual, (x1,y1), (x2,y2), color, 1, cv2.LINE_AA)
    def cluster(values: list[float], tolerance: float = 8.0) -> list[float]:
        groups: list[list[float]] = []
        for value in sorted(values):
            if not groups or value - np.mean(groups[-1]) > tolerance: groups.append([value])
            else: groups[-1].append(value)
        return [float(np.mean(group)) for group in groups]
    hs, vs = cluster(horizontal), cluster(vertical)
    candidates: list[DetectionCandidate] = []
    # Mobile chess apps commonly render the board flush against both screen
    # edges, so the left/right outer borders do not produce Hough lines. Use
    # the screen edges with pairs of horizontal grid lines that form a square.
    image_height, image_width = image.shape[:2]
    if image_height > image_width and len(hs) >= 2:
        for top_index in range(len(hs) - 1):
            for bottom_index in range(top_index + 1, len(hs)):
                top, bottom = hs[top_index], hs[bottom_index]
                board_height = bottom - top
                if not 0.94 <= board_height / max(image_width - 1, 1) <= 1.06:
                    continue
                points = np.float32([[0, top], [image_width - 1, top],
                                     [image_width - 1, bottom], [0, bottom]])
                try:
                    candidates.append(_score_candidate(image, points, "mobile_full_width"))
                except (ValueError, cv2.error):
                    pass
    # A digital board has nine near-equally spaced horizontal and vertical boundaries.
    for axis_x, axis_y in ((vs, hs),):
        if len(axis_x) < 2 or len(axis_y) < 2: continue
        minimum_span = min(image.shape[:2]) * 0.2
        def spans(axis: list[float]) -> list[tuple[float, float, float]]:
            values = [(axis[start], axis[end], axis[end]-axis[start])
                      for start in range(len(axis)-1) for end in range(start+1, len(axis))
                      if axis[end]-axis[start] >= minimum_span]
            # Prevent UI-rich screenshots from causing a combinatorial explosion.
            return sorted(values, key=lambda value: value[2], reverse=True)[:120]
        for left, right, width in spans(axis_x):
            for top, bottom, height in spans(axis_y):
                if not 0.88 <= width/max(height,1) <= 1.12: continue
                pts = np.float32([[left,top], [right,top], [right,bottom], [left,bottom]])
                candidates.append(_score_candidate(image, pts, "hough_grid"))
    return sorted(candidates, key=lambda c: c.confidence, reverse=True)[:20], visual


def _save_debug(directory: Path, stages: dict[str, np.ndarray], candidate: DetectionCandidate,
                input_mode: str, method: str) -> list[str]:
    directory.mkdir(parents=True, exist_ok=True)
    files: list[str] = []
    for name, image in stages.items():
        path = directory / name
        if not cv2.imwrite(str(path), image): raise OSError(f"Cannot save debug image: {path}")
        files.append(str(path))
    data = {"input_mode": input_mode, "method": method, "corners": candidate.corners.tolist(),
            "confidence": candidate.confidence, "warnings": candidate.warnings}
    json_path = directory / "detection.json"
    json_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    files.append(str(json_path))
    return files


def detect_board(image: str | Path | np.ndarray, method: Literal["auto", "grid", "contour"] = "auto",
                 min_confidence: float = 0.70, save_debug: bool = False,
                 output_dir: str | Path | None = None) -> dict[str, Any]:
    if method not in {"auto", "grid", "contour"}: raise ValueError("method must be auto, grid or contour")
    if not 0 <= min_confidence <= 1: raise ValueError("min_confidence must be in [0, 1]")
    original = read_bgr(image)
    gray = cv2.cvtColor(original, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)
    line_candidates, line_visual = _line_candidate(original, edges)
    contour_candidates = _contour_candidates(original, edges)
    candidates = ({"grid": line_candidates, "contour": contour_candidates}.get(method)
                  if method != "auto" else line_candidates + contour_candidates)
    if not candidates: raise BoardDetectionError("No chessboard candidate found; use cropped/manual mode")
    selected = max(candidates, key=lambda item: item.confidence)
    if selected.confidence < min_confidence:
        raise BoardDetectionError(f"Board confidence {selected.confidence:.3f} is below {min_confidence:.3f}; use cropped/manual mode")
    warped = warp_board(original, selected.corners)
    candidate_visual = original.copy()
    for candidate in sorted(candidates, key=lambda c: c.confidence, reverse=True)[:15]:
        cv2.polylines(candidate_visual, [candidate.corners.astype(np.int32)], True, (0, 180, 255), 2)
    selected_visual = original.copy()
    cv2.polylines(selected_visual, [selected.corners.astype(np.int32)], True, (0, 255, 0), 3)
    grid_overlay = warped.copy()
    for pos in range(0, 401, 50):
        cv2.line(grid_overlay, (min(pos,399),0), (min(pos,399),399), (0,0,255), 1)
        cv2.line(grid_overlay, (0,min(pos,399)), (399,min(pos,399)), (0,0,255), 1)
    stages = {"01_original.png": original, "02_grayscale.png": gray, "03_blurred.png": blurred,
              "04_canny_edges.png": edges, "05_hough_lines.png": line_visual,
              "06_candidate_quadrilaterals.png": candidate_visual, "07_selected_corners.png": selected_visual,
              "08_warped_board.png": warped, "09_grid_overlay.png": grid_overlay}
    debug_files = _save_debug(Path(output_dir or "outputs/debug"), stages, selected, "screenshot", selected.method) if save_debug else []
    return {"board_rgb": cv2.cvtColor(warped, cv2.COLOR_BGR2RGB), "corners": selected.corners.tolist(),
            "confidence": selected.confidence, "detection_method": selected.method,
            "warnings": selected.warnings, "debug_files": debug_files}


def normalize_cropped_board(image: str | Path | np.ndarray) -> np.ndarray:
    bgr = read_bgr(image)
    height, width = bgr.shape[:2]
    ratio = width / height
    if not 0.90 <= ratio <= 1.10:
        raise BoardDetectionError(f"Cropped image is not sufficiently square ({width}x{height})")
    side = min(width, height)
    x, y = (width-side)//2, (height-side)//2
    square = bgr[y:y+side, x:x+side]
    # Use the same perspective sampling path as screenshot detection. INTER_AREA
    # noticeably softens digital piece sprites when a 500-600 px manual crop is
    # reduced to 400 px, while the detector path uses warpPerspective/linear.
    corners = np.float32([[0, 0], [side - 1, 0], [side - 1, side - 1], [0, side - 1]])
    normalized = warp_board(square, corners)
    return cv2.cvtColor(normalized, cv2.COLOR_BGR2RGB)


def manual_warp(image: str | Path | np.ndarray, points: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(warp_board(read_bgr(image), points), cv2.COLOR_BGR2RGB)
