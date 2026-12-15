# Chess recognition model

Do not commit model files (`*.pth`, `*.onnx`) to Git. Convert `best_model.pth` with `python scripts/export_onnx.py`, upload `best_model.onnx` to a Hugging Face model repository and set Render's `MODEL_URL` to its direct download URL.

Expected runtime location: `/opt/models/best_model.onnx`.
Locally, `models/best_model.onnx` (preferred) or `models/best_model.pth` is found automatically.
