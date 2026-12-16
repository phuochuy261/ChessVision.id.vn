import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { Chessboard, type Arrow } from 'react-chessboard';
import { ArrowLeft, CheckCircle2, Lightbulb, RotateCcw, SkipForward, XCircle } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { Button } from '../components/ui/Button';
import { loadSolved, markSolved, type PuzzleSummary } from '../lib/puzzles';
import { playMoveSound, playSound } from '../lib/sound';
import { useKingWarning } from '../lib/kingWarning';
import { usePageMeta } from '../lib/seo';

type Status = 'loading' | 'playing' | 'checking' | 'solved' | 'wrong' | 'error';

export default function PuzzleSolve() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [puzzle, setPuzzle] = useState<PuzzleSummary | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [fen, setFen] = useState('');
  const [movesMade, setMovesMade] = useState(0);
  const [sans, setSans] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('');
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [hint, setHint] = useState<Arrow | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const kingWarning = useKingWarning();
  const checkpoint = useRef<{ fen: string; movesMade: number; sans: string[] } | null>(null);
  const reported = useRef(false);
  const failedOnce = useRef(false);

  usePageMeta(puzzle ? `${puzzle.title} — Câu đố` : 'Câu đố chiếu hết', 'Giải câu đố chiếu hết với Stockfish phòng thủ.', `/puzzles/${id}`);

  useEffect(() => {
    setStatus('loading'); setHint(null); setLastMove(null); setSans([]); setMovesMade(0); setMessage(''); setSelected(null);
    reported.current = false; failedOnce.current = false;
    api.get(`/api/puzzles/${id}`).then((res) => {
      const p = res.data.data as PuzzleSummary;
      setPuzzle(p); setFen(p.fen); setStatus('playing');
    }).catch((err) => { setStatus('error'); setMessage(getErrorMessage(err)); });
  }, [id]);

  useEffect(() => {
    api.get('/api/puzzles').then((res) => {
      setIds((res.data.data.puzzles as PuzzleSummary[]).map((p) => p.id));
      setIsAdmin(Boolean(res.data.data.isAdmin));
    }).catch(() => {});
  }, []);

  const side = puzzle ? (puzzle.fen.split(' ')[1] as 'w' | 'b') : 'w';
  const myTurn = status === 'playing' && fen.split(' ')[1] === side;

  const report = (solved: boolean) => {
    if (reported.current) return;
    reported.current = true;
    void api.post(`/api/puzzles/${id}/result`, { solved }).catch(() => {});
  };

  const play = useCallback(async (from: string, to: string) => {
    if (!puzzle || !myTurn) return false;
    const chess = new Chess(fen);
    let move;
    try { move = chess.move({ from, to, promotion: 'q' }); } catch { if (kingWarning.check(fen, from, to)) setSelected(null); return false; }
    const uci = `${move.from}${move.to}${move.promotion || ''}`;
    checkpoint.current = { fen, movesMade, sans };
    playMoveSound(move.san);
    setFen(chess.fen()); setLastMove([move.from, move.to]); setSans([...sans, move.san]); setHint(null); setSelected(null);
    setStatus('checking'); setMessage('');
    try {
      const res = await api.post(`/api/puzzles/${id}/move`, { fen, move: uci, movesMade }, { timeout: 20_000 });
      const data = res.data.data as { result: 'solved' | 'wrong' | 'continue'; reason?: string; reply?: string; replySan?: string; fen?: string };
      if (data.result === 'solved') {
        setStatus('solved'); setMessage('Chiếu hết! Bạn đã giải xong câu đố.');
        if (!move.san.includes('#')) playSound('end');
        markSolved(id);
        report(!failedOnce.current);
      } else if (data.result === 'wrong') {
        failedOnce.current = true;
        report(false);
        playSound('illegal');
        setStatus('wrong'); setMessage(data.reason || 'Chưa đúng');
      } else {
        window.setTimeout(() => {
          playMoveSound(data.replySan || '', 'opponent');
          setFen(data.fen!); setLastMove([data.reply!.slice(0, 2), data.reply!.slice(2, 4)]);
          setSans((list) => [...list, data.replySan || '']);
          setMovesMade((n) => n + 1);
          setStatus('playing'); setMessage('Tốt! Tiếp tục…');
        }, 300);
      }
    } catch (err) {
      const back = checkpoint.current!;
      setFen(back.fen); setSans(back.sans); setLastMove(null);
      setStatus('playing'); setMessage(getErrorMessage(err));
    }
    return true;
  }, [puzzle, myTurn, fen, movesMade, sans, id]);

  const retry = () => {
    const back = checkpoint.current;
    if (!back) return;
    setFen(back.fen); setMovesMade(back.movesMade); setSans(back.sans); setLastMove(null); setStatus('playing'); setMessage('');
  };

  const restart = () => {
    if (!puzzle) return;
    setFen(puzzle.fen); setMovesMade(0); setSans([]); setLastMove(null); setHint(null); setStatus('playing'); setMessage('');
  };

  const showHint = async () => {
    if (!myTurn) return;
    failedOnce.current = true;
    try {
      const res = await api.post(`/api/puzzles/${id}/hint`, { fen, movesMade }, { timeout: 20_000 });
      const move: string = res.data.data.move;
      if (move) setHint({ startSquare: move.slice(0, 2), endSquare: move.slice(2, 4), color: 'rgba(240,180,60,0.9)' });
    } catch (err) { setMessage(getErrorMessage(err)); }
  };

  const next = () => {
    const solved = loadSolved();
    const index = ids.indexOf(id);
    const after = [...ids.slice(index + 1), ...ids.slice(0, Math.max(0, index))];
    const target = after.find((p) => !solved.has(p)) || after[0];
    if (target) navigate(`/puzzles/${target}`);
  };

  const moderate = async (action: 'approved' | 'rejected' | 'delete') => {
    try {
      if (action === 'delete') {
        if (!window.confirm('Xóa câu đố này?')) return;
        await api.delete(`/api/puzzles/${id}`); navigate('/puzzles'); return;
      }
      const res = await api.patch(`/api/puzzles/${id}`, { status: action });
      setPuzzle(res.data.data);
    } catch (err) { setMessage(getErrorMessage(err)); }
  };

  const onSquareClick = ({ square }: { square: string }) => {
    if (!myTurn) return;
    const chess = new Chess(fen);
    const piece = chess.get(square as never);
    if (selected && selected !== square && !(piece && piece.color === side)) { void play(selected, square); return; }
    setSelected(piece && piece.color === side ? square : null);
  };

  const styles: Record<string, React.CSSProperties> = {};
  if (lastMove) { styles[lastMove[0]] = { backgroundColor: 'rgba(255,214,79,0.38)' }; styles[lastMove[1]] = { backgroundColor: 'rgba(255,214,79,0.5)' }; }
  if (selected) {
    styles[selected] = { backgroundColor: 'rgba(127,166,80,0.55)' };
    for (const m of new Chess(fen).moves({ square: selected as never, verbose: true })) styles[m.to] = { ...styles[m.to], backgroundImage: 'radial-gradient(circle, rgba(0,0,0,.22) 22%, transparent 24%)' };
  }

  for (const [square, style] of Object.entries(kingWarning.styles)) styles[square] = { ...styles[square], ...style };

  if (status === 'error') return <div className="mx-auto max-w-md py-16 text-center text-sm text-[#ef8d89]">{message}<div className="mt-4"><Button onClick={() => navigate('/puzzles')}>Về danh sách</Button></div></div>;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="mx-auto w-full max-w-[min(680px,calc(100vh-8rem))]">
        {fen && (
          <Chessboard options={{
            id: 'puzzle-board',
            position: fen,
            boardOrientation: side === 'w' ? 'white' : 'black',
            animationDurationInMs: 200,
            allowDragging: myTurn,
            canDragPiece: ({ piece }: { piece: { pieceType: string } }) => piece.pieceType[0] === side,
            onPieceDrop: ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
              if (!targetSquare) return false;
              const legal = new Chess(fen).moves({ square: sourceSquare as never, verbose: true }).some((m) => m.to === targetSquare);
              if (legal) void play(sourceSquare, targetSquare);
              return legal;
            },
            onSquareClick,
            squareStyles: styles,
            arrows: hint ? [hint] : [],
            darkSquareStyle: { backgroundColor: '#769656' },
            lightSquareStyle: { backgroundColor: '#eeeed2' },
            boardStyle: { width: '100%', height: 'auto', aspectRatio: '1 / 1', borderRadius: 8, overflow: 'hidden' },
          }} />
        )}
      </div>

      <aside className="space-y-3">
        <button onClick={() => navigate('/puzzles')} className="flex items-center gap-1 text-xs font-semibold text-[#999] hover:text-white"><ArrowLeft size={14} /> Danh sách câu đố</button>
        <div className="rounded-2xl border border-white/10 bg-bg-card p-4">
          <h1 className="text-lg font-bold">{puzzle?.title || 'Đang tải…'}</h1>
          {puzzle && (
            <>
              <p className="mt-1 text-sm text-[#aaa]"><b className="text-white">{side === 'w' ? 'Trắng' : 'Đen'}</b> đi và chiếu hết trong <b className="text-white">{puzzle.mateIn}</b> nước. Stockfish sẽ phòng thủ tốt nhất.</p>
              {puzzle.description && <p className="mt-1 text-xs text-[#888]">{puzzle.description}</p>}
              <p className="mt-2 text-[11px] text-[#777]">{puzzle.rating ? `Độ khó ${puzzle.rating} · ` : ''}{puzzle.attempts ? `${puzzle.solves}/${puzzle.attempts} lượt giải được` : 'Chưa ai giải'} · nguồn: {puzzle.authorName}</p>
              {puzzle.status !== 'approved' && <p className="mt-1 text-xs text-[#c9a227]">{puzzle.status === 'pending' ? 'Đang chờ admin duyệt' : 'Đã bị từ chối'}</p>}
            </>
          )}
        </div>

        <div className={`rounded-xl border px-3 py-3 text-sm ${status === 'solved' ? 'border-brand-primary/40 bg-brand-primary/10 text-[#cfe6b4]' : status === 'wrong' ? 'border-[#D9534F]/40 bg-[#D9534F]/10 text-[#ef8d89]' : 'border-white/10 bg-bg-card text-[#ccc]'}`}>
          <div className="flex items-center gap-2 font-semibold">
            {status === 'solved' ? <CheckCircle2 size={18} /> : status === 'wrong' ? <XCircle size={18} /> : null}
            {status === 'loading' ? 'Đang tải…' : status === 'checking' ? 'Stockfish đang nghĩ…' : status === 'solved' ? 'Giải đúng!' : status === 'wrong' ? 'Chưa đúng' : 'Đến lượt bạn'}
          </div>
          {message && <p className="mt-1 text-xs">{message}</p>}
          {sans.length > 0 && <p className="mt-2 font-mono text-xs text-[#999]">{sans.join(' ')}</p>}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {status === 'wrong' && <Button variant="primary" icon={<RotateCcw size={15} />} onClick={retry}>Thử lại</Button>}
          {status !== 'wrong' && <Button icon={<Lightbulb size={15} />} disabled={!myTurn} onClick={() => void showHint()}>Gợi ý</Button>}
          <Button icon={<RotateCcw size={15} />} onClick={restart}>Làm lại từ đầu</Button>
          <Button variant={status === 'solved' ? 'primary' : 'secondary'} className="col-span-2" icon={<SkipForward size={15} />} onClick={next}>Câu tiếp theo</Button>
        </div>

        {isAdmin && puzzle && (
          <div className="flex flex-wrap gap-2 rounded-xl border border-[#D9534F]/25 bg-[#D9534F]/[0.05] p-3">
            <span className="w-full text-xs font-bold text-[#ef8d89]">Admin</span>
            {puzzle.status !== 'approved' && <Button variant="primary" onClick={() => void moderate('approved')}>Duyệt</Button>}
            {puzzle.status === 'pending' && <Button onClick={() => void moderate('rejected')}>Từ chối</Button>}
            <Button variant="danger" onClick={() => void moderate('delete')}>Xóa</Button>
          </div>
        )}
      </aside>
    </div>
  );
}
