FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PYTHONUNBUFFERED=1 \
    PYTHON_PATH=/opt/venv/bin/python \
    CHESS_MODEL_PATH=/opt/models/best_model.pth

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv curl libglib2.0-0 libgl1 \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/venv

COPY requirements.txt ./
RUN /opt/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/venv/bin/pip install --no-cache-dir --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt

COPY package.json package-lock.json tsconfig.json ./
COPY prisma ./prisma
RUN npm ci --include=dev && ./node_modules/.bin/prisma generate

COPY src ./src
COPY scripts/predict_fen.py scripts/start-production.sh ./scripts/
COPY chess_recognition ./chess_recognition
RUN npm run build && mkdir -p /opt/models && chmod +x scripts/start-production.sh

EXPOSE 5000
CMD ["bash", "scripts/start-production.sh"]
