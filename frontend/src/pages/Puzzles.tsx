import { BOARD_SQUARE_STYLES } from '../lib/boardThemes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { Camera, CheckCircle2, Crown, Eraser, Puzzle as PuzzleIcon, RotateCw, Trash2, Upload, X } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { gridToPlacement, loadSolved, MiniBoard, PieceIcon, placementToGrid, squareToIndex, type PuzzleSummary } from '../lib/puzzles';
import { usePageMeta } from '../lib/seo';

type Tab = 'approved' | 'pending' | 'rejected' | 'mine';
const PAGE = 24;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const PALETTE = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

export default function Puzzles() {
  usePageMeta('Câu đố chiếu hết', 'Giải câu đố chiếu hết sau 1, 2, 3, 4 nước — Stockfish đóng vai đối thủ phòng thủ tốt nhất.', '/puzzles');
  const navigate = useNavigate();
  const { isGuest } = useAuth();
  const [tab, setTab] = useState<Tab>('approved');
  const [mateFilter, setMateFilter] = useState(0);
  const [list, setList] = useState<PuzzleSummary[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [solved] = useState(loadSolved);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = tab === 'mine' ? { mine: '1' } : { status: tab };
      const res = await api.get('/api/puzzles', { params });
      setList(res.data.data.puzzles);
      setCounts(res.data.data.counts || {});
      setIsAdmin(Boolean(res.data.data.isAdmin));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => { void load(); setPage(0); }, [load]);

  const review = async (id: string, status: 'approved' | 'rejected') => {
    try { await api.patch(`/api/puzzles/${id}`, { status }); await load(); } catch (err) { setError(getErrorMessage(err)); }
  };
  const remove = async (id: string) => {
    if (!window.confirm('Xóa câu đố này?')) return;
    try { await api.delete(`/api/puzzles/${id}`); await load(); } catch (err) { setError(getErrorMessage(err)); }
  };

  const shown = list.filter((p) => !mateFilter || (mateFilter === 5 ? (p.mateIn ?? 0) >= 5 : p.mateIn === mateFilter));
  const pageItems = shown.slice(page * PAGE, page * PAGE + PAGE);
  const nextUnsolved = shown.find((p) => p.status === 'approved' && !solved.has(p.id));
  const tabs: [Tab, string][] = [['approved', 'Câu đố'], ...(isAdmin ? [['pending', `Chờ duyệt (${counts.pending || 0})`], ['rejected', 'Đã từ chối']] as [Tab, string][] : []), ...(!isGuest ? [['mine', 'Của tôi']] as [Tab, string][] : [])];

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <PuzzleIcon className="text-brand-primary" />
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">Câu đố chiếu hết</h1>
          <p className="text-sm text-[#999]">Bạn đi, Stockfish phòng thủ — tìm đường chiếu hết trong số nước cho phép. Đã giải {solved.size} câu.</p>
        </div>
        <Button icon={<Crown size={16} />} onClick={() => navigate('/mates')}>Chiếu hết cơ bản</Button>
        {nextUnsolved && <Button variant="primary" onClick={() => navigate(`/puzzles/${nextUnsolved.id}`)}>Giải câu tiếp theo</Button>}
        {!isGuest && <Button icon={<Upload size={16} />} onClick={() => setUploading(true)}>Đăng câu đố</Button>}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {tabs.map(([value, label]) => (
          <button key={value} onClick={() => setTab(value)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === value ? 'bg-brand-primary/20 text-[#cfe6b4]' : 'text-[#aaa] hover:bg-white/[0.05]'}`}>{label}</button>
        ))}
        <span className="mx-1 h-5 w-px bg-white/10" />
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <button key={n} onClick={() => { setMateFilter(n); setPage(0); }} className={`rounded-full border px-3 py-1 text-xs ${mateFilter === n ? 'border-brand-primary text-[#cfe6b4]' : 'border-white/10 text-[#999]'}`}>{n === 0 ? 'Tất cả' : n === 5 ? 'Hết ≥5' : `Hết ${n}`}</button>
        ))}
      </div>

      {error && <div role="alert" className="rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-sm text-[#ef8d89]">{error}</div>}

      {loading ? <p className="py-10 text-center text-sm text-[#888]">Đang tải…</p> : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#888]">{tab === 'pending' ? 'Không có câu đố nào chờ duyệt.' : 'Chưa có câu đố.'}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {pageItems.map((p, i) => (
            <div key={p.id} className="group rounded-xl border border-white/10 bg-bg-card p-2 transition hover:border-brand-primary/50">
              <button className="block w-full text-left" onClick={() => navigate(`/puzzles/${p.id}`)}>
                <div className="relative">
                  <MiniBoard fen={p.fen} flipped={p.fen.split(' ')[1] === 'b'} />
                  {solved.has(p.id) && <CheckCircle2 size={22} className="absolute right-1 top-1 rounded-full bg-bg-card text-brand-primary" />}
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 text-sm font-semibold"><span className="shrink-0 text-xs font-bold text-brand-primary">#{page * PAGE + i + 1}</span><span className="truncate">{p.title}</span></div>
                <div className="flex justify-between text-[11px] text-[#888]">
                  <span>{p.fen.split(' ')[1] === 'w' ? 'Trắng đi' : 'Đen đi'}{p.rating ? ` · ${p.rating}` : ''}</span>
                  <span>{p.attempts ? `${Math.round((p.solves / p.attempts) * 100)}% giải được` : 'Mới'}</span>
                </div>
                {p.status !== 'approved' && <div className="text-[11px] text-[#c9a227]">{p.status === 'pending' ? 'Chờ duyệt' : 'Đã từ chối'} · {p.authorName}</div>}
              </button>
              {isAdmin && (
                <div className="mt-1.5 flex gap-1">
                  {p.status !== 'approved' && <button onClick={() => void review(p.id, 'approved')} className="flex-1 rounded bg-brand-primary/20 py-1 text-xs text-[#cfe6b4] hover:bg-brand-primary/30">Duyệt</button>}
                  {p.status === 'pending' && <button onClick={() => void review(p.id, 'rejected')} className="flex-1 rounded bg-white/5 py-1 text-xs text-[#ccc] hover:bg-white/10">Từ chối</button>}
                  <button aria-label="Xóa" onClick={() => void remove(p.id)} className="rounded bg-[#D9534F]/15 px-2 py-1 text-[#ef8d89] hover:bg-[#D9534F]/25"><Trash2 size={13} /></button>
                </div>
              )}
              {!isAdmin && tab === 'mine' && p.status !== 'approved' && (
                <button onClick={() => void remove(p.id)} className="mt-1.5 w-full rounded bg-white/5 py-1 text-xs text-[#ccc] hover:bg-white/10">Xóa</button>
              )}
            </div>
          ))}
        </div>
      )}

      {shown.length > PAGE && (
        <div className="flex items-center justify-center gap-2 text-sm">
          <Button variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>← Trước</Button>
          <span className="text-[#888]">Trang {page + 1}/{Math.ceil(shown.length / PAGE)}</span>
          <Button variant="ghost" disabled={(page + 1) * PAGE >= shown.length} onClick={() => setPage(page + 1)}>Sau →</Button>
        </div>
      )}

      {uploading && <UploadDialog isAdmin={isAdmin} onClose={() => setUploading(false)} onDone={() => { setUploading(false); setTab(isAdmin ? 'approved' : 'mine'); void load(); }} />}
    </div>
  );
}

/* --------------------------- upload --------------------------- */

function UploadDialog({ isAdmin, onClose, onDone }: { isAdmin: boolean; onClose: () => void; onDone: () => void }) {
  const [grid, setGrid] = useState(() => placementToGrid(START));
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [flipped, setFlipped] = useState(false);
  const [brush, setBrush] = useState<string | null>(null);
  const [fenText, setFenText] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState<'' | 'image' | 'submit'>('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const placement = gridToPlacement(grid);
  const fen = `${placement} ${turn} - - 0 1`;
  let fenProblem = '';
  try { const c = new Chess(fen); if (c.isGameOver()) fenProblem = 'Thế cờ đã kết thúc'; } catch (err) { fenProblem = (err as Error).message.replace(/^Invalid FEN: /, ''); }

  const applyFen = (text: string) => {
    const parts = text.trim().split(/\s+/);
    if (!parts[0] || parts[0].split('/').length !== 8) return setError('FEN phải có 8 hàng ngăn bởi "/"');
    setGrid(placementToGrid(parts[0]));
    if (parts[1] === 'w' || parts[1] === 'b') setTurn(parts[1]);
    setError('');
  };

  const setCell = (square: string, value: string) => {
    const { row, col } = squareToIndex(square);
    setGrid((g) => g.map((r, i) => (i === row ? r.map((c, j) => (j === col ? value : c)) : r)));
  };

  const onDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    const { row, col } = squareToIndex(sourceSquare);
    const piece = grid[row][col];
    setGrid((g) => {
      const next = g.map((r) => [...r]);
      next[row][col] = '';
      if (targetSquare) { const t = squareToIndex(targetSquare); next[t.row][t.col] = piece; }
      return next;
    });
    return true;
  };

  const recognize = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      setBusy('image'); setError('');
      try {
        const res = await api.post('/api/games/predict-fen', { imageBase64: reader.result, orientation: 'auto' });
        const predicted: string | undefined = res.data?.data?.fen;
        if (!predicted) throw new Error('AI không nhận diện được bàn cờ');
        setGrid(placementToGrid(predicted.split(' ')[0]));
        setFlipped(res.data?.data?.debug?.orientation === 'black');
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setBusy('');
      }
    };
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    setBusy('submit'); setError('');
    try {
      const res = await api.post('/api/puzzles', { fen, title }, { timeout: 30_000 });
      const p = res.data.data as PuzzleSummary;
      setDone(`Stockfish xác nhận: chiếu hết sau ${p.mateIn} nước. ${isAdmin ? 'Câu đố đã được đăng.' : 'Câu đố đang chờ admin duyệt.'}`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4" onClick={onClose}>
      <div className="my-6 w-full max-w-3xl rounded-2xl border border-white/10 bg-bg-card p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Đăng câu đố chiếu hết</h2>
          <button aria-label="Đóng" onClick={onClose}><X size={18} /></button>
        </div>
        {done ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto text-brand-primary" size={40} />
            <p className="text-sm">{done}</p>
            <div className="flex justify-center gap-2">
              <Button onClick={() => { setDone(''); setTitle(''); }}>Đăng câu khác</Button>
              <Button variant="primary" onClick={onDone}>Xong</Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
            <div>
              <Chessboard options={{
                id: 'puzzle-editor',
                position: fen,
                boardOrientation: flipped ? 'black' : 'white',
                allowDragging: true,
                allowDragOffBoard: true,
                animationDurationInMs: 0,
                onPieceDrop: onDrop,
                onSquareClick: ({ square }: { square: string }) => brush !== null && setCell(square, brush),
                ...BOARD_SQUARE_STYLES,
                boardStyle: { width: '100%', height: 'auto', aspectRatio: '1 / 1' },
              }} />
              <div className="mt-2 grid grid-cols-7 gap-1">
                {PALETTE.map((code) => (
                  <button key={code} title="Chọn quân rồi bấm vào ô để đặt" onClick={() => setBrush(brush === code ? null : code)} className={`aspect-square rounded-md p-1 ${brush === code ? 'bg-brand-primary/40 ring-2 ring-brand-primary' : 'bg-bg-panel-light hover:bg-bg-raised'}`}><PieceIcon code={code} className="block h-full w-full" /></button>
                ))}
                <button title="Xóa quân: chọn rồi bấm vào ô" onClick={() => setBrush(brush === '' ? null : '')} className={`flex aspect-square items-center justify-center rounded-md ${brush === '' ? 'bg-[#D9534F]/30 ring-2 ring-[#D9534F]' : 'bg-bg-panel-light hover:bg-bg-raised'}`}><Eraser size={18} /></button>
              </div>
              <p className="mt-1 text-[11px] text-[#888]">Kéo quân để di chuyển, kéo ra ngoài bàn để xóa, hoặc chọn quân ở trên rồi bấm vào ô.</p>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <div className="mb-1 text-xs font-semibold text-[#aaa]">1. Lấy thế cờ</div>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) recognize(f); e.target.value = ''; }} />
                <Button className="w-full" icon={<Camera size={16} />} loading={busy === 'image'} onClick={() => fileRef.current?.click()}>Nhận diện từ ảnh</Button>
                <div className="mt-2 flex gap-1">
                  <input value={fenText} onChange={(e) => setFenText(e.target.value)} placeholder="…hoặc dán FEN" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-bg-dark px-2 py-2 text-xs" />
                  <Button onClick={() => applyFen(fenText)}>Dùng</Button>
                </div>
                <div className="mt-2 flex gap-1">
                  <Button variant="ghost" className="flex-1" onClick={() => setGrid(placementToGrid('8/8/8/8/8/8/8/8'))}>Bàn trống</Button>
                  <Button variant="ghost" className="flex-1" icon={<RotateCw size={14} />} onClick={() => setFlipped((f) => !f)}>Xoay</Button>
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold text-[#aaa]">2. Bên nào đi và chiếu hết?</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['w', 'b'] as const).map((t) => (
                    <button key={t} onClick={() => setTurn(t)} className={`rounded-lg border py-2 font-semibold ${turn === t ? 'border-brand-primary bg-brand-primary/15 text-[#cfe6b4]' : 'border-white/10 bg-bg-panel-light text-[#ccc]'}`}>{t === 'w' ? 'Trắng đi' : 'Đen đi'}</button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold text-[#aaa]">3. Tên (không bắt buộc)</div>
                <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Tự đặt: Chiếu hết sau N nước" className="w-full rounded-lg border border-white/10 bg-bg-dark px-2 py-2" />
              </div>
              <div className="break-all rounded-lg bg-bg-dark p-2 font-mono text-[10px] text-[#888]">{fen}</div>
              {fenProblem && <p className="text-xs text-[#c9a227]">Thế cờ chưa hợp lệ: {fenProblem}</p>}
              {error && <p role="alert" className="text-xs text-[#ef8d89]">{error}</p>}
              <Button variant="primary" className="w-full" disabled={Boolean(fenProblem)} loading={busy === 'submit'} onClick={() => void submit()}>{busy === 'submit' ? 'Stockfish đang kiểm tra…' : 'Kiểm tra & đăng'}</Button>
              <p className="text-[11px] text-[#777]">Stockfish sẽ kiểm tra thế cờ có chiếu hết bắt buộc (tối đa 8 nước). {isAdmin ? 'Bạn là admin: câu đố được đăng ngay.' : 'Câu đố sẽ hiện sau khi admin duyệt.'}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
