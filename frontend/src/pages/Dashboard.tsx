import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clipboard, Clock3, FileText, RefreshCw, Trash2, Upload } from 'lucide-react';
import { MiniBoard } from '../lib/puzzles';
import { useAuth } from '../context/AuthContext';
import { getErrorMessage, api, type GameData } from '../lib/api';
import { detectOpening } from '../lib/chessAnalysis';
import { Button } from '../components/ui/Button';
import { useEngine, type EngineSource } from '../context/EngineContext';
import { useActiveGameStatus } from '../context/ActiveGameContext';
import { analyzeGame } from '../lib/gameAnalysis';
import { formatTimeControl, type TimeControl } from '../lib/online';

interface OnlineGameData {
  id: string;
  whiteName: string;
  blackName: string;
  whiteUserId: string | null;
  blackUserId: string | null;
  timeControl: string;
  result: string;
  termination: string;
  pgn: string;
  moveCount: number;
  createdAt: string;
}
interface RecognizedPositionData { id: string; fen: string; createdAt: string }

const panel = 'rounded-lg border border-white/[0.07] bg-bg-card';

const QUICK: { label: string; items: TimeControl[] }[] = [
  { label: 'Bullet', items: [{ initial: 60, increment: 0 }, { initial: 120, increment: 1 }] },
  { label: 'Blitz', items: [{ initial: 180, increment: 0 }, { initial: 180, increment: 2 }, { initial: 300, increment: 0 }] },
  { label: 'Rapid', items: [{ initial: 600, increment: 0 }, { initial: 900, increment: 10 }] },
];

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}
/** Vietnamese names put the given name last: "Nguyễn Bá Phước Huy" → "Huy". */
const firstName = (name: string) => name.trim().split(/\s+/).pop() ?? name;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });

function SectionHead({ title, note, action }: { title: string; note?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold text-white">{title}</h2>
        {note && <p className="text-xs text-[#7d7d7d]">{note}</p>}
      </div>
      {action}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-8 text-center text-sm text-[#7d7d7d]">{children}</div>;
}

function GuestNote({ text }: { text: string }) {
  return <Empty>{text} <Link to="/login" className="font-semibold text-brand-primary hover:underline">Đăng nhập</Link></Empty>;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const { isGuest, user } = useAuth();
  const { aiLocked } = useActiveGameStatus();
  const LOCKED = 'Bạn đang có trận online dở: phân tích và nhận diện bàn cờ tạm khóa tới khi trận kết thúc.';
  const [onlineGames, setOnlineGames] = useState<OnlineGameData[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(true);
  const [analyzingOnlineId, setAnalyzingOnlineId] = useState<string | null>(null);
  const [games, setGames] = useState<GameData[]>([]);
  const [loading, setLoading] = useState(true);
  const [pgnText, setPgnText] = useState('');
  const [fileName, setFileName] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizedPositions, setRecognizedPositions] = useState<RecognizedPositionData[]>([]);
  const [recognitionLoading, setRecognitionLoading] = useState(true);
  const { engineSource, setEngineSource } = useEngine();

  const loadGames = useCallback(async () => {
    if (isGuest) { setGames([]); setLoading(false); return; }
    setLoading(true);
    try { const res = await api.get('/api/games', { params: { limit: 50 } }); setGames(res.data.data.games as GameData[]); }
    catch (err) { setError(getErrorMessage(err, 'Không tải được lịch sử ván đấu')); }
    finally { setLoading(false); }
  }, [isGuest]);
  const loadRecognized = useCallback(async () => {
    if (isGuest) { setRecognizedPositions([]); setRecognitionLoading(false); return; }
    setRecognitionLoading(true);
    try { const res = await api.get('/api/games/recognized-positions/recent'); setRecognizedPositions(res.data.data.positions as RecognizedPositionData[]); }
    catch (err) { setError(getErrorMessage(err, 'Không tải được những thế cờ gần đây')); }
    finally { setRecognitionLoading(false); }
  }, [isGuest]);
  const loadOnline = useCallback(async () => {
    if (isGuest) { setOnlineGames([]); setOnlineLoading(false); return; }
    setOnlineLoading(true);
    try { const res = await api.get('/api/games/online/recent'); setOnlineGames(res.data.data.games as OnlineGameData[]); }
    catch (err) { setError(getErrorMessage(err, 'Không tải được ván online')); }
    finally { setOnlineLoading(false); }
  }, [isGuest]);
  useEffect(() => { void loadOnline(); }, [loadOnline]);
  useEffect(() => { void loadGames(); }, [loadGames]);
  useEffect(() => { void loadRecognized(); }, [loadRecognized]);

  const analyzeOnlineGame = async (game: OnlineGameData) => {
    if (aiLocked) { setError(LOCKED); return; }
    setAnalyzingOnlineId(game.id); setError('');
    try { const res = await analyzeGame(game.pgn, engineSource); navigate(`/analysis/${res.data.data.game.id}`); }
    catch (err) { setError(getErrorMessage(err, 'Phân tích thất bại')); }
    finally { setAnalyzingOnlineId(null); }
  };
  const handleAnalyze = async () => {
    if (aiLocked) { setError(LOCKED); return; }
    if (!pgnText.trim()) { setError('Vui lòng tải tệp PGN hoặc dán nội dung PGN'); return; }
    setAnalyzing(true); setError('');
    try {
      const res = await analyzeGame(pgnText, engineSource);
      const game = res.data.data.game as GameData;
      setPgnText(''); setFileName('');
      await loadGames();
      navigate(`/analysis/${game.id}`);
    } catch (err) { setError(getErrorMessage(err, 'Phân tích thất bại')); }
    finally { setAnalyzing(false); }
  };
  const onPickFile = async (file: File | null) => {
    if (!file) return;
    setFileName(file.name); setError('');
    try { setPgnText(await file.text()); } catch { setError('Không đọc được tệp PGN'); }
  };
  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('Xóa ván đấu này?')) return;
    setDeletingId(id);
    try { await api.delete(`/api/games/${id}`); setGames((prev) => prev.filter((g) => g.id !== id)); }
    catch (err) { setError(getErrorMessage(err, 'Xóa ván đấu thất bại')); }
    finally { setDeletingId(null); }
  };
  const openRecognized = (fen: string) => { sessionStorage.setItem('recognitionFen', fen); navigate('/recognition'); };
  const deleteRecognized = async (event: React.MouseEvent, id: string) => {
    event.stopPropagation();
    try { await api.delete(`/api/games/recognized-positions/${id}`); setRecognizedPositions((items) => items.filter((item) => item.id !== id)); }
    catch (err) { setError(getErrorMessage(err, 'Không xóa được thế cờ')); }
  };
  const recognizeImage = async (blob: Blob) => {
    if (aiLocked) { setError(LOCKED); return; }
    if (!blob.type.startsWith('image/')) { setError('Vui lòng chọn một tệp ảnh hợp lệ'); return; }
    setRecognizing(true); setError('');
    try {
      const imageBase64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.onerror = reject; reader.readAsDataURL(blob); });
      const response = await api.post('/api/games/predict-fen', { imageBase64, orientation: 'auto' });
      const predictedFen = response.data?.data?.fen;
      if (!predictedFen) throw new Error('AI không trả về FEN');
      sessionStorage.setItem('recognitionFen', predictedFen);
      navigate('/recognition');
    } catch (err) { setError(getErrorMessage(err, 'Không thể nhận diện ảnh bàn cờ')); }
    finally { setRecognizing(false); }
  };
  const pasteBoardImage = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) { const type = item.types.find((v) => v.startsWith('image/')); if (type) { await recognizeImage(await item.getType(type)); return; } }
      setError('Clipboard không có ảnh');
    } catch (err) { setError(getErrorMessage(err, 'Trình duyệt chưa cho phép đọc ảnh clipboard')); }
  };

  const favorite = useMemo(() => {
    const counts = new Map<string, number>();
    games.forEach((g) => { const o = detectOpening(g.moves || []); if (!o.startsWith('Ngoài thư viện')) counts.set(o, (counts.get(o) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  }, [games]);
  const record = useMemo(() => {
    let win = 0, draw = 0, loss = 0;
    onlineGames.forEach((g) => {
      if (g.result === '1/2-1/2') { draw++; return; }
      const mine = g.whiteUserId === user?.id ? '1-0' : '0-1';
      if (g.result === mine) win++; else if (g.result === '1-0' || g.result === '0-1') loss++;
    });
    const total = win + draw + loss;
    return { win, draw, loss, total, rate: total ? Math.round(((win + draw / 2) / total) * 100) : 0 };
  }, [onlineGames, user?.id]);

  const chooseEngine = (source: EngineSource) => setEngineSource(source);
  const today = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="ui-fade-in mx-auto max-w-[1180px] space-y-6">
      {isGuest && (
        <div className="flex flex-col justify-between gap-2 border-l-2 border-amber-400/70 bg-amber-400/[0.06] px-4 py-3 sm:flex-row sm:items-center">
          <p className="text-sm text-[#d8d0b8]">Bạn đang chơi với tư cách khách. Mọi tính năng đều dùng được, chỉ là lịch sử sẽ không được lưu.</p>
          <Link to="/register" className="shrink-0 text-sm font-semibold text-amber-200 hover:underline">Tạo tài khoản →</Link>
        </div>
      )}

      <header className="flex flex-col justify-between gap-3 border-b border-white/[0.06] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs capitalize text-[#7d7d7d]">{today}</p>
          <h1 className="mt-0.5 text-[26px] font-semibold tracking-tight text-white">{greeting()}{user?.name ? `, ${firstName(user.name)}` : ''}</h1>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-[#7d7d7d]">Engine</span>
          <div role="radiogroup" aria-label="Engine phân tích" className="inline-flex rounded-md border border-white/[0.08] p-0.5">
            {([['offline', 'Stockfish 18', 'Chạy trên CPU máy bạn'], ['online', 'Cloud', 'Máy chủ tính giúp, nhẹ máy']] as const).map(([source, label, hint]) => (
              <button key={source} type="button" role="radio" aria-checked={engineSource === source} title={hint} onClick={() => chooseEngine(source)}
                className={`rounded px-2.5 py-1 font-semibold transition ${engineSource === source ? 'bg-white/[0.09] text-white' : 'text-[#888] hover:text-white'}`}>{label}</button>
            ))}
          </div>
        </div>
      </header>

      {error && <div role="alert" className="rounded-md border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-sm text-[#ef8d89]">{error}</div>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className={`${panel} p-4 sm:p-5`}>
          <div className="flex items-baseline justify-between">
            <h2 className="text-[15px] font-semibold text-white">Ghép trận nhanh</h2>
            <Link to="/online" className="text-xs text-[#9a9a9a] hover:text-white">Thể thức khác, mời bạn →</Link>
          </div>
          <div className="mt-3 space-y-2.5">
            {QUICK.map((row) => (
              <div key={row.label} className="flex items-center gap-2">
                <span className="w-14 shrink-0 text-xs text-[#7d7d7d]">{row.label}</span>
                <div className="flex flex-1 flex-wrap gap-1.5">
                  {row.items.map((tc) => (
                    <button key={`${tc.initial}+${tc.increment}`} type="button" onClick={() => navigate('/online', { state: { quickSeek: tc } })}
                      className="min-w-[72px] flex-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-3 py-2 font-mono text-sm font-semibold tabular-nums text-white transition hover:border-brand-primary/60 hover:bg-brand-primary/10 sm:flex-none">
                      {formatTimeControl(tc)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-white/[0.06] pt-3 text-sm">
            <Link to="/play/computer" className="text-[#cfcfcf] hover:text-white">Đấu với máy</Link>
            <Link to="/play/practice" className="text-[#cfcfcf] hover:text-white">Tự luyện</Link>
            <Link to="/play/two-player" className="text-[#cfcfcf] hover:text-white">2 người cùng máy</Link>
            <Link to="/tournaments" className="text-[#cfcfcf] hover:text-white">Đấu giải</Link>
            <Link to="/friends" className="text-[#cfcfcf] hover:text-white">Mời bạn bè</Link>
          </div>
        </section>

        <section className={`${panel} p-4 sm:p-5`}>
          <h2 className="text-[15px] font-semibold text-white">Phong độ</h2>
          {record.total ? (
            <>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tabular-nums text-white">{record.rate}%</span>
                <span className="text-xs text-[#7d7d7d]">điểm trên {record.total} ván online gần nhất</span>
              </div>
              <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
                <span className="bg-brand-primary" style={{ width: `${(record.win / record.total) * 100}%` }} />
                <span className="bg-[#8a8a8a]" style={{ width: `${(record.draw / record.total) * 100}%` }} />
                <span className="bg-[#c25450]" style={{ width: `${(record.loss / record.total) * 100}%` }} />
              </div>
              <div className="mt-1.5 flex gap-4 text-xs tabular-nums text-[#9a9a9a]"><span>{record.win} thắng</span><span>{record.draw} hòa</span><span>{record.loss} thua</span></div>
            </>
          ) : <p className="mt-3 text-sm text-[#7d7d7d]">Chơi vài ván online để xem phong độ của bạn.</p>}
          <dl className="mt-4 space-y-2 border-t border-white/[0.06] pt-3 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-[#7d7d7d]">Ván đã phân tích</dt><dd className="tabular-nums text-white">{games.length}</dd></div>
            <div className="flex justify-between gap-3"><dt className="shrink-0 text-[#7d7d7d]">Khai cuộc hay dùng</dt><dd className="truncate text-right text-white" title={favorite?.[0]}>{favorite ? favorite[0] : '—'}</dd></div>
          </dl>
        </section>
      </div>

      <section>
        <SectionHead title="Học" note="Mỗi ngày một chút" />
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['/puzzles', 'Câu đố chiếu hết', 'Gần 600 thế cờ, tự chuyển từ hết 1 sang hết 2, 3…'],
            ['/openings', 'Khai cuộc', 'Giải thích từng nước, đi thử biến của riêng bạn'],
            ['/mates', 'Chiếu hết cơ bản', 'Hai xe, vua hậu, vua xe, mã tượng… có hướng dẫn'],
          ].map(([to, title, text]) => (
            <Link key={to} to={to} className={`${panel} group block p-4 transition hover:border-white/20`}>
              <div className="flex items-center justify-between text-sm font-semibold text-white">{title}<ArrowRight size={15} className="text-[#666] transition group-hover:translate-x-0.5 group-hover:text-white" /></div>
              <p className="mt-1 text-xs leading-5 text-[#8a8a8a]">{text}</p>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section>
          <SectionHead title="Ván online gần đây" action={!isGuest && <button onClick={() => void loadOnline()} className="text-xs text-[#9a9a9a] hover:text-white"><RefreshCw size={13} className="mr-1 inline" />Làm mới</button>} />
          <div className={`${panel} overflow-hidden`}>
            {isGuest ? <GuestNote text="Ván online của khách không được lưu." /> : onlineLoading ? <Empty>Đang tải…</Empty> : onlineGames.length === 0 ? <Empty>Chưa có ván nào. <Link to="/online" className="font-semibold text-brand-primary hover:underline">Chơi online</Link></Empty> : (
              <table className="w-full text-sm">
                <tbody className="divide-y divide-white/[0.05]">
                  {onlineGames.slice(0, 8).map((game) => {
                    const meWhite = game.whiteUserId === user?.id;
                    const won = game.result === (meWhite ? '1-0' : '0-1');
                    const draw = game.result === '1/2-1/2';
                    const opponent = meWhite ? game.blackName : game.whiteName;
                    return (
                      <tr key={game.id} className="hover:bg-white/[0.02]">
                        <td className="w-1 py-2.5 pl-4 pr-2"><span className={`inline-block h-2 w-2 rounded-full ${draw ? 'bg-[#8a8a8a]' : won ? 'bg-brand-primary' : 'bg-[#c25450]'}`} title={draw ? 'Hòa' : won ? 'Thắng' : 'Thua'} /></td>
                        <td className="max-w-0 py-2.5 pr-2"><div className="truncate text-white">{opponent}</div><div className="truncate text-[11px] text-[#7d7d7d]">{meWhite ? 'Trắng' : 'Đen'} · {game.termination}</div></td>
                        <td className="hidden py-2.5 pr-2 font-mono text-xs tabular-nums text-[#9a9a9a] sm:table-cell">{game.timeControl}</td>
                        <td className="py-2.5 pr-2 text-right text-xs tabular-nums text-[#7d7d7d]">{shortDate(game.createdAt)}</td>
                        <td className="py-2.5 pr-3 text-right"><button onClick={() => void analyzeOnlineGame(game)} disabled={analyzingOnlineId !== null} className="rounded px-2 py-1 text-xs font-semibold text-brand-primary hover:bg-brand-primary/10 disabled:opacity-50">{analyzingOnlineId === game.id ? 'Đang…' : 'Phân tích'}</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section>
          <SectionHead title="Thế cờ đã nhận diện" action={!isGuest && <button onClick={() => void loadRecognized()} className="text-xs text-[#9a9a9a] hover:text-white"><RefreshCw size={13} className="mr-1 inline" />Làm mới</button>} />
          <div className={`${panel} overflow-hidden`}>
            {isGuest ? <GuestNote text="Khách vẫn nhận diện được, nhưng không lưu lại." /> : recognitionLoading ? <Empty>Đang tải…</Empty> : recognizedPositions.length === 0 ? <Empty>Chưa có. Tải ảnh bàn cờ ở phía dưới.</Empty> : (
              <ul className="divide-y divide-white/[0.05]">
                {recognizedPositions.slice(0, 5).map((position) => (
                  <li key={position.id}>
                    <div role="button" tabIndex={0} onClick={() => openRecognized(position.fen)} onKeyDown={(e) => { if (e.key === 'Enter') openRecognized(position.fen); }} className="group flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-white/[0.02]">
                      <div className="w-12 shrink-0 overflow-hidden rounded-sm"><MiniBoard fen={position.fen} /></div>
                      <div className="min-w-0 flex-1 text-xs"><div className="text-white">{position.fen.split(' ')[1] === 'b' ? 'Đen đi' : 'Trắng đi'}</div><div className="text-[#7d7d7d]">{new Date(position.createdAt).toLocaleString('vi-VN')}</div></div>
                      <button type="button" aria-label="Xóa thế cờ" onClick={(e) => void deleteRecognized(e, position.id)} className="rounded p-1.5 text-[#666] opacity-0 transition hover:text-[#e47d79] group-hover:opacity-100"><Trash2 size={14} /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <section id="history">
        <SectionHead title="Ván đã phân tích" action={!isGuest && <button onClick={() => void loadGames()} className="text-xs text-[#9a9a9a] hover:text-white"><RefreshCw size={13} className="mr-1 inline" />Làm mới</button>} />
        <div className={`${panel} overflow-hidden`}>
          {isGuest ? <GuestNote text="Bản phân tích của khách giữ 24 giờ qua link, không có danh sách." /> : loading ? <Empty>Đang tải…</Empty> : games.length === 0 ? <Empty>Chưa có ván nào. Dán PGN ở ngay dưới để bắt đầu.</Empty> : (
            <table className="w-full text-sm">
              <thead><tr className="border-b border-white/[0.06] text-left text-[11px] text-[#7d7d7d]"><th className="py-2 pl-4 font-medium">Ván</th><th className="hidden py-2 font-medium md:table-cell">Khai cuộc</th><th className="py-2 text-right font-medium">Chính xác (T / Đ)</th><th className="w-10" /></tr></thead>
              <tbody className="divide-y divide-white/[0.05]">
                {games.slice(0, 8).map((game) => {
                  const s = game.statistics;
                  const legacy = !!s && (s.whiteAccuracy == null || s.whiteAccuracy === 0) && (s.blackAccuracy == null || s.blackAccuracy === 0) && typeof s.accuracy === 'number';
                  const wa = legacy ? s.accuracy : s?.whiteAccuracy;
                  const ba = legacy ? s.accuracy : s?.blackAccuracy;
                  const pct = (v: unknown) => (typeof v === 'number' ? v.toFixed(0) : '—');
                  return (
                    <tr key={game.id} onClick={() => navigate(`/analysis/${game.id}`)} className="cursor-pointer hover:bg-white/[0.02]">
                      <td className="max-w-0 py-2.5 pl-4 pr-2"><div className="truncate text-white">{game.white || 'Trắng'} – {game.black || 'Đen'} <span className="text-xs text-[#7d7d7d]">{game.result}</span></div><div className="text-[11px] text-[#7d7d7d]">{game.date || 'Không rõ ngày'} · {Math.ceil((game.moves?.length ?? 0) / 2)} nước</div></td>
                      <td className="hidden max-w-[220px] truncate py-2.5 pr-2 text-xs text-[#9a9a9a] md:table-cell">{detectOpening(game.moves || [])}</td>
                      <td className="py-2.5 pr-2 text-right font-mono text-xs tabular-nums text-white">{pct(wa)} / {pct(ba)}</td>
                      <td className="py-2.5 pr-3 text-right"><button aria-label="Xóa ván" onClick={(e) => void handleDelete(e, game.id)} disabled={deletingId === game.id} className="rounded p-1.5 text-[#666] transition hover:text-[#e47d79] disabled:opacity-40"><Trash2 size={14} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section id="pgn-analysis" className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          <SectionHead title="Phân tích PGN" note={engineSource === 'offline' ? 'Stockfish chạy trên máy bạn, ván 40 nước mất khoảng nửa phút' : 'Máy chủ Cloud tính giúp'} />
          <div className={`${panel} p-4`}>
            <textarea value={pgnText} onChange={(e) => setPgnText(e.target.value)} rows={6} placeholder={'Dán PGN vào đây, ví dụ:\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 …'} className="w-full resize-y rounded-md border border-white/[0.08] bg-bg-sunken px-3 py-2.5 font-mono text-xs leading-5 text-white outline-none placeholder:text-[#555] focus:border-brand-primary/60" />
            <input ref={fileInputRef} type="file" accept=".pgn,text/plain" className="hidden" onChange={(e) => void onPickFile(e.target.files?.[0] || null)} />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-1.5 text-xs text-[#9a9a9a] hover:text-white"><Upload size={14} />{fileName || 'Hoặc chọn tệp .pgn'}</button>
              <Button variant="primary" loading={analyzing} onClick={() => void handleAnalyze()} icon={<FileText size={15} />}>{analyzing ? 'Đang phân tích…' : 'Phân tích'}</Button>
            </div>
          </div>
        </div>
        <div>
          <SectionHead title="Nhận diện từ ảnh" note="Chụp màn hình hoặc ảnh chụp bàn cờ" />
          <div className={`${panel} flex h-[calc(100%-2.75rem)] flex-col justify-between gap-4 p-4`}>
            <p className="text-sm leading-6 text-[#a3a3a3]">AI dựng lại vị trí từ ảnh, bạn kiểm tra lại rồi chọn <b className="font-semibold text-white">tự nghiên cứu</b> hoặc <b className="font-semibold text-white">chơi tiếp với máy</b>.</p>
            <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void recognizeImage(f); e.target.value = ''; }} />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => imageInputRef.current?.click()} loading={recognizing} icon={<Upload size={15} />}>{recognizing ? 'Đang nhận diện…' : 'Tải ảnh lên'}</Button>
              <Button variant="secondary" onClick={() => void pasteBoardImage()} disabled={recognizing} icon={<Clipboard size={15} />}>Dán ảnh</Button>
            </div>
          </div>
        </div>
      </section>

      <p className="flex items-center gap-1.5 pb-2 text-xs text-[#666]"><Clock3 size={12} />Mẹo: bấm F11 khi đang chơi để vào chế độ tập trung, chỉ còn bàn cờ.</p>
    </div>
  );
}
