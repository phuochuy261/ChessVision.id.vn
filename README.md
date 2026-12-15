# ChessVision.id.vn - Web deployment

This is the deployment copy of ChessVision:

- `frontend/`: React/Vite website for Cloudflare Pages.
- `src/`, `prisma/`, `scripts/`, `chess_recognition/`: API, Stockfish and image recognition for Render.
- `Dockerfile` and `render.yaml`: Render Free configuration.

## 1. Push this directory to GitHub

The `.gitignore` excludes `.env`, databases, Windows executables and `*.pth`. Never commit secrets or your local user database.

## 2. Convert and upload the model (best_model.onnx)

Production runs the tile classifier on ONNX Runtime instead of PyTorch: about 1.7x faster per image, ~0.4 s instead of ~4 s to load, ~180 MB instead of ~400 MB RAM, and a much smaller Docker image. Results are identical to the PyTorch model.

1. Put `best_model.pth` in `models/`, then on your machine:
   `pip install -r requirements-export.txt` and `python scripts/export_onnx.py`
   This writes `models/best_model.onnx` (~45 MB) and checks it matches PyTorch.
2. Upload `best_model.onnx` to a public Hugging Face model repository and copy its direct URL:
   `https://huggingface.co/USERNAME/MODEL/resolve/main/best_model.onnx`
3. Set Render's `MODEL_URL` to that URL **before** deploying this version (a `.pth` URL no longer works in production).

## 3. Deploy the API on Render

1. Render Dashboard -> New -> Blueprint.
2. Connect this GitHub repository; Render reads `render.yaml`.
3. Enter `MODEL_URL` when requested.
4. Copy the service URL shown in Render. The current service is `https://chessvision-api-1a73.onrender.com` (`chessvision-api.onrender.com` has no server).
5. Open `/health` to verify the API.

## 4. Deploy the frontend on Cloudflare Pages

1. Workers & Pages -> Create -> Pages -> connect the same GitHub repository.
2. Root directory: `frontend`.
3. Build command: `npm run build`.
4. Build output directory: `dist`.
5. Add `VITE_API_URL=https://chessvision-api-1a73.onrender.com` (the exact Render URL from step 3).
6. Deploy and add `chessvision.id.vn` plus `www.chessvision.id.vn` as custom domains.

## Important free-tier limits

- Render sleeps after inactivity; the first request (often the login) can take about a minute while the service wakes up and downloads the model.
- Image recognition runs in one Python worker that stays loaded between requests (requests are queued one at a time). It stops after 15 idle minutes (`RECOGNITION_IDLE_MS`) to free memory; the next image restarts it in under a second.
- Accounts are stored in Neon PostgreSQL (`DATABASE_URL`). Accounts created earlier in the old SQLite database were not migrated and must register again.
- The filesystem is temporary, so `best_model.pth` is downloaded from `MODEL_URL` on every start. If `MODEL_URL` is missing on the service, board recognition fails with a missing-model error.
- Prefer Online Stockfish on the website. Windows `.exe` engines cannot run inside Render's Linux container; the npm Stockfish package is the lightweight local fallback.

## Running locally

1. Copy `.env.example` to `.env` and fill in `DATABASE_URL` with the Neon PostgreSQL connection string (a `file:` SQLite URL does not work) and a long random `JWT_SECRET`.
2. Copy `best_model.pth` into `models/` (git-ignored) and export `models/best_model.onnx` as in step 2 above. `models/best_model.onnx` is preferred automatically, then `best_model.pth`; `CHESS_MODEL_PATH` can point elsewhere.
3. Install Python dependencies (OpenCV, ONNX Runtime): `pip install -r requirements.txt`. Use `requirements-export.txt` instead if you also want to run the `.pth` model or export it.
4. Backend: `npm ci`, `npx prisma generate`, then `npm run dev:server`.
5. Frontend: enter `frontend`, run `npm ci`, then `npm run dev` (it calls `http://localhost:5000`).

## Local verification

Backend: `npm ci`, `npx prisma generate`, then `npm run build`.

Frontend: enter `frontend`, run `npm ci`, then `npm run build`.
