"""Board-view orientation normalization without changing piece colours."""

from __future__ import annotations

from typing import Any


def rotate_grid_180(grid: list[list[str]]) -> list[list[str]]:
    _validate_grid(grid)
    return [list(reversed(row)) for row in reversed(grid)]


def _validate_grid(grid: list[list[str]]) -> None:
    if len(grid) != 8 or any(len(row) != 8 for row in grid): raise ValueError("grid must be 8x8")


def normalize_orientation(grid: list[list[str]], orientation: str) -> list[list[str]]:
    _validate_grid(grid)
    if orientation == "white": return [row[:] for row in grid]
    if orientation == "black": return rotate_grid_180(grid)
    raise ValueError("orientation must be white or black")


def _plausibility(grid: list[list[str]]) -> float:
    score, pieces = 0.0, 0
    for row, rank in enumerate(grid):
        for name in rank:
            if name == "empty": continue
            pieces += 1
            white = name.endswith("_w")
            direction = row-3.5 if white else 3.5-row
            score += direction * (1.5 if name.startswith("pawn_") else 0.2)
            if name.startswith("pawn_") and row in (0, 7): score -= 30
    return score / max(pieces, 1)


def resolve_orientation(grid: list[list[str]], requested: str) -> dict[str, Any]:
    if requested in {"white", "black"}:
        return {"orientation": requested, "confidence": 1.0, "uncertain": False, "scores": None}
    if requested != "auto": raise ValueError("orientation must be white, black or auto")
    scores = {view: _plausibility(normalize_orientation(grid, view)) for view in ("white", "black")}
    selected = max(scores, key=scores.get)
    margin = abs(scores["white"] - scores["black"])
    # Piece layout is only a heuristic; never report certainty from a cropped board.
    confidence = min(0.95, 0.5 + margin / 12.0)
    return {"orientation": selected, "confidence": confidence, "uncertain": confidence < 0.70, "scores": scores}
