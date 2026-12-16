import { useRecognitionProgress } from '../../lib/boardRecognition';

/** Bottom-left progress card while AI recognises a chessboard image, matching AnalysisProgressToast. */
export default function RecognitionProgressToast() {
  const progress = useRecognitionProgress();
  if (!progress) return null;
  return (
    <div role="status" className="fixed bottom-20 left-4 z-[65] w-[min(300px,calc(100vw-2rem))] rounded-lg border border-white/10 bg-bg-panel px-3.5 py-3 shadow-xl lg:bottom-4">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="truncate font-semibold text-white">{progress.stage}</span>
        <span className="shrink-0 font-mono text-xs tabular-nums text-[#aaa]">
          {progress.percent}%{progress.elapsedSec > 0 ? ` · ${progress.elapsedSec}s` : ''}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-brand-primary transition-[width] duration-300"
          style={{ width: `${progress.percent}%` }}
        />
      </div>
      <p className="mt-1.5 text-[11px] text-[#888]">{progress.hint}</p>
    </div>
  );
}
