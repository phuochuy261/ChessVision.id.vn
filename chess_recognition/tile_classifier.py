"""ResNet-18 tile classifier: batched 64-tile classification.

Two model formats are supported:

* ``.onnx`` (production): runs on ONNX Runtime, no PyTorch needed. Faster on a
  small CPU and much lighter in memory/startup time. Class names are stored in
  the ONNX metadata (``class_names``). Create it with ``scripts/export_onnx.py``.
* ``.pth`` (training checkpoint): needs PyTorch + torchvision, imported lazily.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Callable

import numpy as np

# ImageNet normalisation used during training (torchvision Normalize).
_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(1, 3, 1, 1)
_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(1, 3, 1, 1)

# path -> (predict_logits(batch_nchw_float32) -> logits ndarray, class_names)
_CACHE: dict[str, tuple[Callable[[np.ndarray], np.ndarray], list[str]]] = {}


def split_tiles(board_rgb: np.ndarray) -> list[np.ndarray]:
    if not isinstance(board_rgb, np.ndarray) or board_rgb.dtype != np.uint8 or board_rgb.shape != (400, 400, 3):
        raise ValueError("board must be RGB uint8 with shape (400, 400, 3)")
    tiles = [board_rgb[r*50:(r+1)*50, c*50:(c+1)*50] for r in range(8) for c in range(8)]
    if len(tiles) != 64 or any(tile.shape != (50, 50, 3) for tile in tiles):
        raise RuntimeError("Failed to split board into 64 exact tiles")
    return tiles


def preprocess_tiles(tiles: list[np.ndarray]) -> np.ndarray:
    """Same as torchvision Resize((50,50)) + ToTensor + Normalize for 50x50 RGB tiles.

    Tiles are already 50x50, so Resize is the identity.
    """
    batch = np.stack(tiles).astype(np.float32) / 255.0          # N,H,W,C
    batch = batch.transpose(0, 3, 1, 2)                          # N,C,H,W
    return np.ascontiguousarray((batch - _MEAN) / _STD, dtype=np.float32)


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


def load_torch_model(checkpoint_path: str | Path):
    """Build the ResNet-18 from a .pth checkpoint (used for .pth inference and ONNX export)."""
    import torch
    from torchvision.models import resnet18

    checkpoint = torch.load(str(checkpoint_path), map_location="cpu", weights_only=True, mmap=True)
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
    model.eval()
    return model, names


def _load_onnx(path: str):
    import onnxruntime as ort

    options = ort.SessionOptions()
    threads = int(os.environ.get("ONNX_THREADS", "1") or 1)
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])
    raw_names = session.get_modelmeta().custom_metadata_map.get("class_names")
    if not raw_names: raise ValueError("ONNX model has no class_names metadata; re-export with scripts/export_onnx.py")
    names = json.loads(raw_names)
    if len(names) != 13: raise ValueError(f"Expected 13 classes, found {len(names)}")
    input_name = session.get_inputs()[0].name
    return (lambda batch: session.run(None, {input_name: batch})[0]), names


def _load_pth(path: str):
    import torch

    model, names = load_torch_model(path)

    def predict(batch: np.ndarray) -> np.ndarray:
        with torch.inference_mode():
            return model(torch.from_numpy(batch)).numpy()

    return predict, names


def load_classifier(checkpoint_path: str | Path, device: Any = None) -> tuple[Callable[[np.ndarray], np.ndarray], list[str]]:
    path = str(Path(checkpoint_path).resolve())
    if path in _CACHE: return _CACHE[path]
    loaded = _load_onnx(path) if path.lower().endswith(".onnx") else _load_pth(path)
    _CACHE[path] = loaded
    return loaded


def _softmax(logits: np.ndarray) -> np.ndarray:
    shifted = logits - logits.max(axis=1, keepdims=True)
    exp = np.exp(shifted)
    return exp / exp.sum(axis=1, keepdims=True)


def classify_tiles(board_rgb: np.ndarray, checkpoint_path: str | Path, confidence_threshold: float = 0.60,
                   device: Any = None) -> list[dict[str, Any]]:
    if not 0 <= confidence_threshold <= 1: raise ValueError("confidence_threshold must be in [0, 1]")
    predict, names = load_classifier(checkpoint_path, device)
    probabilities = _softmax(np.asarray(predict(preprocess_tiles(split_tiles(board_rgb))), dtype=np.float32))
    indices = np.argsort(-probabilities, axis=1, kind="stable")[:, :3]
    predictions = []
    for index in range(64):
        top3 = [{"class_name": names[int(class_index)], "confidence": float(probabilities[index, class_index])}
                for class_index in indices[index]]
        predictions.append({"row": index//8, "col": index%8, "raw_image_position": index,
                            "class_name": top3[0]["class_name"], "confidence": top3[0]["confidence"],
                            "uncertain": top3[0]["confidence"] < confidence_threshold, "top3": top3})
    return predictions
