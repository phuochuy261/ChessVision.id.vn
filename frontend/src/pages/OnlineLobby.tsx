import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, Copy, Globe, Link2, Loader2, Settings2, Swords, Users, X, Zap } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { formatTimeControl, PRESETS, request, speedOf, tcKey, useOnline, type TimeControl } from '../lib/online';

const MINUTE_OPTIONS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 45, 60, 75, 90, 120, 150, 180];
const INCREMENT_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 45, 60, 90, 120, 180];

type Waiting =
  | { kind: 'seek'; timeControl: TimeControl; since: number }
  | { kind: 'invite'; timeControl: TimeControl; code: string }
  | null;

interface InviteInfo { from: string; timeControl: TimeControl; isOwn: boolean }

export default function OnlineLobby() {
  const navigate = useNavigate();
  const location = useLocation();
  const { code: inviteCode } = useParams();
  const { isGuest } = useAuth();
  const { socket, connected, me, stats } = useOnline();
  const [waiting, setWaiting] = useState<Waiting>(null);
  const [error, setError] = useState('');
  const [customOpen, setCustomOpen] = useState(false);
  const [customPurpose, setCustomPurpose] = useState<'seek' | 'invite'>('seek');
  const [minutes, setMinutes] = useState(5);
  const [increment, setIncrement] = useState(3);
  const [inviteTc, setInviteTc] = useState<TimeControl>({ initial: 300, increment: 0 });
  const [copied, setCopied] = useState(false);
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [inviteError, setInviteError] = useState('');
  const [now, setNow] = useState(Date.now());
  const waitingRef = useRef<Waiting>(null);
  waitingRef.current = waiting;

  useEffect(() => {
    const onStart = ({ gameId }: { gameId: string }) => navigate(`/online/game/${gameId}`);
    socket.on('game:start', onStart);
    return () => { socket.off('game:start', onStart); };
  }, [socket, navigate]);

  // Leaving the lobby cancels a pending seek / invite.
  useEffect(() => () => {
    const pending = waitingRef.current;
    if (pending?.kind === 'seek') socket.emit('seek:cancel', () => undefined);
    if (pending?.kind === 'invite') socket.emit('challenge:cancel', () => undefined);
  }, [socket]);

  // A seek is lost if the connection drops: put it back after reconnecting.
  useEffect(() => {
    if (!connected || waitingRef.current?.kind !== 'seek') return;
    void request('seek:start', waitingRef.current.timeControl);
  }, [connected]);

  useEffect(() => {
    if (!waiting || waiting.kind !== 'seek') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  useEffect(() => {
    if (!inviteCode || !connected) return;
    request<{ ok: boolean; error?: string } & Partial<InviteInfo>>('challenge:info', { code: inviteCode })
      .then((response) => {
        if (response.ok) setInvite({ from: response.from!, timeControl: response.timeControl!, isOwn: Boolean(response.isOwn) });
        else setInviteError(response.error || 'Lời mời không hợp lệ');
      })
      .catch((err) => setInviteError(err.message));
  }, [inviteCode, connected]);

  const seek = async (timeControl: TimeControl) => {
    setError('');
    if (waiting?.kind === 'invite') await request('challenge:cancel');
    try {
      const response = await request<{ ok: boolean; matched?: boolean; error?: string; activeGameId?: string }>('seek:start', timeControl);
      if (!response.ok) {
        if (response.activeGameId) return navigate(`/online/game/${response.activeGameId}`);
        return setError(response.error || 'Không thể tìm trận');
      }
      if (!response.matched) setWaiting({ kind: 'seek', timeControl, since: Date.now() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tìm trận');
    }
  };

  const cancelWaiting = async () => {
    if (waiting?.kind === 'seek') await request('seek:cancel').catch(() => undefined);
    if (waiting?.kind === 'invite') await request('challenge:cancel').catch(() => undefined);
    setWaiting(null);
  };

  const createInvite = async (timeControl: TimeControl) => {
    setError('');
    if (waiting?.kind === 'seek') await request('seek:cancel');
    try {
      const response = await request<{ ok: boolean; code?: string; error?: string; activeGameId?: string }>('challenge:create', timeControl);
      if (!response.ok) {
        if (response.activeGameId) return navigate(`/online/game/${response.activeGameId}`);
        return setError(response.error || 'Không tạo được lời mời');
      }
      setWaiting({ kind: 'invite', timeControl, code: response.code! });
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được lời mời');
    }
  };

  const acceptInvite = async () => {
    if (!inviteCode) return;
    const response = await request<{ ok: boolean; error?: string; activeGameId?: string }>('challenge:accept', { code: inviteCode }).catch((err) => ({ ok: false, error: err.message as string, activeGameId: undefined }));
    if (!response.ok) {
      if (response.activeGameId) return navigate(`/online/game/${response.activeGameId}`);
      setInviteError(response.error || 'Không thể nhận lời mời');
    }
  };

  const inviteUrl = waiting?.kind === 'invite' ? `${window.location.origin}/online/invite/${waiting.code}` : '';
  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Trình duyệt không cho sao chép, hãy chọn và copy link thủ công');
    }
  };

  // "Ván mới" from a finished game: search again with the same time control.
  const autoSeek = (location.state as { seek?: TimeControl } | null)?.seek;
  useEffect(() => {
    if (!autoSeek || !connected) return;
    navigate(location.pathname, { replace: true, state: null });
    void seek(autoSeek);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSeek, connected]);

  const customTc = useMemo<TimeControl>(() => ({ initial: Math.round(minutes * 60), increment }), [minutes, increment]);
  const customValid = customTc.initial > 0 && !(customTc.initial < 30 && customTc.increment === 0);

  return (
    <div className="ui-fade-in mx-auto max-w-5xl space-y-6">
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-[.16em] text-[#7FA650]">Thời gian thực</div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Chơi online</h1>
          <p className="mt-1 text-sm text-[#888]">Chọn thời gian để ghép cặp nhanh với người khác, hoặc gửi link mời bạn bè.</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-[#999]">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${connected ? 'border-[#7FA650]/30 bg-[#7FA650]/10 text-[#a8ca82]' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-[#7FA650]' : 'animate-pulse bg-amber-300'}`} />
            {connected ? 'Đã kết nối' : 'Đang kết nối máy chủ…'}
          </span>
          {stats && <span><b className="text-white">{stats.online}</b> đang online · <b className="text-white">{stats.playing}</b> ván đang diễn ra</span>}
        </div>
      </section>

      {me?.activeGameId && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-[#7FA650]/40 p-4">
          <div className="text-sm text-white">Bạn đang có một ván chưa kết thúc.</div>
          <Button variant="primary" onClick={() => navigate(`/online/game/${me.activeGameId}`)}>Quay lại ván cờ</Button>
        </Card>
      )}

      {inviteCode && (
        <Card className="p-5">
          {inviteError ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-[#ef8d89]">{inviteError}</div>
              <Link to="/online" className="text-sm font-semibold text-[#a8ca82] hover:underline">Về sảnh chơi online</Link>
            </div>
          ) : !invite ? (
            <div className="flex items-center gap-2 text-sm text-[#999]"><Loader2 size={16} className="animate-spin" />Đang tải lời mời…</div>
          ) : invite.isOwn ? (
            <div className="text-sm text-[#bbb]">Đây là link mời của bạn. Hãy gửi cho bạn bè và đợi họ mở link.</div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#7FA650]/15 text-[#a8ca82]"><Swords size={20} /></div>
                <div>
                  <div className="font-bold text-white">{invite.from} mời bạn chơi một ván</div>
                  <div className="text-sm text-[#999]">{formatTimeControl(invite.timeControl)} · {speedOf(invite.timeControl)} · màu quân ngẫu nhiên</div>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => navigate('/online')}>Từ chối</Button>
                <Button variant="primary" onClick={() => void acceptInvite()} disabled={!connected}>Chấp nhận</Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {error && <div role="alert" className="rounded-xl border border-[#D9534F]/30 bg-[#D9534F]/10 px-4 py-3 text-sm text-[#ef8d89]">{error}</div>}

      <section aria-labelledby="quick-pairing">
        <div className="mb-3 flex items-center gap-2"><Zap size={16} className="text-[#a8ca82]" /><h2 id="quick-pairing" className="text-base font-bold text-white">Ghép cặp nhanh</h2></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {PRESETS.map((tc) => {
            const key = tcKey(tc);
            const active = waiting?.kind === 'seek' && tcKey(waiting.timeControl) === key;
            const others = (stats?.seeks[key] || 0) - (active ? 1 : 0);
            return (
              <button
                key={key}
                type="button"
                disabled={!connected}
                onClick={() => (active ? void cancelWaiting() : void seek(tc))}
                className={`relative flex h-24 flex-col items-center justify-center rounded-2xl border transition duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${active ? 'border-[#7FA650] bg-[#7FA650]/15' : 'border-white/[0.08] bg-[#232323] hover:-translate-y-0.5 hover:border-[#7FA650]/50 hover:bg-[#2a2a2a]'}`}
              >
                <span className="text-2xl font-bold tracking-tight text-white">{formatTimeControl(tc)}</span>
                <span className="mt-1 text-xs text-[#999]">{active ? 'Đang tìm… bấm để hủy' : speedOf(tc)}</span>
                {others > 0 && <span className="absolute right-2 top-2 rounded-full bg-[#7FA650] px-1.5 py-0.5 text-[10px] font-bold text-[#151515]" title="Số người đang chờ với thời gian này">{others} chờ</span>}
              </button>
            );
          })}
          <button
            type="button"
            disabled={!connected}
            onClick={() => { setCustomPurpose('seek'); setCustomOpen(true); }}
            className="flex h-24 flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-transparent text-[#bbb] transition hover:border-[#7FA650]/50 hover:text-white disabled:opacity-50"
          >
            <Settings2 size={22} />
            <span className="mt-1.5 text-sm font-semibold">Tùy chỉnh</span>
          </button>
        </div>
      </section>

      {waiting?.kind === 'seek' && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-[#7FA650]/40 p-4">
          <div className="flex items-center gap-3">
            <Loader2 className="animate-spin text-[#a8ca82]" size={20} />
            <div>
              <div className="text-sm font-semibold text-white">Đang tìm đối thủ {formatTimeControl(waiting.timeControl)}…</div>
              <div className="text-xs text-[#888]">Đã chờ {Math.max(0, Math.floor((now - waiting.since) / 1000))} giây · ván sẽ tự bắt đầu khi có người cùng thời gian</div>
            </div>
          </div>
          <Button variant="ghost" icon={<X size={15} />} onClick={() => void cancelWaiting()}>Hủy tìm</Button>
        </Card>
      )}

      <section aria-labelledby="play-friend">
        <div className="mb-3 flex items-center gap-2"><Users size={16} className="text-[#a8ca82]" /><h2 id="play-friend" className="text-base font-bold text-white">Chơi với bạn bè</h2></div>
        <Card className="p-5">
          {waiting?.kind === 'invite' ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm text-white"><Loader2 size={16} className="animate-spin text-[#a8ca82]" />Gửi link này cho bạn bè · {formatTimeControl(waiting.timeControl)}. Ván bắt đầu ngay khi họ mở link và chấp nhận.</div>
              <div className="flex gap-2">
                <input readOnly value={inviteUrl} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#181818] px-3 py-2.5 font-mono text-xs text-white outline-none" aria-label="Link mời" />
                <Button variant="primary" icon={copied ? <Check size={15} /> : <Copy size={15} />} onClick={() => void copyInvite()}>{copied ? 'Đã copy' : 'Copy'}</Button>
              </div>
              <Button variant="ghost" icon={<X size={15} />} onClick={() => void cancelWaiting()}>Hủy lời mời</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold text-[#999]">
                Thời gian
                <select
                  value={tcKey(inviteTc)}
                  onChange={(e) => {
                    if (e.target.value === 'custom') { setCustomPurpose('invite'); setCustomOpen(true); return; }
                    const [initial, inc] = e.target.value.split('+').map(Number);
                    setInviteTc({ initial, increment: inc });
                  }}
                  className="mt-1.5 block rounded-lg border border-white/10 bg-[#181818] px-3 py-2.5 text-sm text-white outline-none"
                >
                  {[...PRESETS, ...(PRESETS.some((p) => tcKey(p) === tcKey(inviteTc)) ? [] : [inviteTc])].map((tc) => (
                    <option key={tcKey(tc)} value={tcKey(tc)}>{formatTimeControl(tc)} · {speedOf(tc)}</option>
                  ))}
                  <option value="custom">Tùy chỉnh…</option>
                </select>
              </label>
              <Button variant="secondary" icon={<Link2 size={15} />} disabled={!connected} onClick={() => void createInvite(inviteTc)}>Tạo link mời</Button>
            </div>
          )}
        </Card>
      </section>

      <p className="flex items-center gap-2 text-xs text-[#777]">
        <Globe size={14} />
        {isGuest
          ? <>Bạn đang chơi với tư cách khách (<b className="text-[#aaa]">{me?.name || '…'}</b>). <Link to="/login" className="font-semibold text-[#a8ca82] hover:underline">Đăng nhập</Link> để lưu ván online vào lịch sử.</>
          : <>Ván online kết thúc sẽ được lưu vào lịch sử của bạn ở Dashboard.</>}
      </p>

      {customOpen && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setCustomOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="custom-title" className="ui-surface-enter w-full max-w-md rounded-2xl border border-white/10 bg-[#232323] p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 id="custom-title" className="text-lg font-bold text-white">Thời gian tùy chỉnh</h3>
              <button type="button" onClick={() => setCustomOpen(false)} aria-label="Đóng" className="rounded-lg p-1.5 text-[#888] hover:bg-white/[0.06] hover:text-white"><X size={18} /></button>
            </div>
            <div className="mt-5 space-y-5">
              <label className="block text-sm text-[#bbb]">
                Phút mỗi bên: <b className="text-white">{minutes < 1 ? formatTimeControl(customTc).split('+')[0] : minutes}</b>
                <input type="range" min={0} max={MINUTE_OPTIONS.length - 1} value={MINUTE_OPTIONS.indexOf(minutes)} onChange={(e) => setMinutes(MINUTE_OPTIONS[Number(e.target.value)])} className="mt-2 w-full accent-[#7FA650]" />
              </label>
              <label className="block text-sm text-[#bbb]">
                Cộng thêm mỗi nước (giây): <b className="text-white">{increment}</b>
                <input type="range" min={0} max={INCREMENT_OPTIONS.length - 1} value={INCREMENT_OPTIONS.indexOf(increment)} onChange={(e) => setIncrement(INCREMENT_OPTIONS[Number(e.target.value)])} className="mt-2 w-full accent-[#7FA650]" />
              </label>
              <div className="rounded-xl border border-white/[0.08] bg-[#181818] px-4 py-3 text-center">
                <div className="text-3xl font-bold text-white">{formatTimeControl(customTc)}</div>
                <div className="text-xs text-[#888]">{speedOf(customTc)} · ghép với người chọn đúng thời gian này</div>
              </div>
              {!customValid && <div className="text-xs text-[#ef8d89]">Dưới 30 giây thì cần có thời gian cộng thêm.</div>}
              <Button
                variant="primary"
                className="w-full"
                disabled={!customValid || !connected}
                onClick={() => {
                  setCustomOpen(false);
                  if (customPurpose === 'invite') { setInviteTc(customTc); void createInvite(customTc); }
                  else void seek(customTc);
                }}
              >
                {customPurpose === 'invite' ? 'Tạo link mời' : 'Tìm đối thủ'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
