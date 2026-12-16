import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePageMeta } from '../lib/seo';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, Crown, Lock, Plus, Trophy, Users, X } from 'lucide-react';
import { Button } from '../components/ui/Button';
import TournamentForm, { defaultTournamentValues, type TournamentFormValues } from '../components/tournament/TournamentForm';
import { formatTimeControl, request, useOnline } from '../lib/online';
import { FORMAT_INFO, formatCountdown, formatScore, STATUS_INFO, type TournamentSummary } from '../lib/tournaments';

type Tab = 'live' | 'upcoming' | 'finished' | 'mine';
const TABS: { id: Tab; label: string }[] = [
  { id: 'live', label: 'Đang diễn ra' },
  { id: 'upcoming', label: 'Sắp diễn ra' },
  { id: 'finished', label: 'Đã kết thúc' },
  { id: 'mine', label: 'Của tôi' },
];

export default function Tournaments() {
  usePageMeta('Đấu giải cờ vua online', 'Tạo và tham gia giải cờ vua online miễn phí: hệ Thụy Sĩ, vòng tròn, Arena. Đặt mật khẩu cho giải, bảng xếp hạng trực tiếp với hệ số phụ Buchholz, Sonneborn-Berger.', '/tournaments');
  const navigate = useNavigate();
  const { socket, connected } = useOnline();
  const [list, setList] = useState<TournamentSummary[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const [creating, setCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  const load = useCallback(() => {
    request<{ ok: boolean; tournaments: TournamentSummary[]; canCreate: boolean; serverNow: number }>('tour:list', {})
      .then((res) => {
        setList(res.tournaments);
        setCanCreate(res.canCreate);
        setClockOffset(res.serverNow - Date.now());
        setLoaded(true);
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => { if (connected) load(); }, [connected, load]);
  useEffect(() => {
    socket.on('tour:list-changed', load);
    return () => { socket.off('tour:list-changed', load); };
  }, [socket, load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const groups = useMemo(() => ({
    live: list.filter((t) => t.status === 'running'),
    upcoming: list.filter((t) => t.status === 'registering').sort((a, b) => (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity)),
    finished: list.filter((t) => t.status === 'finished'),
    mine: list.filter((t) => t.isOwner || t.joined),
  }), [list]);
  const activeTab: Tab = tab ?? (groups.live.length ? 'live' : groups.upcoming.length ? 'upcoming' : 'finished');
  const shown = groups[activeTab];

  const create = async (values: TournamentFormValues) => {
    setSubmitting(true);
    setError('');
    try {
      const res = await request<{ ok: boolean; id?: string; error?: string }>('tour:create', values);
      if (!res.ok || !res.id) throw new Error(res.error || 'Không tạo được giải');
      navigate(`/tournaments/${res.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ui-fade-in mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><Trophy className="text-amber-300" size={24} /> Đấu giải</h1>
          <p className="mt-1 text-sm text-[#999]">Thể thức Thụy Sĩ, vòng tròn hoặc Arena. Thắng 1, hòa ½, thua 0. Vô địch nhận huy hiệu trên hồ sơ.</p>
        </div>
        <Button variant="primary" icon={<Plus size={16} />} disabled={!canCreate} title={canCreate ? undefined : 'Đăng nhập để tạo giải đấu'} onClick={() => setCreating(true)} className="w-full sm:w-auto">Tạo giải</Button>
      </div>
      {!canCreate && loaded && <p className="mt-2 text-xs text-amber-200/80">Khách vẫn xem và tham gia giải được; <Link to="/login" className="underline">đăng nhập</Link> để tạo giải và nhận huy hiệu.</p>}

      <div className="-mx-4 mt-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <div className="flex w-max gap-1 rounded-xl border border-white/[0.08] bg-bg-sunken p-1">
          {TABS.map(({ id, label }) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition ${activeTab === id ? 'bg-brand-primary text-[#111]' : 'text-[#aaa] hover:text-white'}`}>
              {label} <span className="ml-0.5 text-xs opacity-70">{groups[id].length}</span>
            </button>
          ))}
        </div>
      </div>

      {error && <div role="alert" className="mt-3 rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-sm text-[#ef8d89]">{error}</div>}

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {!loaded && Array.from({ length: 3 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-white/[0.04]" />)}
        {loaded && shown.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-white/10 p-10 text-center text-sm text-[#888]">
            Chưa có giải nào ở mục này.{canCreate && <> <button type="button" onClick={() => setCreating(true)} className="font-semibold text-[#a8ca82] hover:underline">Tạo giải đầu tiên</button>.</>}
          </div>
        )}
        {shown.map((t) => <TournamentCard key={t.id} t={t} now={now + clockOffset} />)}
      </div>

      {creating && createPortal(
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={() => !submitting && setCreating(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="create-title" className="ui-surface-enter max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-white/10 bg-bg-panel p-4 shadow-2xl sm:max-w-2xl sm:rounded-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 id="create-title" className="text-lg font-bold text-white">Tạo giải đấu</h2>
              <button type="button" aria-label="Đóng" onClick={() => setCreating(false)} className="rounded-lg p-1.5 text-[#999] hover:bg-white/[0.06] hover:text-white"><X size={18} /></button>
            </div>
            {error && <div role="alert" className="mb-3 rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-sm text-[#ef8d89]">{error}</div>}
            <TournamentForm mode="create" initial={defaultTournamentValues()} submitting={submitting} onSubmit={(values) => void create(values)} onCancel={() => setCreating(false)} />
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function TournamentCard({ t, now }: { t: TournamentSummary; now: number }) {
  const status = STATUS_INFO[t.status];
  let timing = '';
  if (t.status === 'registering') timing = t.startsAt ? (t.startsAt > now ? `Bắt đầu sau ${formatCountdown(t.startsAt - now)}` : 'Sắp bắt đầu') : 'Chờ chủ giải bắt đầu';
  else if (t.status === 'running') timing = t.format === 'arena' ? `Còn ${formatCountdown((t.endsAt ?? now) - now)}` : `Vòng ${t.currentRound}/${t.totalRounds}`;
  else if (t.finishedAt) timing = new Date(t.finishedAt).toLocaleDateString('vi-VN');
  const length = t.format === 'arena' ? `${t.durationMinutes} phút` : t.format === 'swiss' ? `${t.rounds} vòng` : `${t.rounds} lượt`;

  return (
    <Link to={`/tournaments/${t.id}`} className="group flex flex-col rounded-2xl border border-white/[0.08] bg-bg-panel p-4 transition hover:-translate-y-0.5 hover:border-white/20">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {t.hasPassword && <Lock size={14} className="shrink-0 text-amber-300" aria-label="Cần mật khẩu" />}
            <h3 className="truncate text-base font-bold text-white group-hover:text-[#cfe6b4]">{t.name}</h3>
          </div>
          <div className="mt-0.5 truncate text-xs text-[#888]">Tạo bởi {t.creatorName}{t.isOwner && ' (bạn)'}</div>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${status.className}`}>{status.label}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
        <span className="rounded-md bg-white/[0.06] px-2 py-1 text-[#ddd]">{FORMAT_INFO[t.format].short}</span>
        <span className="flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-1 text-[#ddd]"><Clock size={11} />{formatTimeControl(t.timeControl)}</span>
        <span className="rounded-md bg-white/[0.06] px-2 py-1 text-[#ddd]">{length}</span>
        <span className="flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-1 text-[#ddd]"><Users size={11} />{t.playerCount}/{t.maxPlayers}</span>
        {t.joined && <span className="rounded-md bg-brand-primary/15 px-2 py-1 text-[#b7d798]">Đã tham gia</span>}
      </div>
      <div className="mt-auto pt-3 text-xs text-[#aaa]">
        {t.status === 'finished' && t.winner
          ? <span className="flex items-center gap-1.5 text-amber-200"><Crown size={14} /> {t.winner.name} · {formatScore(t.winner.score)} điểm</span>
          : timing}
      </div>
    </Link>
  );
}
