import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { usePageMeta } from '../lib/seo';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, Crown, Info, Lock, Pause, Play, Settings2, Swords, Trophy, Users, Wifi } from 'lucide-react';
import { Button } from '../components/ui/Button';
import TournamentForm, { type TournamentFormValues } from '../components/tournament/TournamentForm';
import { formatTimeControl, request, speedOf, useOnline } from '../lib/online';
import {
  FORMAT_INFO, formatCountdown, formatDateTime, formatNumber, formatScore, PLACE_INFO, STATUS_INFO, toLocalInput,
  type Standing, type TournamentDetail as Detail, type TournamentGame, type Viewer,
} from '../lib/tournaments';

type Tab = 'standings' | 'games' | 'players';

export default function TournamentDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { socket, connected } = useOnline();
  const [t, setT] = useState<Detail | null>(null);
  usePageMeta(t ? `${t.name} · Giải cờ vua` : null, t ? `Giải cờ vua "${t.name}" trên ChessVision: bảng xếp hạng, các ván đấu và kết quả từng vòng.` : undefined);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [locked, setLocked] = useState<{ name: string; creatorName: string } | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('standings');
  const [editing, setEditing] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [round, setRound] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const applyDetail = useCallback((next: Detail) => {
    setT(next);
    setClockOffset(next.serverNow - Date.now());
  }, []);

  const open = useCallback(async (pass?: string) => {
    try {
      const res = await request<{ ok: boolean; tournament?: Detail; viewer?: Viewer; needPassword?: boolean; name?: string; creatorName?: string; error?: string }>('tour:open', { id, password: pass });
      if (res.ok && res.tournament) {
        applyDetail(res.tournament);
        setViewer(res.viewer ?? null);
        setLocked(null);
        setError('');
      } else if (res.needPassword) {
        setLocked({ name: res.name || '', creatorName: res.creatorName || '' });
        setError(res.error || '');
      } else setError(res.error || 'Không mở được giải đấu');
    } catch (err) {
      setError((err as Error).message);
    }
  }, [id, applyDetail]);

  useEffect(() => { if (connected) void open(); }, [connected, open]);
  useEffect(() => () => { socket.emit('tour:close', { id }); }, [socket, id]);

  useEffect(() => {
    const onState = (next: Detail) => {
      if (next.id !== id) return;
      applyDetail(next);
      request<{ ok: boolean; viewer?: Viewer }>('tour:viewer', { id }).then((res) => res.ok && res.viewer && setViewer(res.viewer)).catch(() => {});
    };
    const onPresence = (list: { key: number; online: boolean }[]) => {
      setT((prev) => prev && ({ ...prev, players: prev.players.map((p) => ({ ...p, online: list.find((x) => x.key === p.key)?.online ?? p.online })) }));
    };
    const onDeleted = ({ id: deleted }: { id: string }) => { if (deleted === id) navigate('/tournaments'); };
    socket.on('tour:state', onState);
    socket.on('tour:presence', onPresence);
    socket.on('tour:deleted', onDeleted);
    return () => { socket.off('tour:state', onState); socket.off('tour:presence', onPresence); socket.off('tour:deleted', onDeleted); };
  }, [socket, id, applyDetail]);

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const action = async (event: string, payload: Record<string, unknown> = {}) => {
    setBusy(event);
    setError('');
    try {
      const res = await request<{ ok: boolean; error?: string; viewer?: Viewer }>(event, { id, ...payload });
      if (!res.ok) throw new Error(res.error || 'Thao tác thất bại');
      if (res.viewer) setViewer(res.viewer);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  const unlock = (event: FormEvent) => { event.preventDefault(); void open(password); };

  if (locked) {
    return (
      <div className="ui-fade-in mx-auto max-w-md pt-6">
        <BackLink />
        <form onSubmit={unlock} className="mt-3 rounded-2xl border border-white/[0.08] bg-bg-panel p-6 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-300/10 text-amber-300"><Lock size={22} /></div>
          <h1 className="mt-3 text-xl font-bold text-white">{locked.name}</h1>
          <p className="mt-1 text-sm text-[#999]">Giải của {locked.creatorName} cần mật khẩu để vào.</p>
          <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Nhập mật khẩu" className="mt-4 h-11 w-full rounded-lg border border-white/10 bg-bg-dark px-3 text-sm text-white outline-none focus:border-brand-primary/70" />
          {error && <div role="alert" className="mt-2 text-sm text-[#ef8d89]">{error}</div>}
          <Button type="submit" variant="primary" className="mt-3 w-full" disabled={!password}>Vào giải</Button>
        </form>
      </div>
    );
  }

  if (!t) {
    return (
      <div className="mx-auto max-w-5xl">
        <BackLink />
        {error ? <div role="alert" className="mt-4 rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-sm text-[#ef8d89]">{error}</div>
          : <div className="mt-4 h-48 animate-pulse rounded-2xl bg-white/[0.04]" />}
      </div>
    );
  }

  const serverNow = now + clockOffset;
  const status = STATUS_INFO[t.status];
  const me = viewer?.key ? t.players.find((p) => p.key === viewer.key) : undefined;
  const myGameId = me?.gameId ?? null;
  const rounds = t.format === 'arena' ? [] : Array.from({ length: t.currentRound }, (_, i) => i + 1);
  const shownRound = round ?? t.currentRound;

  let timing: string | null = null;
  if (t.status === 'registering') timing = t.startsAt ? (t.startsAt > serverNow ? `Bắt đầu sau ${formatCountdown(t.startsAt - serverNow)}` : 'Đang bắt đầu…') : 'Chờ chủ giải bấm bắt đầu';
  else if (t.status === 'running' && t.format === 'arena') timing = (t.endsAt ?? 0) > serverNow ? `Còn ${formatCountdown((t.endsAt ?? 0) - serverNow)}` : 'Hết giờ — chờ các ván cuối kết thúc';
  else if (t.status === 'running') timing = t.nextRoundAt ? (t.currentRound >= t.totalRounds ? 'Đang tổng kết…' : `Vòng ${t.currentRound + 1} bắt đầu sau ${formatCountdown(t.nextRoundAt - serverNow)}`) : `Đang đấu vòng ${t.currentRound}/${t.totalRounds}`;

  const editValues: TournamentFormValues = {
    name: t.name, format: t.format, timeControl: t.timeControl, rounds: t.rounds || 1, durationMinutes: t.durationMinutes || 30,
    maxPlayers: t.maxPlayers, password: '', startsAt: t.startsAt ? toLocalInput(t.startsAt) : null, roundBreakSeconds: t.roundBreakSeconds,
    description: t.description, joinAsPlayer: false,
  };

  const save = async (values: TournamentFormValues, { changePassword }: { changePassword: boolean }) => {
    const { password: pass, joinAsPlayer: _ignored, format: _format, ...rest } = values;
    const ok = await action('tour:update', changePassword ? { ...rest, password: pass } : rest);
    if (ok) setEditing(false);
  };

  return (
    <div className="ui-fade-in mx-auto max-w-6xl">
      <BackLink />

      {/* Header */}
      <section className="mt-2 rounded-2xl border border-white/[0.08] bg-bg-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${status.className}`}>{status.label}</span>
              {t.hasPassword && <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-300"><Lock size={12} />Có mật khẩu</span>}
            </div>
            <h1 className="mt-1.5 break-words text-xl font-bold text-white sm:text-2xl">{t.name}</h1>
            <div className="mt-0.5 text-sm text-[#999]">Tạo bởi <span className="text-[#ccc]">{t.creatorName}</span>{viewer?.isOwner && ' (bạn)'}</div>
          </div>
          {timing && (
            <div className="flex w-full items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-sm font-semibold text-white sm:w-auto">
              <Clock size={16} className="text-[#a8ca82]" /> {timing}
            </div>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <Fact label="Thể thức" value={FORMAT_INFO[t.format].label} />
          <Fact label="Thời gian" value={`${formatTimeControl(t.timeControl)} · ${speedOf(t.timeControl)}`} />
          <Fact label={t.format === 'arena' ? 'Thời lượng' : 'Số vòng'} value={t.format === 'arena' ? `${t.durationMinutes} phút` : t.format === 'swiss' ? `${t.rounds} vòng` : `${t.totalRounds} vòng (${t.rounds} lượt)`} />
          <Fact label="Kỳ thủ" value={`${t.playerCount}/${t.maxPlayers}`} />
        </div>
        {t.description && <p className="mt-3 whitespace-pre-line rounded-lg bg-white/[0.03] px-3 py-2 text-sm text-[#bbb]">{t.description}</p>}
        {t.notice && <div className="mt-3 rounded-lg border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-sm text-amber-100">{t.notice}</div>}

        {/* Player actions */}
        <div className="mt-4 flex flex-wrap gap-2">
          {myGameId && (
            <Button variant="primary" icon={<Swords size={16} />} onClick={() => navigate(`/online/game/${myGameId}`)} className="w-full animate-pulse sm:w-auto">Vào ván của bạn</Button>
          )}
          {viewer && !viewer.joined && viewer.canJoin && (
            <Button variant="primary" icon={<Users size={16} />} loading={busy === 'tour:join'} onClick={() => void action('tour:join')} className="w-full sm:w-auto">{viewer.withdrawn ? 'Tham gia lại' : 'Tham gia giải'}</Button>
          )}
          {viewer && !viewer.joined && !viewer.canJoin && viewer.joinBlockedReason && t.status !== 'finished' && (
            <span className="self-center text-xs text-[#999]">{viewer.joinBlockedReason}</span>
          )}
          {viewer?.joined && t.format === 'arena' && t.status === 'running' && (
            <Button variant="secondary" icon={viewer.paused ? <Play size={16} /> : <Pause size={16} />} loading={busy === 'tour:pause'} onClick={() => void action('tour:pause', { paused: !viewer.paused })}>
              {viewer.paused ? 'Tiếp tục ghép cặp' : 'Tạm dừng'}
            </Button>
          )}
          {viewer?.joined && t.status !== 'finished' && (
            confirm === 'withdraw'
              ? <><Button variant="danger" loading={busy === 'tour:withdraw'} onClick={() => void action('tour:withdraw')}>Chắc chắn rút lui?</Button><Button variant="ghost" onClick={() => setConfirm(null)}>Không</Button></>
              : <Button variant="ghost" onClick={() => setConfirm('withdraw')}>{t.status === 'registering' ? 'Hủy đăng ký' : 'Rút lui'}</Button>
          )}
        </div>
        {viewer?.joined && t.status === 'running' && !myGameId && (
          <p className="mt-2 text-xs text-[#999]">
            {t.format === 'arena'
              ? (viewer.paused ? 'Bạn đang tạm dừng, sẽ không được ghép cặp.' : 'Giữ trang này (hoặc bất kỳ trang nào của ChessVision) mở — ván mới sẽ tự mở khi được ghép cặp.')
              : 'Ván của vòng sau sẽ tự mở khi vòng bắt đầu. Không đi nước đầu trong 30 giây sẽ bị xử thua.'}
          </p>
        )}
        {error && <div role="alert" className="mt-3 rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-sm text-[#ef8d89]">{error}</div>}
      </section>

      {/* Admin: delete any tournament, whatever its state */}
      {viewer?.isAdmin && (
        <section className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[#D9534F]/30 bg-[#D9534F]/[0.06] p-4">
          <span className="mr-auto text-sm font-bold text-[#ef8d89]">Admin</span>
          {confirm === 'delete'
            ? <><span className="text-xs text-[#ef8d89]">Xóa hẳn giải này (cả huy hiệu đã trao)?</span><Button variant="danger" loading={busy === 'tour:delete'} onClick={() => void action('tour:delete').then((ok) => ok && navigate('/tournaments'))}>Xóa vĩnh viễn</Button><Button variant="ghost" onClick={() => setConfirm(null)}>Không</Button></>
            : <Button variant="danger" onClick={() => setConfirm('delete')}>Xóa giải</Button>}
        </section>
      )}

      {/* Owner controls */}
      {(viewer?.isOwner || viewer?.isAdmin) && t.status !== 'finished' && t.status !== 'cancelled' && (
        <section className="mt-3 rounded-2xl border border-brand-primary/25 bg-brand-primary/[0.05] p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto flex items-center gap-1.5 text-sm font-bold text-[#cfe6b4]"><Settings2 size={16} /> Quản lý giải</span>
            {t.status === 'registering' && <Button variant="primary" icon={<Play size={16} />} loading={busy === 'tour:start'} onClick={() => void action('tour:start')}>Bắt đầu ngay</Button>}
            {t.status === 'registering' && <Button variant="secondary" onClick={() => setEditing((v) => !v)}>{editing ? 'Đóng chỉnh sửa' : 'Chỉnh giờ & cài đặt'}</Button>}
            {t.status === 'running' && t.format !== 'arena' && t.nextRoundAt && t.currentRound < t.totalRounds && <Button variant="primary" loading={busy === 'tour:next-round'} onClick={() => void action('tour:next-round')}>Bắt đầu vòng {t.currentRound + 1} ngay</Button>}
            {t.status === 'running' && t.format === 'arena' && (t.endsAt ?? 0) > serverNow && (
              confirm === 'end'
                ? <Button variant="danger" loading={busy === 'tour:end'} onClick={() => void action('tour:end')}>Chắc chắn kết thúc?</Button>
                : <Button variant="secondary" onClick={() => setConfirm('end')}>Kết thúc sớm</Button>
            )}
            {confirm === 'cancel'
              ? <><Button variant="danger" loading={busy === 'tour:cancel'} onClick={() => void action('tour:cancel').then((ok) => ok && navigate('/tournaments'))}>Xác nhận hủy giải</Button><Button variant="ghost" onClick={() => setConfirm(null)}>Không</Button></>
              : <Button variant="danger" onClick={() => setConfirm('cancel')}>Hủy giải</Button>}
          </div>
          {editing && t.status === 'registering' && (
            <div className="mt-4 border-t border-white/[0.06] pt-4">
              <TournamentForm key={`${t.id}-${t.startsAt}-${t.name}`} mode="edit" hasPassword={t.hasPassword} initial={editValues} submitting={busy === 'tour:update'} onSubmit={(values, options) => void save(values, options)} onCancel={() => setEditing(false)} />
            </div>
          )}
        </section>
      )}

      {t.status === 'finished' && <Podium standings={t.standings} />}

      {/* Tabs */}
      <div className="mt-4 flex gap-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-bg-sunken p-1 [scrollbar-width:none]">
        {([['standings', 'Bảng xếp hạng'], ['games', t.format === 'arena' ? 'Các ván' : 'Các vòng'], ['players', `Kỳ thủ (${t.playerCount})`]] as [Tab, string][]).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition ${tab === key ? 'bg-brand-primary text-[#111]' : 'text-[#aaa] hover:text-white'}`}>{label}</button>
        ))}
      </div>

      <section className="mt-3">
        {tab === 'standings' && <StandingsTable t={t} myKey={viewer?.key ?? null} />}
        {tab === 'games' && (
          <div>
            {t.format !== 'arena' && rounds.length > 0 && (
              <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
                {rounds.map((r) => (
                  <button key={r} type="button" onClick={() => setRound(r)} className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-bold ${shownRound === r ? 'border-brand-primary bg-brand-primary/15 text-[#b7d798]' : 'border-white/10 text-[#bbb]'}`}>Vòng {r}</button>
                ))}
              </div>
            )}
            <GameList games={t.format === 'arena' ? t.games : t.games.filter((g) => g.round === shownRound)} myKey={viewer?.key ?? null} />
          </div>
        )}
        {tab === 'players' && <PlayerList t={t} myKey={viewer?.key ?? null} isOwner={Boolean(viewer?.isOwner)} onKick={(key) => void action('tour:kick', { key })} />}
      </section>

      <p className="mt-4 flex items-start gap-1.5 text-[11px] text-[#777]">
        <Info size={13} className="mt-px shrink-0" />
        Hệ số phụ (theo thứ tự xét khi bằng điểm): {t.tiebreakLabels.map((label, i) => `${label} — ${t.tiebreakHelp[i]}`).join('; ')}. Miễn đấu (bye) được 1 điểm.
      </p>
    </div>
  );
}

function BackLink() {
  return <Link to="/tournaments" className="inline-flex items-center gap-1 text-sm font-semibold text-[#999] hover:text-white"><ArrowLeft size={15} /> Tất cả giải đấu</Link>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/[0.04] px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#777]">{label}</div>
      <div className="mt-0.5 truncate text-sm font-semibold text-white">{value}</div>
    </div>
  );
}

function PlayerName({ name, userId, isMe }: { name: string; userId: string | null; isMe?: boolean }) {
  const label = <>{name}{isMe && <span className="ml-1 text-[10px] font-bold text-[#a8ca82]">(bạn)</span>}</>;
  return userId
    ? <Link to={`/profile/${userId}`} className="truncate font-semibold text-white hover:text-[#cfe6b4] hover:underline">{label}</Link>
    : <span className="truncate font-semibold text-[#ddd]">{label}</span>;
}

function Podium({ standings }: { standings: Standing[] }) {
  const top = standings.filter((s) => s.rank <= 3).slice(0, 3);
  if (!top.length) return null;
  return (
    <section className="mt-3 grid gap-2 sm:grid-cols-3">
      {top.map((s) => {
        const info = PLACE_INFO[s.rank];
        return (
          <div key={s.key} className={`flex items-center gap-3 rounded-2xl border bg-gradient-to-br p-4 ${info.ring}`}>
            {s.rank === 1 ? <Crown className={info.color} size={30} /> : <Trophy className={info.color} size={26} />}
            <div className="min-w-0">
              <div className={`text-xs font-bold uppercase tracking-wide ${info.color}`}>{info.label}</div>
              <div className="truncate text-base"><PlayerName name={s.name} userId={s.userId} /></div>
              <div className="text-xs text-[#aaa]">{formatScore(s.score)} điểm · {s.played} ván</div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function StandingsTable({ t, myKey }: { t: Detail; myKey: number | null }) {
  const showRounds = t.format !== 'arena' && t.currentRound > 0;
  const roundCols = showRounds ? Array.from({ length: Math.min(t.currentRound, t.totalRounds) }, (_, i) => i + 1) : [];
  if (!t.standings.length) return <Empty text="Chưa có kỳ thủ nào tham gia." />;
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-bg-panel">
      <table className="w-full min-w-[420px] text-sm">
        <thead>
          <tr className="border-b border-white/[0.06] text-left text-[11px] uppercase tracking-wide text-[#777]">
            <th className="sticky left-0 bg-bg-panel px-3 py-2 text-center">#</th>
            <th className="px-2 py-2">Kỳ thủ</th>
            <th className="px-2 py-2 text-center">Điểm</th>
            <th className="px-2 py-2 text-center">Ván</th>
            {roundCols.map((r) => <th key={r} className="hidden px-1.5 py-2 text-center md:table-cell">V{r}</th>)}
            {t.tiebreakLabels.map((label, i) => <th key={label} title={t.tiebreakHelp[i]} className="px-2 py-2 text-center">{label}</th>)}
            {t.format === 'arena' && <th className="hidden px-2 py-2 sm:table-cell">Gần đây</th>}
          </tr>
        </thead>
        <tbody>
          {t.standings.map((s) => (
            <tr key={s.key} className={`border-b border-white/[0.04] last:border-0 ${s.key === myKey ? 'bg-brand-primary/10' : ''} ${s.withdrawn ? 'opacity-50' : ''}`}>
              <td className="sticky left-0 bg-inherit px-3 py-2 text-center font-bold text-[#ccc]">
                {t.status === 'finished' && s.rank === 1 ? <Crown size={15} className="inline text-amber-300" /> : s.rank}
              </td>
              <td className="max-w-[180px] px-2 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="shrink-0 text-[10px] text-[#666]">{s.key}</span>
                  <PlayerName name={s.name} userId={s.userId} isMe={s.key === myKey} />
                  {s.withdrawn && <span className="shrink-0 text-[10px] text-[#ef8d89]">rút lui</span>}
                </div>
              </td>
              <td className="px-2 py-2 text-center text-base font-extrabold text-white">{formatScore(s.score)}</td>
              <td className="px-2 py-2 text-center text-[#aaa]">{s.played}</td>
              {roundCols.map((r) => <td key={r} className="hidden px-1.5 py-2 text-center font-mono text-xs md:table-cell"><RoundCell value={s.roundResults[r - 1] || ''} /></td>)}
              {s.tiebreaks.map((v, i) => <td key={i} className="px-2 py-2 text-center text-[#bbb]">{formatNumber(v)}</td>)}
              {t.format === 'arena' && (
                <td className="hidden px-2 py-2 sm:table-cell">
                  <div className="flex gap-0.5">{s.history.slice(-10).map((h, i) => <span key={i} className={`h-4 w-4 rounded-sm text-center text-[10px] font-bold leading-4 ${h === 1 ? 'bg-brand-primary text-[#111]' : h === 0.5 ? 'bg-[#888] text-[#111]' : 'bg-[#D9534F]/80 text-white'}`}>{h === 1 ? '1' : h === 0.5 ? '½' : '0'}</span>)}</div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoundCell({ value }: { value: string }) {
  if (!value) return <span className="text-[#555]">–</span>;
  const color = value.startsWith('+') ? 'text-[#a8ca82]' : value.startsWith('-') ? 'text-[#ef8d89]' : value.startsWith('=') ? 'text-[#ddd]' : 'text-sky-300';
  return <span className={color}>{value}</span>;
}

function resultText(g: TournamentGame) {
  if (g.status === 'playing') return 'đang đấu';
  if (!g.black) return 'bye';
  return g.result === '1/2-1/2' ? '½ – ½' : g.result === '1-0' ? '1 – 0' : g.result === '0-1' ? '0 – 1' : '0 – 0';
}

function GameList({ games, myKey }: { games: TournamentGame[]; myKey: number | null }) {
  if (!games.length) return <Empty text="Chưa có ván nào." />;
  return (
    <div className="grid gap-2 md:grid-cols-2">
      {games.map((g, i) => {
        const mine = g.white.key === myKey || g.black?.key === myKey;
        const body = (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="h-3 w-3 shrink-0 rounded-sm border border-white/30 bg-white" />
              <span className="truncate text-sm font-semibold text-white">{g.white.name}</span>
            </div>
            <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold ${g.status === 'playing' ? 'animate-pulse bg-brand-primary/20 text-[#b7d798]' : 'bg-white/[0.06] text-white'}`}>{resultText(g)}</span>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
              <span className="truncate text-right text-sm font-semibold text-white">{g.black?.name ?? '—'}</span>
              {g.black && <span className="h-3 w-3 shrink-0 rounded-sm border border-white/30 bg-[#222]" />}
            </div>
          </>
        );
        const className = `flex items-center gap-2 rounded-xl border px-3 py-2.5 transition ${mine ? 'border-brand-primary/40 bg-brand-primary/[0.07]' : 'border-white/[0.08] bg-bg-panel'}`;
        return g.gameId
          ? <Link key={g.gameId} to={`/online/game/${g.gameId}`} title={g.termination ?? 'Xem ván'} className={`${className} hover:border-white/25`}>{body}</Link>
          : <div key={`bye-${i}`} title={g.termination ?? undefined} className={className}>{body}</div>;
      })}
    </div>
  );
}

function PlayerList({ t, myKey, isOwner, onKick }: { t: Detail; myKey: number | null; isOwner: boolean; onKick: (key: number) => void }) {
  const [confirmKey, setConfirmKey] = useState<number | null>(null);
  const players = useMemo(() => [...t.players].sort((a, b) => Number(a.withdrawn) - Number(b.withdrawn) || a.key - b.key), [t.players]);
  if (!players.length) return <Empty text="Chưa có kỳ thủ nào. Chia sẻ đường dẫn trang này (và mật khẩu nếu có) để mời bạn bè." />;
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {players.map((p) => (
        <div key={p.key} className={`flex items-center gap-2 rounded-xl border border-white/[0.08] bg-bg-panel px-3 py-2.5 ${p.withdrawn ? 'opacity-50' : ''}`}>
          <span className={`h-2 w-2 shrink-0 rounded-full ${p.online ? 'bg-brand-primary' : 'bg-[#555]'}`} title={p.online ? 'Đang trực tuyến' : 'Ngoại tuyến'} />
          <span className="w-5 shrink-0 text-xs text-[#666]">{p.key}</span>
          <div className="min-w-0 flex-1"><PlayerName name={p.name} userId={p.userId} isMe={p.key === myKey} /></div>
          {p.gameId && <Link to={`/online/game/${p.gameId}`} className="shrink-0 rounded-md bg-brand-primary/15 px-2 py-0.5 text-[10px] font-bold text-[#b7d798]">Đang đấu</Link>}
          {p.paused && <span className="shrink-0 text-[10px] text-[#999]">tạm dừng</span>}
          {p.withdrawn && <span className="shrink-0 text-[10px] text-[#ef8d89]">rút lui</span>}
          {!p.userId && <span className="shrink-0 text-[10px] text-[#777]" title="Khách không nhận được huy hiệu">khách</span>}
          {isOwner && !p.withdrawn && t.status !== 'finished' && (
            confirmKey === p.key
              ? <button type="button" onClick={() => { onKick(p.key); setConfirmKey(null); }} className="shrink-0 rounded-md bg-[#D9534F]/20 px-2 py-0.5 text-[10px] font-bold text-[#ef8d89]">Loại?</button>
              : <button type="button" onClick={() => setConfirmKey(p.key)} className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] text-[#777] hover:bg-white/[0.06] hover:text-white">Loại</button>
          )}
        </div>
      ))}
      <div className="col-span-full flex items-center gap-1.5 text-[11px] text-[#777]"><Wifi size={12} /> Chấm xanh = đang trực tuyến. Cập nhật lúc {formatDateTime(t.serverNow)}.</div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-[#888]">{text}</div>;
}
