import { BOARD_SQUARE_STYLES } from '../lib/boardThemes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess, type Square } from 'chess.js';
import { Chessboard, type Arrow } from 'react-chessboard';
import { ArrowLeft, CheckCircle2, Crown, Lightbulb, RotateCcw, Shuffle, XCircle } from 'lucide-react';
import { MATE_LESSONS, type MateLesson } from '../lib/mateLessons';
import { analyzeInBrowser, preloadBrowserEngine, stopBrowserEngine } from '../lib/browserEngine';
import { playMoveSound, playSound } from '../lib/sound';
import { usePageMeta } from '../lib/seo';
import ResizableBoard from '../components/chess/ResizableBoard';

const DONE_KEY = 'mateLessonsDone';
const loadDone = (): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); } catch { return new Set(); }
};

type Status = 'playing' | 'thinking' | 'won' | 'lost';

export default function Mates() {
  usePageMeta('Bài học chiếu hết cơ bản', 'Học chiếu hết bằng Vua + Hậu, Vua + Xe, hai Xe, hai Tượng, Mã + Tượng — có hướng dẫn từng bước, Stockfish phòng thủ.', '/mates');
  const navigate = useNavigate();
  const [lesson, setLesson] = useState<MateLesson>(MATE_LESSONS[0]);
  const [positionIndex, setPositionIndex] = useState(0);
  const [fen, setFen] = useState(MATE_LESSONS[0].positions[0]);
  const [moves, setMoves] = useState(0);
  const [status, setStatus] = useState<Status>('playing');
  const [message, setMessage] = useState('');
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [hint, setHint] = useState<Arrow | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState(loadDone);
  const [step, setStep] = useState(0);
  const playing = useRef(0);

  const start = useCallback((next: MateLesson, index: number) => {
    playing.current += 1;
    stopBrowserEngine();
    setLesson(next); setPositionIndex(index); setFen(next.positions[index]);
    setMoves(0); setStatus('playing'); setMessage(''); setLastMove(null); setHint(null); setSelected(null); setStep(0);
  }, []);

  useEffect(() => { preloadBrowserEngine(); return () => stopBrowserEngine(); }, []);

  const finish = (won: boolean, text: string) => {
    setStatus(won ? 'won' : 'lost');
    setMessage(text);
    playSound('end');
    if (won) {
      setDone((prev) => {
        const next = new Set(prev); next.add(lesson.id);
        localStorage.setItem(DONE_KEY, JSON.stringify([...next]));
        return next;
      });
    }
  };

  const play = (from: string, to: string) => {
    if (status !== 'playing') return false;
    const chess = new Chess(fen);
    let move;
    try { move = chess.move({ from, to, promotion: 'q' }); } catch { playSound('illegal'); return false; }
    playMoveSound(move.san, 'self');
    const used = moves + 1;
    setFen(chess.fen()); setMoves(used); setLastMove([move.from, move.to]); setHint(null); setSelected(null);
    if (chess.isCheckmate()) { finish(true, `Chiếu hết sau ${used} nước! Bạn đã nắm được kỹ thuật này.`); return true; }
    if (chess.isStalemate()) { finish(false, 'Hết nước đi — ván hòa. Vua đối phương không bị chiếu nhưng cũng không còn ô nào để đi.'); return true; }
    if (chess.isDraw()) { finish(false, 'Ván cờ hòa.'); return true; }
    if (used >= lesson.moveLimit) { finish(false, `Đã dùng hết ${lesson.moveLimit} nước. Thử lại và bám theo các bước hướng dẫn nhé.`); return true; }

    // Stockfish defends with Black.
    const id = ++playing.current;
    setStatus('thinking');
    analyzeInBrowser(chess.fen(), { depth: 14, movetime: 500 })
      .then((result) => {
        if (id !== playing.current || !result.bestMoveUci) return;
        const reply = chess.move({ from: result.bestMoveUci.slice(0, 2), to: result.bestMoveUci.slice(2, 4), promotion: result.bestMoveUci[4] || 'q' });
        playMoveSound(reply.san, 'opponent');
        setFen(chess.fen()); setLastMove([reply.from, reply.to]);
        if (chess.isInsufficientMaterial()) { finish(false, `Đen đã ăn ${reply.captured ? 'mất quân của bạn' : 'quân'} — không còn đủ lực để chiếu hết.`); return; }
        if (chess.isDraw()) { finish(false, 'Ván cờ hòa.'); return; }
        setStatus('playing');
      })
      .catch(() => { if (id === playing.current) { setStatus('playing'); setMessage('Stockfish chưa trả lời, thử đi lại nước khác.'); } });
    return true;
  };

  const showHint = async () => {
    if (status !== 'playing') return;
    try {
      const result = await analyzeInBrowser(fen, { depth: 18, movetime: 1500 });
      if (result.bestMoveUci) setHint({ startSquare: result.bestMoveUci.slice(0, 2), endSquare: result.bestMoveUci.slice(2, 4), color: 'rgba(240,180,60,0.9)' });
    } catch { /* a newer request took over */ }
  };

  const onSquareClick = ({ square }: { square: string }) => {
    if (status !== 'playing') return;
    const piece = new Chess(fen).get(square as Square);
    if (selected && selected !== square && !(piece && piece.color === 'w')) { play(selected, square); return; }
    setSelected(piece && piece.color === 'w' && selected !== square ? square : null);
  };

  const styles: Record<string, React.CSSProperties> = {};
  if (lastMove) { styles[lastMove[0]] = { backgroundColor: 'rgba(255,214,79,0.38)' }; styles[lastMove[1]] = { backgroundColor: 'rgba(255,214,79,0.5)' }; }
  if (selected) {
    styles[selected] = { backgroundColor: 'rgba(127,166,80,0.55)' };
    for (const m of new Chess(fen).moves({ square: selected as Square, verbose: true })) styles[m.to] = { ...styles[m.to], backgroundImage: 'radial-gradient(circle, rgba(0,0,0,.22) 22%, transparent 24%)' };
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_340px]">
      <aside className="order-3 space-y-1.5 rounded-2xl border border-white/10 bg-bg-card p-3 lg:order-1">
        <button onClick={() => navigate('/puzzles')} className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#999] hover:text-white"><ArrowLeft size={14} /> Câu đố chiếu hết</button>
        <div className="flex items-center gap-2 px-1"><Crown size={18} className="text-brand-primary" /><h1 className="font-bold">Chiếu hết cơ bản</h1></div>
        <p className="px-1 pb-1 text-xs text-[#888]">Đã thành thạo {done.size}/{MATE_LESSONS.length} bài</p>
        {MATE_LESSONS.map((item) => (
          <button key={item.id} onClick={() => start(item, 0)}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm ${item.id === lesson.id ? 'bg-brand-primary/15 text-[#cfe6b4]' : 'text-[#ccc] hover:bg-white/[0.05]'}`}>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{item.name}</span>
              <span className="text-[11px] text-[#888]">{item.pieces} · {item.difficulty}</span>
            </span>
            {done.has(item.id) && <CheckCircle2 size={16} className="shrink-0 text-brand-primary" />}
          </button>
        ))}
      </aside>

      <section className="order-1 lg:order-2">
        <div className="mx-auto w-full">
          <ResizableBoard storageId="mates" fitParent defaultMax={680} reserveBelow={64} className="mx-auto">
            <Chessboard options={{
              id: 'mate-lesson-board',
              position: fen,
              boardOrientation: 'white',
              animationDurationInMs: 200,
              allowDragging: status === 'playing',
              canDragPiece: ({ piece }: { piece: { pieceType: string } }) => piece.pieceType[0] === 'w',
              onPieceDrop: ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => (targetSquare ? play(sourceSquare, targetSquare) : false),
              onSquareClick,
              squareStyles: styles,
              arrows: hint ? [hint] : [],
              ...BOARD_SQUARE_STYLES,
              boardStyle: { width: '100%', height: 'auto', aspectRatio: '1 / 1', overflow: 'hidden' },
            }} />
          </ResizableBoard>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            <button onClick={() => start(lesson, positionIndex)} className="flex items-center gap-1.5 rounded-lg bg-bg-panel-light px-3 py-2 text-sm hover:bg-bg-raised"><RotateCcw size={15} /> Làm lại</button>
            <button onClick={() => start(lesson, (positionIndex + 1) % lesson.positions.length)} className="flex items-center gap-1.5 rounded-lg bg-bg-panel-light px-3 py-2 text-sm hover:bg-bg-raised"><Shuffle size={15} /> Thế khác ({positionIndex + 1}/{lesson.positions.length})</button>
            <button disabled={status !== 'playing'} onClick={() => void showHint()} className="flex items-center gap-1.5 rounded-lg bg-bg-panel-light px-3 py-2 text-sm hover:bg-bg-raised disabled:opacity-40"><Lightbulb size={15} /> Gợi ý</button>
          </div>
        </div>
      </section>

      <aside className="order-2 space-y-3 lg:order-3">
        <div className="rounded-2xl border border-white/10 bg-bg-card p-4">
          <div className="text-[11px] text-[#888]">{lesson.pieces} · {lesson.difficulty}</div>
          <h2 className="text-lg font-bold">{lesson.name}</h2>
          <p className="mt-1 text-sm text-[#aaa]">{lesson.intro}</p>
          <p className="mt-2 text-xs text-[#888]">Bạn cầm Trắng, Stockfish giữ Đen và chạy trốn tốt nhất. Chiếu hết trong {lesson.moveLimit} nước.</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-bg-card p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#888]">Hướng dẫn từng bước</div>
          <ol className="space-y-1.5">
            {lesson.steps.map((text, i) => (
              <li key={i}>
                <button onClick={() => setStep(i)} className={`flex w-full gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${i === step ? 'bg-brand-primary/10 text-[#ddd]' : 'text-[#aaa] hover:bg-white/[0.04]'}`}>
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${i === step ? 'bg-brand-primary text-[#111]' : 'bg-white/10 text-[#ccc]'}`}>{i + 1}</span>
                  <span>{text}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className={`rounded-xl border px-3 py-3 text-sm ${status === 'won' ? 'border-brand-primary/40 bg-brand-primary/10 text-[#cfe6b4]' : status === 'lost' ? 'border-[#D9534F]/40 bg-[#D9534F]/10 text-[#ef8d89]' : 'border-white/10 bg-bg-card text-[#ccc]'}`}>
          <div className="flex items-center gap-2 font-semibold">
            {status === 'won' ? <CheckCircle2 size={18} /> : status === 'lost' ? <XCircle size={18} /> : null}
            {status === 'thinking' ? 'Đen đang chạy trốn…' : status === 'won' ? 'Hoàn thành!' : status === 'lost' ? 'Chưa thành công' : 'Đến lượt bạn'}
            <span className="ml-auto text-xs font-normal text-[#888]">Nước {moves}/{lesson.moveLimit}</span>
          </div>
          {message && <p className="mt-1 text-xs">{message}</p>}
          {status === 'won' && (
            <button onClick={() => {
              const index = MATE_LESSONS.findIndex((item) => item.id === lesson.id);
              const nextIndex = positionIndex + 1 < lesson.positions.length ? null : (index + 1) % MATE_LESSONS.length;
              if (nextIndex === null) start(lesson, positionIndex + 1); else start(MATE_LESSONS[nextIndex], 0);
            }} className="mt-2 w-full rounded-lg bg-brand-primary py-2 text-sm font-semibold text-[#111] hover:bg-brand-primary-hover">
              {positionIndex + 1 < lesson.positions.length ? 'Thế tiếp theo →' : 'Bài tiếp theo →'}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
