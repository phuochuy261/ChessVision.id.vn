import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Puzzle, RefreshCw, Shield, Trophy } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { formatTimeControl, request, useOnline, type TimeControl } from '../lib/online';
import { api } from '../lib/api';
import { MiniBoard } from '../lib/puzzles';
import { usePageMeta } from '../lib/seo';

interface LiveGame {
  id: string;
  white: { name: string; isGuest: boolean; connected: boolean };
  black: { name: string; isGuest: boolean; connected: boolean };
  timeControl: TimeControl; variant: string; moves: number; fen: string; startedMinutesAgo: number;
  tournament: { id: string; name: string } | null;
}

export default function Admin() {
  usePageMeta('Quản trị');
  const navigate = useNavigate();
  const { me } = useOnline();
  const [games, setGames] = useState<LiveGame[]>([]);
  const [stats, setStats] = useState<{ seeks: number; online: number } | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await request<{ ok: boolean; error?: string; games: LiveGame[]; seeks: number; online: number }>('admin:games');
      if (!res.ok) throw new Error(res.error);
      setGames(res.games); setStats({ seeks: res.seeks, online: res.online }); setError('');
    } catch (err) { setError((err as Error).message || 'Không tải được'); }
  }, []);

  useEffect(() => {
    if (!me?.isAdmin) return;
    void load();
    const timer = setInterval(() => void load(), 5000);
    api.get('/api/puzzles', { params: { status: 'pending' } }).then((res) => setPending(res.data.data.puzzles.length)).catch(() => {});
    return () => clearInterval(timer);
  }, [me?.isAdmin, load]);

  if (!me) return <p className="py-16 text-center text-sm text-[#888]">Đang kết nối…</p>;
  if (!me.isAdmin) return <p className="py-16 text-center text-sm text-[#ef8d89]">Trang này chỉ dành cho admin.</p>;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <Shield className="text-[#ef8d89]" />
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">Quản trị</h1>
          <p className="text-sm text-[#999]">{stats ? `${stats.online} kết nối · ${games.length} ván đang chơi · ${stats.seeks} người đang tìm ván` : '…'}</p>
        </div>
        <Button icon={<Puzzle size={16} />} onClick={() => navigate('/puzzles')}>Duyệt câu đố{pending ? ` (${pending})` : ''}</Button>
        <Button icon={<Trophy size={16} />} onClick={() => navigate('/tournaments')}>Giải đấu</Button>
        <Button variant="ghost" icon={<RefreshCw size={16} />} onClick={() => void load()}>Làm mới</Button>
      </header>
      {error && <div role="alert" className="rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-sm text-[#ef8d89]">{error}</div>}
      <section>
        <h2 className="mb-2 text-sm font-bold">Ván đang diễn ra</h2>
        {games.length === 0 ? <p className="rounded-xl border border-white/10 bg-bg-card py-10 text-center text-sm text-[#888]">Hiện không có ván nào.</p> : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {games.map((g) => (
              <button key={g.id} onClick={() => navigate(`/online/game/${g.id}`)} className="rounded-xl border border-white/10 bg-bg-card p-2 text-left transition hover:border-brand-primary/50">
                <div className="mb-1 truncate text-xs"><span className={g.black.connected ? '' : 'text-[#777]'}>⚫ {g.black.name}{g.black.isGuest ? ' (khách)' : ''}</span></div>
                <MiniBoard fen={g.fen} />
                <div className="mt-1 truncate text-xs"><span className={g.white.connected ? '' : 'text-[#777]'}>⚪ {g.white.name}{g.white.isGuest ? ' (khách)' : ''}</span></div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-[#888]">
                  <span>{formatTimeControl(g.timeControl)}{g.variant !== 'standard' ? ` · ${g.variant}` : ''} · {g.moves} nước</span>
                  <span className="flex items-center gap-1 text-[#a8ca82]"><Eye size={12} /> Xem</span>
                </div>
                {g.tournament && <div className="truncate text-[11px] text-[#c9a227]">🏆 {g.tournament.name}</div>}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
