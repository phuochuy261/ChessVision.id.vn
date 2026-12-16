import { useAnalysisProgress } from '../../lib/gameAnalysis';

/** Bottom-left card while a whole game is being analysed on this device. */
export default function AnalysisProgressToast() {
  const progress = useAnalysisProgress();
  if (!progress) return null;
  const finishing = progress.done >= progress.total;
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div role="status" className="fixed bottom-20 left-4 z-[65] w-[min(300px,calc(100vw-2rem))] rounded-lg border border-white/10 bg-bg-panel px-3.5 py-3 shadow-xl lg:bottom-4">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold text-white">{finishing ? 'Đang lưu kết quả…' : 'Đang phân tích ván cờ'}</span>
        <span className="font-mono text-xs tabular-nums text-[#aaa]">{progress.done}/{progress.total}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-brand-primary transition-[width] duration-300" style={{ width: `${pct}%` }} /></div>
      <p className="mt-1.5 text-[11px] text-[#888]">Stockfish đang chạy trên CPU máy bạn, đừng đóng tab.</p>
    </div>
  );
}
