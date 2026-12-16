import { BOARD_SQUARE_STYLES } from '../lib/boardThemes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import { Chessboard, type Arrow } from 'react-chessboard';
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Lightbulb, RotateCcw, Search } from 'lucide-react';
import { OPENING_GROUPS, OPENINGS, TOTAL_LINES, type Opening } from '../lib/openings';
import { playMoveSound, playSound } from '../lib/sound';
import { usePageMeta } from '../lib/seo';
import { explainFreeMove, explainMove } from '../lib/moveExplain';
import { analyzeInBrowser, stopBrowserEngine, type BrowserAnalysis } from '../lib/browserEngine';
import ResizableBoard from '../components/chess/ResizableBoard';

/** Moves the player tries off the book line: their own variation from a book position. */
interface FreeLine { fromPly: number; fens: string[]; moves: Move[] }

const PROGRESS_KEY = 'openingProgress';
const loadProgress = (): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(PROGRESS_KEY) || '[]')); } catch { return new Set(); }
};

type Mode = 'learn' | 'practice';
interface Ply { san: string; from: string; to: string; promotion?: string; fenAfter: string }

function expand(moves: string): { start: string; plies: Ply[] } {
  const chess = new Chess();
  const start = chess.fen();
  const plies = moves.split(' ').map((san) => {
    const move = chess.move(san);
    return { san: move.san, from: move.from, to: move.to, promotion: move.promotion, fenAfter: chess.fen() };
  });
  return { start, plies };
}

export default function Openings() {
  usePageMeta('Học khai cuộc', `Học và luyện ${TOTAL_LINES} biến khai cuộc: Tây Ban Nha, Sicilia Rồng, Con Nhím, Najdorf, Pháp, Caro-Kann, Gambit Hậu, KID...`, '/openings');
  const [query, setQuery] = useState('');
  const [opening, setOpening] = useState<Opening>(OPENINGS[0]);
  const [lineIndex, setLineIndex] = useState(0);
  const [side, setSide] = useState<'w' | 'b'>(OPENINGS[0].side);
  const [mode, setMode] = useState<Mode>('learn');
  const [ply, setPly] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [wrongTries, setWrongTries] = useState(0);
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad' | 'info'; text: string } | null>(null);
  const [progress, setProgress] = useState<Set<string>>(loadProgress);
  const [selected, setSelected] = useState<string | null>(null);
  const replyTimer = useRef<number | null>(null);
  const [free, setFree] = useState<FreeLine | null>(null);
  const [freeEval, setFreeEval] = useState<{ fen: string; result: BrowserAnalysis } | null>(null);
  /** Past the book (line finished, or own variation): show Stockfish's best move as an arrow. */
  const [engineHint, setEngineHint] = useState(() => localStorage.getItem('openingsEngineHint') !== 'off');
  useEffect(() => { localStorage.setItem('openingsEngineHint', engineHint ? 'on' : 'off'); }, [engineHint]);

  const line = opening.lines[lineIndex];
  const { start, plies } = useMemo(() => expand(line.moves), [line.moves]);
  const bookFen = ply === 0 ? start : plies[ply - 1].fenAfter;
  const fen = free ? free.fens[free.fens.length - 1] : bookFen;
  const finished = ply >= plies.length;
  const myTurn = !finished && (ply % 2 === 0 ? 'w' : 'b') === side;
  /** Off the book: the line is over or the player went their own way. Both sides can be moved. */
  const beyondBook = finished || Boolean(free);
  const lineKey = `${opening.id}:${lineIndex}`;

  const reset = useCallback(() => {
    if (replyTimer.current) window.clearTimeout(replyTimer.current);
    setPly(0); setMistakes(0); setWrongTries(0); setMessage(null); setSelected(null); setFree(null);
  }, []);

  // Off the book: Stockfish on this device says what it thinks of the position (and suggests a move).
  useEffect(() => {
    const exploring = (free && free.moves.length > 0) || (finished && !free);
    if (!exploring) { setFreeEval(null); return; }
    const position = fen;
    if (new Chess(position).isGameOver()) { setFreeEval(null); return; }
    let cancelled = false;
    analyzeInBrowser(position, { depth: 16, movetime: 1200 })
      .then((result) => { if (!cancelled) setFreeEval({ fen: position, result }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [free, finished, fen]);
  useEffect(() => () => stopBrowserEngine(), []);

  useEffect(() => { reset(); }, [opening.id, lineIndex, side, mode, reset]);

  // Practice: the trainer plays the other side's book move.
  useEffect(() => {
    if (mode !== 'practice' || finished || myTurn) return;
    replyTimer.current = window.setTimeout(() => {
      playMoveSound(plies[ply].san, 'opponent');
      setPly((p) => p + 1);
    }, 450);
    return () => { if (replyTimer.current) window.clearTimeout(replyTimer.current); };
  }, [mode, finished, myTurn, ply, plies]);

  // Practice finished: remember the line as learned.
  useEffect(() => {
    if (mode !== 'practice' || !finished) return;
    setMessage({ tone: 'ok', text: mistakes === 0 ? 'Hoàn hảo! Bạn đã thuộc biến này.' : `Hoàn thành với ${mistakes} lỗi — thử lại để đạt điểm tuyệt đối.` });
    if (mistakes === 0) {
      setProgress((prev) => {
        const next = new Set(prev); next.add(lineKey);
        localStorage.setItem(PROGRESS_KEY, JSON.stringify([...next]));
        return next;
      });
    }
  }, [mode, finished, mistakes, lineKey]);

  const go = useCallback((target: number) => {
    const next = Math.max(0, Math.min(plies.length, target));
    if (next === ply + 1) playMoveSound(plies[ply].san, (ply % 2 === 0 ? 'w' : 'b') === side ? 'self' : 'opponent');
    setFree(null);
    setPly(next);
  }, [ply, plies, side]);

  useEffect(() => {
    if (mode !== 'learn') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') go(ply + 1);
      else if (e.key === 'ArrowLeft') go(free ? ply : ply - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(plies.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, go, ply, plies.length, free]);

  /** Learn mode: the book move steps the line forward, anything else starts a free variation. */
  const learnMove = (sourceSquare: string, targetSquare: string) => {
    const chess = new Chess(fen);
    let move: Move;
    try { move = chess.move({ from: sourceSquare, to: targetSquare, promotion: 'q' }); } catch { playSound('illegal'); return false; }
    const expected = plies[ply];
    if (!free && expected && expected.from === sourceSquare && expected.to === targetSquare) {
      playMoveSound(expected.san, 'self');
      setPly(ply + 1);
      return true;
    }
    playMoveSound(move.san, 'self');
    setFree((current) => {
      const base = current ?? { fromPly: ply, fens: [bookFen], moves: [] };
      return { ...base, fens: [...base.fens, chess.fen()], moves: [...base.moves, move] };
    });
    return true;
  };

  const onDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    setSelected(null);
    if ((mode === 'learn' || beyondBook) && targetSquare) return learnMove(sourceSquare, targetSquare);
    if (mode !== 'practice' || !myTurn || !targetSquare) return false;
    const expected = plies[ply];
    const chess = new Chess(fen);
    let san = '';
    try { san = chess.move({ from: sourceSquare, to: targetSquare, promotion: 'q' }).san; } catch { return false; }
    if (sourceSquare === expected.from && targetSquare === expected.to) {
      playMoveSound(expected.san, 'self');
      setPly(ply + 1);
      setWrongTries(0);
      setMessage({ tone: 'ok', text: `Đúng: ${expected.san} — ${explainMove(plies.map((p) => p.san), ply).text}` });
      return true;
    }
    playSound('illegal');
    setMistakes((m) => m + 1);
    setWrongTries((t) => t + 1);
    setMessage({ tone: 'bad', text: `${san} không phải nước trong biến này. Thử lại!` });
    return false;
  };

  // Tap a piece, then tap its destination (phones, or instead of dragging).
  const onSquareClick = ({ square }: { square: string }) => {
    if (mode === 'practice' && !myTurn && !beyondBook) return;
    const position = new Chess(fen);
    const mover = mode === 'learn' || beyondBook ? position.turn() : side;
    const piece = position.get(square as never);
    if (selected && selected !== square && !(piece && piece.color === mover)) { onDrop({ sourceSquare: selected, targetSquare: square }); return; }
    setSelected(piece && piece.color === mover && selected !== square ? square : null);
  };

  // What the panel explains: the last move played (book or free), or the line's idea at the start.
  const bookSans = plies.map((p) => p.san);
  const lastFree = free && free.moves.length ? free.moves[free.moves.length - 1] : null;
  const explanation = lastFree
    ? explainFreeMove(free!.fens[free!.fens.length - 2], lastFree, free!.moves.length > 1 ? free!.moves[free!.moves.length - 2] : null)
    : ply > 0 && (mode === 'learn' || ply <= plies.length) ? explainMove(bookSans, ply - 1).text : null;
  const freeVerdict = (() => {
    if (!free || !lastFree || !freeEval || freeEval.fen !== fen) return null;
    const { score, bestMove } = freeEval.result;
    // The score is for the side to move now, i.e. the opponent of whoever just moved.
    const forMover = score.type === 'mate' ? (score.value > 0 ? -1000 : 1000) : -score.value;
    const text = score.type === 'mate'
      ? (forMover > 0 ? 'Bạn đang có đường chiếu hết!' : 'Cẩn thận: đối phương có đường chiếu hết.')
      : forMover > 150 ? 'Nước tốt — bạn đang ưu thế.'
        : forMover > -60 ? 'Nước chơi được, thế cờ vẫn cân bằng.'
          : forMover > -200 ? 'Nước hơi kém, bạn bị thiệt một chút.'
            : 'Nước sai lầm — bạn đang bất lợi rõ.';
    return engineHint ? `${text} Stockfish gợi ý đáp lại: ${bestMove || '—'}.` : text;
  })();

  const arrows: Arrow[] = [];
  if (!finished && !free && (mode === 'learn' || (mode === 'practice' && myTurn && wrongTries >= 2))) {
    arrows.push({ startSquare: plies[ply].from, endSquare: plies[ply].to, color: mode === 'learn' ? 'rgba(127,166,80,0.85)' : 'rgba(240,180,60,0.85)' });
  }
  const engineBest = beyondBook && engineHint && freeEval?.fen === fen ? freeEval.result.bestMoveUci : '';
  if (engineBest) arrows.push({ startSquare: engineBest.slice(0, 2), endSquare: engineBest.slice(2, 4), color: 'rgba(80,150,235,0.85)' });
  const lastMove = lastFree ?? (ply > 0 ? plies[ply - 1] : null);
  const squareStyles: Record<string, React.CSSProperties> = lastMove
    ? { [lastMove.from]: { backgroundColor: 'rgba(255,214,79,0.38)' }, [lastMove.to]: { backgroundColor: 'rgba(255,214,79,0.5)' } }
    : {};
  if (selected) {
    squareStyles[selected] = { backgroundColor: 'rgba(127,166,80,0.55)' };
    for (const m of new Chess(fen).moves({ square: selected as never, verbose: true })) squareStyles[m.to] = { ...squareStyles[m.to], backgroundImage: 'radial-gradient(circle, rgba(0,0,0,.22) 22%, transparent 24%)' };
  }

  const filtered = OPENINGS.filter((o) => {
    const q = query.trim().toLowerCase();
    return !q || o.name.toLowerCase().includes(q) || o.eco.toLowerCase().includes(q) || o.lines.some((l) => l.name.toLowerCase().includes(q));
  });
  const learnedIn = (o: Opening) => o.lines.filter((_, i) => progress.has(`${o.id}:${i}`)).length;

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)_340px]">
      {/* Opening list */}
      <aside className="order-3 max-h-[60vh] overflow-y-auto rounded-2xl border border-white/10 bg-bg-card p-3 lg:order-1 lg:max-h-[80vh]">
        <div className="mb-2 flex items-center gap-2 px-1"><BookOpen size={18} className="text-brand-primary" /><h1 className="font-bold">Học khai cuộc</h1></div>
        <p className="mb-2 px-1 text-xs text-[#888]">{OPENINGS.length} khai cuộc · {TOTAL_LINES} biến · đã thuộc {progress.size}</p>
        <label className="mb-3 flex items-center gap-2 rounded-lg border border-white/10 bg-bg-dark px-2">
          <Search size={15} className="text-[#777]" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm: Sicilia, Rồng, B90…" className="h-9 w-full bg-transparent text-sm outline-none" />
        </label>
        {OPENING_GROUPS.map((group) => {
          const list = filtered.filter((o) => o.group === group);
          if (!list.length) return null;
          return (
            <div key={group} className="mb-3">
              <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#666]">{group}</div>
              {list.map((o) => (
                <button key={o.id} onClick={() => { setOpening(o); setLineIndex(0); setSide(o.side); }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${o.id === opening.id ? 'bg-brand-primary/15 text-[#cfe6b4]' : 'text-[#ccc] hover:bg-white/[0.05]'}`}>
                  <span className="truncate">{o.name}</span>
                  <span className="shrink-0 text-[10px] text-[#777]">{learnedIn(o)}/{o.lines.length}</span>
                </button>
              ))}
            </div>
          );
        })}
      </aside>

      {/* Board */}
      <section className="order-1 lg:order-2">
        <div className="mx-auto w-full">
          <ResizableBoard storageId="openings" fitParent defaultMax={680} reserveBelow={64} className="mx-auto">
            <Chessboard options={{
              id: 'opening-board',
              position: fen,
              boardOrientation: side === 'w' ? 'white' : 'black',
              animationDurationInMs: 200,
              allowDragging: mode === 'learn' || myTurn || beyondBook,
              canDragPiece: ({ piece }: { piece: { pieceType: string } }) => piece.pieceType[0] === (mode === 'learn' || beyondBook ? new Chess(fen).turn() : side),
              onPieceDrop: onDrop,
              onSquareClick,
              arrows,
              squareStyles,
              ...BOARD_SQUARE_STYLES,
              boardStyle: { width: '100%', height: 'auto', aspectRatio: '1 / 1', overflow: 'hidden' },
            }} />
          </ResizableBoard>
          <div className="mt-3 flex items-center justify-center gap-1.5">
            {mode === 'learn' ? (
              <>
                {free && (
                  <button onClick={() => setFree(free.moves.length > 1 ? { ...free, fens: free.fens.slice(0, -1), moves: free.moves.slice(0, -1) } : null)} className="rounded-lg bg-bg-panel-light px-3 py-2 text-sm hover:bg-bg-raised">Đi lại</button>
                )}
                <button aria-label="Về đầu" onClick={() => go(0)} className="rounded-lg bg-bg-panel-light p-2.5 hover:bg-bg-raised"><ChevronsLeft size={18} /></button>
                <button aria-label="Lùi" onClick={() => go(ply - 1)} className="rounded-lg bg-bg-panel-light p-2.5 hover:bg-bg-raised"><ChevronLeft size={18} /></button>
                <button aria-label="Tiến" onClick={() => go(ply + 1)} className="rounded-lg bg-brand-primary p-2.5 px-6 text-[#111] hover:bg-brand-primary-hover"><ChevronRight size={18} /></button>
                <button aria-label="Về cuối" onClick={() => go(plies.length)} className="rounded-lg bg-bg-panel-light p-2.5 hover:bg-bg-raised"><ChevronsRight size={18} /></button>
              </>
            ) : (
              <>
                <button onClick={reset} className="flex items-center gap-1.5 rounded-lg bg-bg-panel-light px-3 py-2 text-sm hover:bg-bg-raised"><RotateCcw size={15} /> Làm lại</button>
                <button disabled={!myTurn} onClick={() => { setWrongTries(2); setMistakes((m) => m + 1); }} className="flex items-center gap-1.5 rounded-lg bg-bg-panel-light px-3 py-2 text-sm hover:bg-bg-raised disabled:opacity-40"><Lightbulb size={15} /> Gợi ý</button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Line panel */}
      <aside className="order-2 space-y-3 lg:order-3">
        <div className="rounded-2xl border border-white/10 bg-bg-card p-4">
          <div className="text-[11px] text-[#888]">{opening.eco}</div>
          <h2 className="text-lg font-bold">{opening.name}</h2>
          <p className="mt-1 text-sm text-[#aaa]">{opening.description}</p>
          <select value={lineIndex} onChange={(e) => setLineIndex(Number(e.target.value))} className="mt-3 w-full rounded-lg border border-white/10 bg-bg-dark px-2 py-2 text-sm">
            {opening.lines.map((l, i) => <option key={l.name} value={i}>{progress.has(`${opening.id}:${i}`) ? '✓ ' : ''}{l.name}</option>)}
          </select>
          <div className="mt-2 rounded-lg border border-white/10 bg-bg-dark/60 p-2.5 text-xs leading-relaxed">
            {free ? (
              <>
                <div className="mb-1 font-semibold text-amber-300">Bạn đang đi biến riêng</div>
                {lastFree && <p className="text-[#ddd]"><b className="text-white">{lastFree.san}</b>: {explanation}</p>}
                {freeVerdict ? <p className="mt-1 text-[#bbb]">{freeVerdict}</p> : <p className="mt-1 text-[#888]">Stockfish đang xem thế cờ…</p>}
                <button onClick={() => setEngineHint((on) => !on)} className="mt-2 flex w-full items-center justify-between rounded-md border border-white/10 bg-bg-panel-light px-2.5 py-1.5 text-[#ddd] hover:bg-bg-raised"><span>Gợi ý Stockfish (mũi tên xanh dương)</span><b className={engineHint ? 'text-brand-primary' : 'text-[#888]'}>{engineHint ? 'Bật' : 'Tắt'}</b></button>
                <button onClick={() => setFree(null)} className="mt-2 w-full rounded-md bg-brand-primary py-1.5 font-semibold text-[#111] hover:bg-brand-primary-hover">Quay về biến chính</button>
              </>
            ) : ply === 0 ? (
              <p className="text-[#ccc]"><b className="text-white">Ý tưởng:</b> {line.idea} {mode === 'learn' && <span className="text-[#888]">Bấm → hoặc tự kéo quân để bắt đầu.</span>}</p>
            ) : (
              <>
                <p className="text-[#ddd]"><b className="text-white">{Math.ceil(ply / 2)}{ply % 2 ? '.' : '…'} {plies[ply - 1].san}</b> — {explanation}</p>
                {finished && <>
                  <p className="mt-1.5 text-[#bbb]"><b className="text-white">Tổng kết:</b> {line.idea}</p>
                  <p className="mt-1.5 text-[#888]">Hết biến sách. Bạn cứ đi tiếp cho cả hai bên để thử thế cờ.{engineHint && (freeEval?.fen === fen ? ` Stockfish gợi ý: ${freeEval.result.bestMove || '—'}.` : ' Stockfish đang tính…')}</p>
                  <button onClick={() => setEngineHint((on) => !on)} className="mt-2 flex w-full items-center justify-between rounded-md border border-white/10 bg-bg-panel-light px-2.5 py-1.5 text-[#ddd] hover:bg-bg-raised"><span>Gợi ý Stockfish (mũi tên xanh dương)</span><b className={engineHint ? 'text-brand-primary' : 'text-[#888]'}>{engineHint ? 'Bật' : 'Tắt'}</b></button>
                </>}
                {!finished && mode === 'learn' && <p className="mt-1.5 text-[#888]">Nước tiếp theo theo sách: mũi tên xanh. Bạn cũng có thể tự đi nước khác để thử.</p>}
              </>
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            {(['learn', 'practice'] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`rounded-lg border py-2 text-sm font-semibold ${mode === m ? 'border-brand-primary bg-brand-primary/15 text-[#cfe6b4]' : 'border-white/10 bg-bg-panel-light text-[#ccc]'}`}>{m === 'learn' ? 'Xem & học' : 'Luyện tập'}</button>
            ))}
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {(['w', 'b'] as const).map((s) => (
              <button key={s} onClick={() => setSide(s)} className={`rounded-lg border py-1.5 text-xs ${side === s ? 'border-brand-primary bg-brand-primary/10 text-[#cfe6b4]' : 'border-white/10 bg-bg-panel-light text-[#aaa]'}`}>Cầm {s === 'w' ? 'Trắng' : 'Đen'}</button>
            ))}
          </div>
          {mode === 'practice' && (
            <p className="mt-2 text-xs text-[#888]">Đi các nước của bên {side === 'w' ? 'Trắng' : 'Đen'} theo đúng biến, máy sẽ đi nước còn lại. Sai 2 lần sẽ hiện mũi tên gợi ý.</p>
          )}
        </div>

        {message && (
          <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${message.tone === 'ok' ? 'border-brand-primary/30 bg-brand-primary/10 text-[#cfe6b4]' : message.tone === 'bad' ? 'border-[#D9534F]/30 bg-[#D9534F]/10 text-[#ef8d89]' : 'border-white/10 bg-bg-card'}`}>
            {message.tone === 'ok' && finished && <CheckCircle2 size={16} />}{message.text}
          </div>
        )}

        <div className="rounded-2xl border border-white/10 bg-bg-card p-3">
          <div className="mb-2 flex items-center justify-between text-xs text-[#888]"><span>Nước đi</span>{mode === 'practice' && <span>Lỗi: {mistakes}</span>}</div>
          <div className="flex flex-wrap gap-x-1 gap-y-1 text-sm">
            {plies.map((p, i) => {
              const hidden = mode === 'practice' && i >= ply;
              return (
                <span key={i} className="flex items-center">
                  {i % 2 === 0 && <span className="mr-1 text-xs text-[#666]">{i / 2 + 1}.</span>}
                  <button disabled={mode === 'practice'} onClick={() => go(i + 1)}
                    className={`rounded px-1.5 py-0.5 ${i + 1 === ply ? 'bg-brand-primary/25 text-white' : 'text-[#ccc] hover:bg-white/[0.06]'}`}>
                    {hidden ? '•••' : p.san}
                  </button>
                </span>
              );
            })}
          </div>
          {finished && mode === 'learn' && (
            <button onClick={() => setMode('practice')} className="mt-3 w-full rounded-lg bg-brand-primary py-2 text-sm font-semibold text-[#111] hover:bg-brand-primary-hover">Luyện biến này</button>
          )}
          {finished && mode === 'practice' && lineIndex < opening.lines.length - 1 && (
            <button onClick={() => setLineIndex(lineIndex + 1)} className="mt-3 w-full rounded-lg bg-brand-primary py-2 text-sm font-semibold text-[#111] hover:bg-brand-primary-hover">Biến tiếp theo →</button>
          )}
        </div>
      </aside>
    </div>
  );
}
