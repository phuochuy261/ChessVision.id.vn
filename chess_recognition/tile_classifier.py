"""ResNet-18 checkpoint loading and batched 64-tile classification."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import torch
from PIL import Image
from torchvision import transforms
from torchvision.models import resnet18

TRANSFORM = transforms.Compose([transforms.Resize((50, 50)), transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])])
_CACHE: dict[tuple[str, str], tuple[torch.nn.Module, list[str]]] = {}


def split_tiles(board_rgb: np.ndarray) -> list[np.ndarray]:
    if not isinstance(board_rgb, np.ndarray) or board_rgb.dtype != np.uint8 or board_rgb.shape != (400, 400, 3):
        raise ValueError("board must be RGB uint8 with shape (400, 400, 3)")
    tiles = [board_rgb[r*50:(r+1)*50, c*50:(c+1)*50] for r in range(8) for c in range(8)]
    if len(tiles) != 64 or any(tile.shape != (50, 50, 3) for tile in tiles):
        raise RuntimeError("Failed to split board into 64 exact tiles")
    return tiles


def _class_names(checkpoint: dict[str, Any]) -> list[str]:
    mapping = checkpoint.get("class_to_idx")
    names = checkpoint.get("class_names")
    if isinstance(mapping, dict):
        indexes = sorted(mapping.values())
        if indexes != list(range(len(mapping))): raise ValueError("class_to_idx indices must be contiguous")
        mapped = [name for name, _ in sorted(mapping.items(), key=lambda item: item[1])]
        if isinstance(names, (list, tuple)) and list(names) != mapped:
            raise ValueError("class_names and class_to_idx disagree")
        return mapped
    if isinstance(names, (list, tuple)) and names: return list(names)
    raise ValueError("Checkpoint must contain class_names or class_to_idx")


def load_classifier(checkpoint_path: str | Path, device: str | torch.device | None = None) -> tuple[torch.nn.Module, list[str]]:
    path = str(Path(checkpoint_path).resolve())
    actual_device = torch.device(device or ("cuda" if torch.cuda.is_available() else "cpu"))
    key = (path, str(actual_device))
    if key in _CACHE: return _CACHE[key]
    checkpoint = torch.load(path, map_location="cpu", weights_only=True, mmap=True)
    if not isinstance(checkpoint, dict): raise ValueError("Checkpoint must be a dictionary")
    if checkpoint.get("architecture", "resnet18").lower() != "resnet18": raise ValueError("Checkpoint architecture is not resnet18")
    names = _class_names(checkpoint)
    if len(names) != 13: raise ValueError(f"Expected 13 classes, found {len(names)}")
    state = checkpoint.get("model_state_dict") or checkpoint.get("state_dict")
    if not isinstance(state, dict): raise ValueError("Checkpoint has no model_state_dict")
    clean_state = {key.removeprefix("module."): value for key, value in state.items()}
    model = resnet18(weights=None)
    model.fc = torch.nn.Linear(model.fc.in_features, len(names))
    model.load_state_dict(clean_state, strict=True)
    model.to(actual_device).eval()
    _CACHE[key] = (model, names)
    return model, names


def classify_tiles(board_rgb: np.ndarray, checkpoint_path: str | Path, confidence_threshold: float = 0.60,
                   device: str | torch.device | None = None) -> list[dict[str, Any]]:
    if not 0 <= confidence_threshold <= 1: raise ValueError("confidence_threshold must be in [0, 1]")
    model, names = load_classifier(checkpoint_path, device)
    tensors = [TRANSFORM(Image.fromarray(tile, mode="RGB")) for tile in split_tiles(board_rgb)]
    batch = torch.stack(tensors).to(next(model.parameters()).device)
    with torch.inference_mode(): probabilities = torch.softmax(model(batch), dim=1).cpu()
    values, indices = probabilities.topk(3, dim=1)
    predictions = []
    for index in range(64):
        top3 = [{"class_name": names[int(class_index)], "confidence": float(value)}
                for value, class_index in zip(values[index], indices[index])]
        predictions.append({"row": index//8, "col": index%8, "raw_image_position": index,
                            "class_name": top3[0]["class_name"], "confidence": top3[0]["confidence"],
                            "uncertain": top3[0]["confidence"] < confidence_threshold, "top3": top3})
    return predictions
