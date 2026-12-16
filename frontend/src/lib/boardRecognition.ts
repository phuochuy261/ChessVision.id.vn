import { useEffect, useState } from 'react';
import { api } from './api';

export interface RecognitionProgress {
  percent: number;
  stage: string;
  hint: string;
  elapsedSec: number;
}

export interface PredictFenResult {
  fen: string;
  debug?: {
    orientation?: 'white' | 'black';
    orientationAmbiguous?: boolean;
    [key: string]: unknown;
  };
}

let current: RecognitionProgress | null = null;
const listeners = new Set<(p: RecognitionProgress | null) => void>();

function emit(next: RecognitionProgress | null) {
  current = next;
  listeners.forEach((fn) => fn(next));
}

export function useRecognitionProgress(): RecognitionProgress | null {
  const [state, setState] = useState<RecognitionProgress | null>(current);
  useEffect(() => {
    listeners.add(setState);
    setState(current);
    return () => { listeners.delete(setState); };
  }, []);
  return state;
}

/**
 * Call `/api/games/predict-fen` while publishing smooth, stage-based progress
 * (real upload progress 0–25%, then timed AI stages 25–95%, then 100% on completion).
 */
export async function predictFenWithProgress(
  imageBase64: string,
  orientation: 'auto' | 'white' | 'black' = 'auto',
): Promise<PredictFenResult> {
  const startedAt = Date.now();
  let uploadPct = 0;
  let uploadDone = false;

  const computeStage = (): RecognitionProgress => {
    const elapsedMs = Date.now() - startedAt;
    const elapsedSec = Math.floor(elapsedMs / 1000);

    if (!uploadDone) {
      const pct = Math.max(4, Math.min(25, Math.round(uploadPct * 0.25)));
      return {
        percent: pct,
        stage: 'Đang tải ảnh lên…',
        hint: 'Đang gửi ảnh bàn cờ đến máy chủ AI.',
        elapsedSec,
      };
    }

    // Smoothly approach 95% while waiting for the server/ONNX inference.
    const aiSeconds = elapsedMs / 1000;
    const pct = Math.min(95, Math.round(25 + 70 * (1 - Math.exp(-aiSeconds / 6))));

    if (aiSeconds < 2.2) {
      return {
        percent: pct,
        stage: 'Đang dò khung bàn cờ…',
        hint: 'AI đang tìm 4 góc và cắt 64 ô bàn cờ.',
        elapsedSec,
      };
    }
    if (aiSeconds < 9) {
      return {
        percent: pct,
        stage: 'AI đang nhận diện quân cờ…',
        hint: 'Đang phân loại từng quân và xác định hướng bàn cờ.',
        elapsedSec,
      };
    }
    return {
      percent: pct,
      stage: 'Đang hoàn tất nhận diện…',
      hint: 'Máy chủ có thể đang khởi động lại hoặc bận, vui lòng chờ thêm chút.',
      elapsedSec,
    };
  };

  emit(computeStage());
  const timer = window.setInterval(() => emit(computeStage()), 250);

  try {
    const res = await api.post(
      '/api/games/predict-fen',
      { imageBase64, orientation },
      {
        onUploadProgress: (evt) => {
          if (evt.total && evt.total > 0) {
            uploadPct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
            if (uploadPct >= 100) uploadDone = true;
          } else {
            uploadPct = 100;
            uploadDone = true;
          }
          emit(computeStage());
        },
      },
    );
    window.clearInterval(timer);
    const data = res.data?.data as PredictFenResult | undefined;
    if (!data?.fen) throw new Error('AI không trả về FEN');

    emit({
      percent: 100,
      stage: 'Nhận diện xong!',
      hint: 'Đã đọc xong thế cờ từ ảnh.',
      elapsedSec: Math.max(1, Math.floor((Date.now() - startedAt) / 1000)),
    });
    window.setTimeout(() => {
      if (current?.percent === 100) emit(null);
    }, 450);

    return data;
  } catch (err) {
    window.clearInterval(timer);
    emit(null);
    throw err;
  }
}
