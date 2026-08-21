# ChessVision.id.vn - Web deployment

This is the deployment copy of ChessVision:

- `frontend/`: React/Vite website for Cloudflare Pages.
- `src/`, `prisma/`, `scripts/`, `chess_recognition/`: API, Stockfish and image recognition for Render.
- `Dockerfile` and `render.yaml`: Render Free configuration.

## 1. Push this directory to GitHub

The `.gitignore` excludes `.env`, databases, Windows executables and `*.pth`. Never commit secrets or your local user database.

## 2. Upload best_model.pth

Create a public Hugging Face model repository, upload `best_model.pth`, then copy its direct URL:

`https://huggingface.co/USERNAME/MODEL/resolve/main/best_model.pth`

Render will request this value as `MODEL_URL`.

## 3. Deploy the API on Render

1. Render Dashboard -> New -> Blueprint.
2. Connect this GitHub repository; Render reads `render.yaml`.
3. Enter `MODEL_URL` when requested.
4. Copy the service URL, normally `https://chessvision-api.onrender.com`.
5. Open `/health` to verify the API.

## 4. Deploy the frontend on Cloudflare Pages

1. Workers & Pages -> Create -> Pages -> connect the same GitHub repository.
2. Root directory: `frontend`.
3. Build command: `npm run build`.
4. Build output directory: `dist`.
5. Add `VITE_API_URL=https://YOUR-RENDER-SERVICE.onrender.com`.
6. Deploy and add `chessvision.id.vn` plus `www.chessvision.id.vn` as custom domains.

## Important free-tier limits

- Render sleeps after inactivity; the first request may be slow.
- Render Free has limited memory for PyTorch, so avoid concurrent image recognition.
- Its filesystem is temporary. SQLite accounts and game history can disappear after restarts. Use managed PostgreSQL later if permanent data is required.
- Prefer Online Stockfish on the website. Windows `.exe` engines cannot run inside Render's Linux container; the npm Stockfish package is the lightweight local fallback.

## Local verification

Backend: `npm ci`, `npx prisma generate`, then `npm run build`.

Frontend: enter `frontend`, run `npm ci`, then `npm run build`.
