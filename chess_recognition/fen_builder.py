"""Piece-placement FEN construction and non-mutating recognition warnings."""

from __future__ import annotations

from collections import Counter

CLASS_TO_FEN = {"king_w":"K", "queen_w":"Q", "rook_w":"R", "bishop_w":"B", "knight_w":"N", "pawn_w":"P",
                "king_b":"k", "queen_b":"q", "rook_b":"r", "bishop_b":"b", "knight_b":"n", "pawn_b":"p", "empty":""}


def build_piece_placement(grid: list[list[str]]) -> str:
    if len(grid) != 8 or any(len(row) != 8 for row in grid): raise ValueError("grid must be 8x8")
    rows = []
    for row in grid:
        text, empty = "", 0
        for name in row:
            if name not in CLASS_TO_FEN: raise ValueError(f"Unknown class: {name}")
            symbol = CLASS_TO_FEN[name]
            if not symbol: empty += 1
            else:
                if empty: text += str(empty); empty = 0
                text += symbol
        if empty: text += str(empty)
        rows.append(text)
    return "/".join(rows)


def build_full_fen(piece_placement: str, active_color: str = "w", castling: str = "-",
                   en_passant: str = "-", halfmove: int = 0, fullmove: int = 1) -> str:
    if active_color not in {"w", "b"}: raise ValueError("active_color must be w or b")
    return f"{piece_placement} {active_color} {castling} {en_passant} {halfmove} {fullmove}"


def validate_grid(grid: list[list[str]], low_confidence_tiles: bool = False) -> list[str]:
    counts = Counter(name for row in grid for name in row)
    warnings = []
    for color, label in (("w", "white"), ("b", "black")):
        kings = counts[f"king_{color}"]
        if kings == 0: warnings.append(f"missing_{label}_king")
        elif kings > 1: warnings.append(f"multiple_{label}_kings")
        if counts[f"pawn_{color}"] > 8: warnings.append(f"too_many_{label}_pawns")
    if low_confidence_tiles: warnings.append("low_confidence_tiles")
    return warnings
