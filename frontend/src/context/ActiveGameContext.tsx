import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useActiveGame, type ActiveGame } from '../lib/online';

interface ActiveGameValue {
  /** The game in progress, or null. */
  game: (ActiveGame & { gameId: string }) | null;
  /** Seconds left to come back before losing (null when not away). */
  secondsLeft: number | null;
  /** Engine help (analysis, play vs computer, recognition, opening book) is off. */
  aiLocked: boolean;
}

const ActiveGameContext = createContext<ActiveGameValue>({ game: null, secondsLeft: null, aiLocked: false });

export function ActiveGameProvider({ children }: { children: ReactNode }) {
  const active = useActiveGame();
  const game = active?.gameId && active.playing ? (active as ActiveGame & { gameId: string }) : null;
  const [now, setNow] = useState(() => Date.now());
  const away = game?.awayMs != null;
  useEffect(() => {
    if (!away) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [away]);
  const value = useMemo<ActiveGameValue>(() => ({
    game,
    secondsLeft: game?.awayMs != null ? Math.max(0, Math.ceil((game.awayMs - (now - game.receivedAt)) / 1000)) : null,
    aiLocked: Boolean(game),
  }), [game, now]);
  return <ActiveGameContext.Provider value={value}>{children}</ActiveGameContext.Provider>;
}

export const useActiveGameStatus = () => useContext(ActiveGameContext);
