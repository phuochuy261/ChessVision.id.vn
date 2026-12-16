import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Swords, X } from 'lucide-react';
import { useActiveGameStatus } from '../../context/ActiveGameContext';

/** Pages where an engine or an opening book could help during a game. */
export function isAiPath(pathname: string, hash = ''): boolean {
  if (pathname.startsWith('/analysis') || pathname === '/recognition' || pathname === '/openings' || pathname === '/online/setup') return true;
  if (pathname === '/play/computer' || pathname === '/play/practice') return true;
  return pathname === '/dashboard' && hash === '#pgn-analysis';
}

const GRACE_SECONDS = 30;

/** Ring that empties as the time to come back runs out. */
function CountdownRing({ seconds, size = 44 }: { seconds: number; size?: number }) {
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  const urgent = seconds <= 10;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={3} className="text-white/10" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={3} strokeLinecap="round"
          stroke={urgent ? '#ef4444' : 'var(--color-brand-primary)'} strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, seconds / GRACE_SECONDS))} style={{ transition: 'stroke-dashoffset .25s linear' }} />
      </svg>
      <span className={`absolute inset-0 grid place-items-center font-mono text-sm font-bold tabular-nums ${urgent ? 'text-red-400' : 'text-white'}`}>{seconds}</span>
    </div>
  );
}

/**
 * Shown on every page except the game itself while the player has a game in
 * progress: a popup the first time (e.g. after reopening the site), then a
 * small bar that stays until they go back.
 */
export function ActiveGameNotice() {
  const { game, secondsLeft } = useActiveGameStatus();
  const location = useLocation();
  const navigate = useNavigate();
  // Remembered for the tab, so the popup does not come back on every page.
  const [dismissedFor, setDismissed] = useState<string | null>(() => sessionStorage.getItem('activeGamePopup'));
  const setDismissedFor = (id: string) => { sessionStorage.setItem('activeGamePopup', id); setDismissed(id); };
  const onGamePage = game && location.pathname === `/online/game/${game.gameId}`;

  // Esc closes the popup (the bar stays).
  const showPopup = Boolean(game && !onGamePage && dismissedFor !== game.gameId);
  useEffect(() => {
    if (!showPopup || !game) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDismissedFor(game.gameId); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showPopup, game]);

  if (!game || onGamePage) return null;
  const back = () => navigate(`/online/game/${game.gameId}`);
  const away = secondsLeft != null;

  if (showPopup) {
    return (
      <div className="fixed inset-0 z-[70] grid place-items-center bg-black/55 p-4 backdrop-blur-sm">
        <div role="alertdialog" aria-modal="true" aria-labelledby="active-game-title" className="ui-surface-enter w-full max-w-sm overflow-hidden rounded-2xl border border-white/10 bg-bg-panel shadow-2xl">
          <div className="relative bg-gradient-to-br from-brand-primary/25 via-brand-primary/5 to-transparent px-6 pb-4 pt-6 text-center">
            <button type="button" onClick={() => setDismissedFor(game.gameId)} aria-label="Đóng" className="absolute right-3 top-3 rounded-lg p-1.5 text-[#888] hover:bg-white/[0.06] hover:text-white"><X size={16} /></button>
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-primary/20 text-brand-primary"><Swords size={26} /></div>
            <h2 id="active-game-title" className="mt-3 text-lg font-bold text-white">Bạn đang có trận đấu dở</h2>
            <p className="mt-1 text-sm text-[#999]">Với <b className="text-white">{game.opponent}</b> · bạn cầm quân {game.color === 'w' ? 'Trắng' : 'Đen'}</p>
          </div>
          <div className="px-6 pb-6">
            {away ? (
              <div className="flex items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-3">
                <CountdownRing seconds={secondsLeft!} />
                <p className="text-xs leading-5 text-red-200">Trận đang <b>tạm dừng</b> chờ bạn. Quay lại trong <b>{secondsLeft} giây</b>, nếu không bạn sẽ bị <b>xử thua</b>.</p>
              </div>
            ) : (
              <p className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-xs text-[#aaa]">Trận vẫn đang diễn ra ở một tab khác.</p>
            )}
            <button type="button" onClick={back} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-primary py-3 text-sm font-bold text-[#111] shadow-lg shadow-brand-primary/20 transition hover:bg-brand-primary-hover">
              Vào lại trận ngay <ArrowRight size={16} />
            </button>
            <p className="mt-3 text-center text-[11px] text-[#777]">Trong lúc đấu, các tính năng có AI/Stockfish bị khóa.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[55] flex justify-center px-3 lg:bottom-5">
      <button type="button" onClick={back}
        className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl border px-3 py-2.5 text-left shadow-2xl backdrop-blur-xl transition hover:scale-[1.01] ${away ? 'border-red-500/40 bg-[#2a1717]/90' : 'border-brand-primary/40 bg-bg-panel/90'}`}>
        {away ? <CountdownRing seconds={secondsLeft!} size={38} /> : <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-primary/20 text-brand-primary"><Swords size={18} /><span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-ping rounded-full bg-brand-primary" /></span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-white">Trận đấu dở với {game.opponent}</span>
          <span className={`block truncate text-[11px] ${away ? 'text-red-300' : 'text-[#999]'}`}>{away ? `Đang tạm dừng · còn ${secondsLeft}s để quay lại` : 'Đang diễn ra'}</span>
        </span>
        <span className="shrink-0 rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-bold text-[#111]">Vào lại</span>
      </button>
    </div>
  );
}

/** Replaces an engine page while a game is in progress. */
export function AiLockScreen() {
  const { game, secondsLeft } = useActiveGameStatus();
  const navigate = useNavigate();
  if (!game) return null;
  return (
    <div className="ui-fade-in mx-auto mt-6 max-w-md rounded-2xl border border-white/[0.08] bg-bg-panel p-7 text-center sm:mt-12">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-amber-500/15 text-amber-300"><Lock size={28} /></div>
      <h1 className="mt-4 text-xl font-bold text-white">Tính năng AI đang bị khóa</h1>
      <p className="mt-2 text-sm leading-6 text-[#999]">Bạn đang có trận online dở với <b className="text-white">{game.opponent}</b>. Để công bằng, phân tích, chơi với máy, nhận diện bàn cờ và sách khai cuộc tạm khóa cho tới khi trận kết thúc.</p>
      {secondsLeft != null && <p className="mt-3 text-sm font-semibold text-red-300">Còn {secondsLeft} giây để quay lại trước khi bị xử thua.</p>}
      <button type="button" onClick={() => navigate(`/online/game/${game.gameId}`)} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-bold text-[#111] hover:bg-brand-primary-hover">
        Quay lại trận <ArrowRight size={16} />
      </button>
    </div>
  );
}
