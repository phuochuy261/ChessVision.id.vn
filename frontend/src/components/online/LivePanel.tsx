import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, RefreshCw } from 'lucide-react';
import { formatTimeControl, getSocket, request, type TimeControl } from '../../lib/online';
import { MiniBoard } from '../../lib/puzzles';

interface LiveUser { id: string; name: string; gameId: string | null }
interface LiveGame {
  id: string;
  white: { name: string; userId: string | null };
  black: { name: string; userId: string | null };
  timeControl: TimeControl; variant: string; moves: number; fen: string; startedMinutesAgo: number;
  tournament: { id: string; name: string } | null;
}
interface LiveData { users: LiveUser[]; totalUsers: number; guests: number; games: LiveGame[] }

/** Lobby: who is online now and the games being played, each one open to watch. */
export default function LivePanel({ meId }: { meId?: string }) {
  const navigate = useNavigate();
  const [data, setData] = useState<LiveData | null>(null);
  const [tab, setTab] = useState<'games' | 'users'>('games');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await request<{ ok: boolean } & LiveData>('lobby:live');
      if (res.ok) setData(res);
    } catch { /* offline: keep the last list */ }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 15000);
    const socket = getSocket();
    socket.on('connect', load);
    return () => { window.clearInterval(timer); socket.off('connect', load); };
  }, [load]);

  const games = data?.games ?? [];
  const users = data?.users ?? [];
  const name = (seat: { name: string; userId: string | null }) =>
    seat.userId ? <Link to={`/profile/${seat.userId}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{seat.name}</Link> : <span>{seat.name}</span>;

  return (
    <section className="rounded-lg border border-white/[0.07] bg-bg-card">
      <div className="flex items-center gap-1 border-b border-white/[0.06] px-3 py-2">
        {([['games', `Đang đấu (${games.length})`], ['users', `Đang online (${(data?.totalUsers ?? 0) + (data?.guests ?? 0)})`]] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)}
            className={`rounded-md px-2.5 py-1.5 text-sm font-semibold ${tab === id ? 'bg-white/[0.07] text-white' : 'text-[#8a8a8a] hover:text-white'}`}>{label}</button>
        ))}
        <button type="button" onClick={() => void load()} aria-label="Tải lại" title="Tải lại"
          className="ml-auto rounded-md p-1.5 text-[#888] hover:bg-white/[0.06] hover:text-white">
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {tab === 'games' ? (
        games.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-[#777]">Chưa có ván nào đang diễn ra.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {games.map((g) => (
              <div key={g.id} role="button" tabIndex={0} onClick={() => navigate(`/online/game/${g.id}`)}
                onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/online/game/${g.id}`); }}
                className="group cursor-pointer rounded-md border border-white/[0.06] p-2 transition hover:border-white/25">
                <div className="mb-1 truncate text-xs text-[#ccc]"><span className="mr-1 inline-block h-2 w-2 rounded-full border border-black/40 bg-[#111]" />{name(g.black)}</div>
                <div className="pointer-events-none"><MiniBoard fen={g.fen} /></div>
                <div className="mt-1 truncate text-xs text-[#ccc]"><span className="mr-1 inline-block h-2 w-2 rounded-full bg-white" />{name(g.white)}</div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#7d7d7d]">
                  <span className="truncate">{formatTimeControl(g.timeControl)}{g.variant === 'chess960' ? ' · 960' : ''} · nước {Math.ceil(g.moves / 2) || 0}</span>
                  <Eye size={13} className="shrink-0 text-[#888] group-hover:text-white" />
                </div>
                {g.tournament && <div className="truncate text-[11px] text-amber-300/80">{g.tournament.name}</div>}
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="p-2">
          {users.length === 0 && <p className="px-2 py-6 text-center text-sm text-[#777]">Chưa có thành viên nào online.</p>}
          <ul className="grid gap-0.5 sm:grid-cols-2 lg:grid-cols-3">
            {users.map((u) => (
              <li key={u.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/[0.03]">
                <span className={`h-2 w-2 shrink-0 rounded-full ${u.gameId ? 'bg-amber-400' : 'bg-brand-primary'}`} />
                <Link to={`/profile/${u.id}`} className="min-w-0 flex-1 truncate text-sm text-[#ddd] hover:underline">{u.name}{u.id === meId && <span className="text-[#777]"> (bạn)</span>}</Link>
                {u.gameId
                  ? <button type="button" onClick={() => navigate(`/online/game/${u.gameId}`)} className="shrink-0 text-xs text-amber-300 hover:underline">Đang đấu · xem</button>
                  : <span className="shrink-0 text-xs text-[#777]">Rảnh</span>}
              </li>
            ))}
          </ul>
          {(data?.totalUsers ?? 0) > users.length && <p className="px-2 pt-2 text-xs text-[#777]">và {(data!.totalUsers - users.length)} người khác…</p>}
          {(data?.guests ?? 0) > 0 && <p className="px-2 pt-2 text-xs text-[#777]">Cùng {data!.guests} khách chưa đăng nhập.</p>}
        </div>
      )}
    </section>
  );
}
