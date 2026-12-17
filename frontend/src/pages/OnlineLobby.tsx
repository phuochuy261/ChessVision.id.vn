import { BOARD_SQUARE_STYLES } from '../lib/boardThemes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePageMeta } from '../lib/seo';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, Copy, Dices, Globe, LayoutGrid, Link2, Loader2, Pencil, Settings2, Shuffle, Swords, Users, X, Zap } from 'lucide-react';
import { Chessboard } from 'react-chessboard';
import { Card } from '../components/ui/Card';
import LivePanel from '../components/online/LivePanel';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { formatTimeControl, PRESETS, request, speedOf, tcKey, useOnline, type TimeControl } from '../lib/online';

const MINUTE_OPTIONS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 45, 60, 75, 90, 120, 150, 180];
const INCREMENT_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 45, 60, 90, 120, 180];

type Variant = 'standard' | 'chess960';
type InviteBoard = 'standard' | 'chess960' | 'custom';
type ColorChoice = 'w' | 'b' | 'random';

type Waiting =
  | { kind: 'seek'; timeControl: TimeControl; since: number; variant: Variant }
  | { kind: 'random'; since: number }
  | { kind: 'invite'; timeControl: TimeControl; code: string }
  | null;

interface InviteInfo { from: string; timeControl: TimeControl; isOwn: boolean; variant: InviteBoard; fen: string | null; yourColor: ColorChoice }

const seekKey = (tc: TimeControl, variant: Variant) => `${variant === 'chess960' ? '960:' : ''}${tcKey(tc)}`;
const COLOR_LABEL: Record<ColorChoice, string> = { w: 'Trắng', b: 'Đen', random: 'Ngẫu nhiên' };

/** Small read-only board preview. */
function MiniBoard({ fen, orientation = 'white', size = 'w-36' }: { fen: string; orientation?: 'white' | 'black'; size?: string }) {
  return (
    <div className={`${size} shrink-0 overflow-hidden rounded-lg ring-1 ring-black/20`}>
      <Chessboard options={{ id: `mini-${fen}`, position: fen, boardOrientation: orientation, allowDragging: false, showNotation: false, animationDurationInMs: 0, ...BOARD_SQUARE_STYLES, boardStyle: { width: '100%', aspectRatio: '1 / 1' } }} />
    </div>
  );
}

export default function OnlineLobby() {
  usePageMeta('Chơi cờ vua online', 'Ghép trận cờ vua online nhanh hoặc ngẫu nhiên, mời bạn bè bằng link, chơi Chess960 hoặc thế cờ chấp quân.', '/online');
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
  const [variant, setVariant] = useState<Variant>('standard');
  const [customFen, setCustomFen] = useState<string | null>(() => (location.state as { customFen?: string } | null)?.customFen ?? sessionStorage.getItem('onlineCustomFen'));
  const [inviteBoard, setInviteBoard] = useState<InviteBoard>(() => ((location.state as { customFen?: string } | null)?.customFen ? 'custom' : 'standard'));
  const [inviteColor, setInviteColor] = useState<ColorChoice>('random');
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
    if (pending?.kind === 'seek' || pending?.kind === 'random') socket.emit('seek:cancel', () => undefined);
    if (pending?.kind === 'invite') socket.emit('challenge:cancel', () => undefined);
  }, [socket]);

  // A seek is lost if the connection drops: put it back after reconnecting.
  useEffect(() => {
    const pending = waitingRef.current;
    if (!connected || !pending) return;
    if (pending.kind === 'seek') void request('seek:start', { ...pending.timeControl, variant: pending.variant });
    if (pending.kind === 'random') void request('seek:random');
  }, [connected]);

  // Coming back from "Tùy chọn bàn cờ" with a position: use it for the invite.
  useEffect(() => {
    const fromEditor = (location.state as { customFen?: string } | null)?.customFen;
    if (!fromEditor) return;
    setCustomFen(fromEditor);
    setInviteBoard('custom');
    navigate(location.pathname, { replace: true, state: null });
    window.setTimeout(() => document.getElementById('play-friend')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  useEffect(() => {
    if (!waiting || (waiting.kind !== 'seek' && waiting.kind !== 'random')) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  useEffect(() => {
    if (!inviteCode || !connected) return;
    request<{ ok: boolean; error?: string } & Partial<InviteInfo>>('challenge:info', { code: inviteCode })
      .then((response) => {
        if (response.ok) setInvite({ from: response.from!, timeControl: response.timeControl!, isOwn: Boolean(response.isOwn), variant: response.variant ?? 'standard', fen: response.fen ?? null, yourColor: response.yourColor ?? 'random' });
        else setInviteError(response.error || 'Lời mời không hợp lệ');
      })
      .catch((err) => setInviteError(err.message));
  }, [inviteCode, connected]);

  const seek = async (timeControl: TimeControl, seekVariant: Variant = variant) => {
    setError('');
    if (waiting?.kind === 'invite') await request('challenge:cancel');
    try {
      const response = await request<{ ok: boolean; matched?: boolean; error?: string; activeGameId?: string }>('seek:start', { ...timeControl, variant: seekVariant });
      if (!response.ok) {
        if (response.activeGameId) return navigate(`/online/game/${response.activeGameId}`);
        return setError(response.error || 'Không thể tìm trận');
      }
      if (!response.matched) setWaiting({ kind: 'seek', timeControl, since: Date.now(), variant: seekVariant });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tìm trận');
    }
  };

  // "Chơi nhanh" buttons elsewhere (dashboard) open the lobby with a time control: seek it once.
  const quickSeek = (location.state as { quickSeek?: TimeControl } | null)?.quickSeek;
  useEffect(() => {
    if (!quickSeek || !connected) return;
    navigate(location.pathname, { replace: true, state: null });
    void seek(quickSeek, 'standard');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickSeek, connected]);

  const seekRandom = async () => {
    setError('');
    if (waiting?.kind === 'invite') await request('challenge:cancel');
    try {
      const response = await request<{ ok: boolean; matched?: boolean; error?: string; activeGameId?: string }>('seek:random');
      if (!response.ok) {
        if (response.activeGameId) return navigate(`/online/game/${response.activeGameId}`);
        return setError(response.error || 'Không thể ghép trận');
      }
      if (!response.matched) setWaiting({ kind: 'random', since: Date.now() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể ghép trận');
    }
  };

  const cancelWaiting = async () => {
    if (waiting?.kind === 'seek' || waiting?.kind === 'random') await request('seek:cancel').catch(() => undefined);
    if (waiting?.kind === 'invite') await request('challenge:cancel').catch(() => undefined);
    setWaiting(null);
  };

  const createInvite = async (timeControl: TimeControl) => {
    setError('');
    if (waiting?.kind === 'seek' || waiting?.kind === 'random') await request('seek:cancel');
    if (inviteBoard === 'custom' && !customFen) return navigate('/online/setup');
    try {
      const payload = {
        ...timeControl,
        color: inviteColor,
        variant: inviteBoard === 'chess960' ? 'chess960' : 'standard',
        fen: inviteBoard === 'custom' ? customFen : undefined,
      };
      const response = await request<{ ok: boolean; code?: string; error?: string; activeGameId?: string }>('challenge:create', payload);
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
  const autoVariant = (location.state as { variant?: Variant } | null)?.variant ?? 'standard';
  useEffect(() => {
    if (!autoSeek || !connected) return;
    navigate(location.pathname, { replace: true, state: null });
    setVariant(autoVariant);
    void seek(autoSeek, autoVariant);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSeek, connected]);

  const customTc = useMemo<TimeControl>(() => ({ initial: Math.round(minutes * 60), increment }), [minutes, increment]);
  const customValid = customTc.initial > 0 && !(customTc.initial < 30 && customTc.increment === 0);

  return (
    <div className="ui-fade-in mx-auto max-w-5xl space-y-6">
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-[.16em] text-brand-primary">Thời gian thực</div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Chơi online</h1>
          <p className="mt-1 text-sm text-[#888]">Chọn thời gian để ghép cặp nhanh với người khác, hoặc gửi link mời bạn bè.</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-[#999]">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${connected ? 'border-brand-primary/30 bg-brand-primary/10 text-[#a8ca82]' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-brand-primary' : 'animate-pulse bg-amber-300'}`} />
            {connected ? 'Đã kết nối' : 'Đang kết nối máy chủ…'}
          </span>
          {stats && <span><b className="text-white">{stats.online}</b> đang online · <b className="text-white">{stats.playing}</b> ván đang diễn ra</span>}
        </div>
      </section>

      {me?.activeGameId && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-brand-primary/40 p-4">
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
                {invite.fen ? <MiniBoard fen={invite.fen} orientation={invite.yourColor === 'b' ? 'black' : 'white'} size="w-24" /> : <div className="grid h-11 w-11 place-items-center rounded-xl bg-brand-primary/15 text-[#a8ca82]"><Swords size={20} /></div>}
                <div>
                  <div className="font-bold text-white">{invite.from} mời bạn chơi một ván</div>
                  <div className="text-sm text-[#999]">
                    {formatTimeControl(invite.timeControl)} · {speedOf(invite.timeControl)}
                    {invite.variant === 'chess960' && ' · Chess960'}{invite.variant === 'custom' && ' · thế cờ tùy chỉnh'}
                    {' · '}{invite.yourColor === 'random' ? 'màu quân ngẫu nhiên' : <>bạn cầm quân <b className="text-white">{COLOR_LABEL[invite.yourColor]}</b></>}
                  </div>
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2"><Zap size={16} className="text-[#a8ca82]" /><h2 id="quick-pairing" className="text-base font-bold text-white">Ghép cặp nhanh</h2></div>
          <div role="radiogroup" aria-label="Thể loại" className="inline-flex rounded-xl border border-white/[0.08] bg-bg-sunken p-1 text-xs font-bold">
            {(['standard', 'chess960'] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={variant === v} onClick={() => setVariant(v)} className={`rounded-lg px-3 py-1.5 transition ${variant === v ? 'bg-brand-primary text-[#151515]' : 'text-[#aaa] hover:text-white'}`}>
                {v === 'standard' ? 'Cờ chuẩn' : 'Chess960'}
              </button>
            ))}
          </div>
        </div>
        {variant === 'chess960' && <p className="-mt-1 mb-3 text-xs text-[#888]">Chess960: quân hàng sau được xếp ngẫu nhiên (giống nhau cho hai bên). Nhập thành: kéo Vua lên ô Xe của mình.</p>}
        <button
          type="button"
          disabled={!connected}
          onClick={() => (waiting?.kind === 'random' ? void cancelWaiting() : void seekRandom())}
          className={`mb-3 flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${waiting?.kind === 'random' ? 'border-brand-primary bg-brand-primary/15' : 'border-brand-primary/35 bg-gradient-to-r from-brand-primary/15 to-transparent hover:border-brand-primary/70'}`}
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-primary text-[#151515]">{waiting?.kind === 'random' ? <Loader2 size={22} className="animate-spin" /> : <Shuffle size={22} />}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-white">{waiting?.kind === 'random' ? 'Đang ghép ngẫu nhiên… bấm để hủy' : 'Ghép trận ngẫu nhiên'}</span>
            <span className="block text-xs text-[#999]">Đấu ngay với người đang tìm trận (theo thời gian của họ). Không có ai thì chờ người khác — hai người cùng bấm sẽ đánh 5+0.</span>
          </span>
          {(() => { const others = (stats?.waiting ?? 0) - (waiting?.kind === 'seek' || waiting?.kind === 'random' ? 1 : 0); return others > 0 ? <span className="shrink-0 rounded-full bg-brand-primary px-2 py-0.5 text-[11px] font-bold text-[#151515]">{others} đang chờ</span> : null; })()}
        </button>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {PRESETS.map((tc) => {
            const key = seekKey(tc, variant);
            const active = waiting?.kind === 'seek' && seekKey(waiting.timeControl, waiting.variant) === key;
            const others = (stats?.seeks[key] || 0) - (active ? 1 : 0);
            return (
              <button
                key={key}
                type="button"
                disabled={!connected}
                onClick={() => (active ? void cancelWaiting() : void seek(tc))}
                className={`relative flex h-24 flex-col items-center justify-center rounded-2xl border transition duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${active ? 'border-brand-primary bg-brand-primary/15' : 'border-white/[0.08] bg-bg-panel hover:-translate-y-0.5 hover:border-brand-primary/50 hover:bg-bg-panel-light'}`}
              >
                <span className="text-2xl font-bold tracking-tight text-white">{formatTimeControl(tc)}</span>
                <span className="mt-1 text-xs text-[#999]">{active ? 'Đang tìm… bấm để hủy' : speedOf(tc)}</span>
                {others > 0 && <span className="absolute right-2 top-2 rounded-full bg-brand-primary px-1.5 py-0.5 text-[10px] font-bold text-[#151515]" title="Số người đang chờ với thời gian này">{others} chờ</span>}
              </button>
            );
          })}
          <button
            type="button"
            disabled={!connected}
            onClick={() => { setCustomPurpose('seek'); setCustomOpen(true); }}
            className="flex h-24 flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-transparent text-[#bbb] transition hover:border-brand-primary/50 hover:text-white disabled:opacity-50"
          >
            <Settings2 size={22} />
            <span className="mt-1.5 text-sm font-semibold">Tùy chỉnh</span>
          </button>
        </div>
      </section>

      {waiting?.kind === 'seek' && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-brand-primary/40 p-4">
          <div className="flex items-center gap-3">
            <Loader2 className="animate-spin text-[#a8ca82]" size={20} />
            <div>
              <div className="text-sm font-semibold text-white">Đang tìm đối thủ {formatTimeControl(waiting.timeControl)}{waiting.variant === 'chess960' ? ' · Chess960' : ''}…</div>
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
              <div className="flex items-center gap-2 text-sm text-white"><Loader2 size={16} className="shrink-0 animate-spin text-[#a8ca82]" />Gửi link này cho bạn bè · {formatTimeControl(waiting.timeControl)}{inviteBoard === 'chess960' ? ' · Chess960' : inviteBoard === 'custom' ? ' · thế cờ tùy chỉnh' : ''} · bạn cầm {COLOR_LABEL[inviteColor].toLowerCase()}. Ván bắt đầu ngay khi họ mở link và chấp nhận.</div>
              <div className="flex gap-2">
                <input readOnly value={inviteUrl} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-bg-dark px-3 py-2.5 font-mono text-xs text-white outline-none" aria-label="Link mời" />
                <Button variant="primary" icon={copied ? <Check size={15} /> : <Copy size={15} />} onClick={() => void copyInvite()}>{copied ? 'Đã copy' : 'Copy'}</Button>
              </div>
              <Button variant="ghost" icon={<X size={15} />} onClick={() => void cancelWaiting()}>Hủy lời mời</Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 text-xs font-semibold text-[#999]">Bàn cờ</div>
                <div className="grid grid-cols-3 gap-2">
                  {([['standard', 'Bàn chuẩn', LayoutGrid], ['chess960', 'Chess960', Dices], ['custom', 'Tùy chọn bàn cờ', Pencil]] as const).map(([value, label, Icon]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => { if (value === 'custom' && !customFen) return navigate('/online/setup'); setInviteBoard(value); }}
                      className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-bold transition ${inviteBoard === value ? 'border-brand-primary bg-brand-primary/15 text-white' : 'border-white/[0.08] bg-bg-sunken text-[#aaa] hover:border-white/20 hover:text-white'}`}
                    >
                      <Icon size={18} />{label}
                    </button>
                  ))}
                </div>
                {inviteBoard === 'custom' && customFen && (
                  <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.08] bg-bg-sunken p-3">
                    <MiniBoard fen={customFen} orientation={inviteColor === 'b' ? 'black' : 'white'} size="w-28" />
                    <div className="min-w-0 flex-1 space-y-1.5 text-xs text-[#999]">
                      <div><b className="text-white">{customFen.split(' ')[1] === 'w' ? 'Trắng' : 'Đen'}</b> đi trước</div>
                      <Button variant="secondary" icon={<Pencil size={14} />} onClick={() => navigate('/online/setup')}>Sửa thế cờ</Button>
                    </div>
                  </div>
                )}
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold text-[#999]">Bạn cầm quân</div>
                <div className="inline-flex rounded-xl border border-white/[0.08] bg-bg-sunken p-1 text-xs font-bold">
                  {(['w', 'random', 'b'] as const).map((c) => (
                    <button key={c} type="button" onClick={() => setInviteColor(c)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${inviteColor === c ? 'bg-brand-primary text-[#151515]' : 'text-[#aaa] hover:text-white'}`}>
                      <span aria-hidden>{c === 'w' ? '♔' : c === 'b' ? '♚' : '⚄'}</span>{COLOR_LABEL[c]}
                    </button>
                  ))}
                </div>
              </div>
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
                  className="mt-1.5 block rounded-lg border border-white/10 bg-bg-dark px-3 py-2.5 text-sm text-white outline-none"
                >
                  {[...PRESETS, ...(PRESETS.some((p) => tcKey(p) === tcKey(inviteTc)) ? [] : [inviteTc])].map((tc) => (
                    <option key={tcKey(tc)} value={tcKey(tc)}>{formatTimeControl(tc)} · {speedOf(tc)}</option>
                  ))}
                  <option value="custom">Tùy chỉnh…</option>
                </select>
              </label>
              <Button variant="primary" icon={<Link2 size={15} />} disabled={!connected} onClick={() => void createInvite(inviteTc)}>Tạo link mời</Button>
            </div>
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

      <LivePanel meId={me?.id} />

      {customOpen && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setCustomOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="custom-title" className="ui-surface-enter w-full max-w-md rounded-2xl border border-white/10 bg-bg-panel p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 id="custom-title" className="text-lg font-bold text-white">Thời gian tùy chỉnh</h3>
              <button type="button" onClick={() => setCustomOpen(false)} aria-label="Đóng" className="rounded-lg p-1.5 text-[#888] hover:bg-white/[0.06] hover:text-white"><X size={18} /></button>
            </div>
            <div className="mt-5 space-y-5">
              <label className="block text-sm text-[#bbb]">
                Phút mỗi bên: <b className="text-white">{minutes < 1 ? formatTimeControl(customTc).split('+')[0] : minutes}</b>
                <input type="range" min={0} max={MINUTE_OPTIONS.length - 1} value={MINUTE_OPTIONS.indexOf(minutes)} onChange={(e) => setMinutes(MINUTE_OPTIONS[Number(e.target.value)])} className="mt-2 w-full accent-brand-primary" />
              </label>
              <label className="block text-sm text-[#bbb]">
                Cộng thêm mỗi nước (giây): <b className="text-white">{increment}</b>
                <input type="range" min={0} max={INCREMENT_OPTIONS.length - 1} value={INCREMENT_OPTIONS.indexOf(increment)} onChange={(e) => setIncrement(INCREMENT_OPTIONS[Number(e.target.value)])} className="mt-2 w-full accent-brand-primary" />
              </label>
              <div className="rounded-xl border border-white/[0.08] bg-bg-dark px-4 py-3 text-center">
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
                {customPurpose === 'invite' ? 'Tạo link mời' : `Tìm đối thủ${variant === 'chess960' ? ' Chess960' : ''}`}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
