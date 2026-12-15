"""Convert the training checkpoint best_model.pth to best_model.onnx.

The ONNX file is what production uses: it runs on ONNX Runtime (no PyTorch),
which is faster on Render's small CPU, starts faster and uses far less memory.
It contains only the weights (~45 MB instead of ~134 MB with optimizer state).

Needs PyTorch locally (only for this conversion):
    pip install torch torchvision onnx onnxruntime
    python scripts/export_onnx.py models/best_model.pth models/best_model.onnx
"""

import argparse
import json
import os
import sys

import numpy as np

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, PROJECT_ROOT)

from chess_recognition.tile_classifier import load_torch_model  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("checkpoint", nargs="?", default=os.path.join(PROJECT_ROOT, "models", "best_model.pth"))
    parser.add_argument("output", nargs="?", default=os.path.join(PROJECT_ROOT, "models", "best_model.onnx"))
    args = parser.parse_args()

    import onnx
    import onnxruntime as ort
    import torch

    model, names = load_torch_model(args.checkpoint)
    sample = torch.randn(64, 3, 50, 50)
    torch.onnx.export(
        model, sample, args.output,
        input_names=["input"], output_names=["logits"],
        dynamic_axes={"input": {0: "tiles"}, "logits": {0: "tiles"}},
        opset_version=17, dynamo=False,
    )

    exported = onnx.load(args.output)
    entry = exported.metadata_props.add()
    entry.key, entry.value = "class_names", json.dumps(names)
    onnx.save(exported, args.output)

    session = ort.InferenceSession(args.output, providers=["CPUExecutionProvider"])
    with torch.inference_mode():
        expected = model(sample).numpy()
    actual = session.run(None, {"input": sample.numpy()})[0]
    max_diff = float(np.abs(expected - actual).max())
    same_argmax = bool((expected.argmax(1) == actual.argmax(1)).all())
    print(f"Saved {args.output} ({os.path.getsize(args.output) / 1e6:.1f} MB); "
          f"max logit difference vs PyTorch = {max_diff:.2e}; same predictions = {same_argmax}")
    if max_diff > 1e-3 or not same_argmax:
        raise SystemExit("ONNX output does not match PyTorch")


if __name__ == "__main__":
    main()
