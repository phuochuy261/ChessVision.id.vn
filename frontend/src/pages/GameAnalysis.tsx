import { analyzeInBrowser } from '../lib/browserEngine';
import { BOARD_SQUARE_STYLES } from '../lib/boardThemes';
import { canDragWith, useBoardPrefs } from '../lib/boardPrefs';
import { playMoveSound, playSound } from '../lib/sound';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ResizableBoard from '../components/chess/ResizableBoard';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, FlaskConical, Lightbulb, Pause, Play, RefreshCw, Star, ThumbsUp, X } from 'lucide-react';
import { api, getErrorMessage, type GameData, type MoveData } from '../lib/api';
import {
  START_FEN,
  buildAnalysisArrows,
  buildVariationState,
  evalToBarPercent,
  formatEvalText,
  qualityMeta,
  parseEngineLine,
  detectOpening,
  squareStylesForMove,
} from '../lib/chessAnalysis';

interface FreeAnalysis {
  bestMoveUci: string;
  bestMove: string;
  depth: number;
  score: { type: string; value: number };
  wdl?: { win: number; draw: number; loss: number };
}

export default function GameAnalysis() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [game, setGame] = useState<GameData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [plyIndex, setPlyIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const [explanationStep, setExplanationStep] = useState(0);
  const [freeMode, setFreeMode] = useState(false);
  const [freeFen, setFreeFen] = useState(START_FEN);
  const [freeHistory, setFreeHistory] = useState<string[]>([]);
  const [freeHistoryIndex, setFreeHistoryIndex] = useState(0);
  const [stockfishOn, setStockfishOn] = useState(true);
  const [freeAnalysis, setFreeAnalysis] = useState<FreeAnalysis | null>(null);
  const [freeLoading, setFreeLoading] = useState(false);
  const [explanationAuto, setExplanationAuto] = useState(false);
  const [showBestMove, setShowBestMove] = useState(false);
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [tab, setTab] = useState<'moves' | 'summary'>('moves');
  const listRef = useRef<HTMLDivElement>(null);
  const boardColumnRef = useRef<HTMLElement>(null);
  const [panelHeight, setPanelHeight] = useState<number | undefined>(undefined);
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setWide(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const returnToGamePosition = () => {
    setExplanationAuto(false);
    setExplanationStep(0);
    setShowExplanation(false);
    setShowBestMove(false);
  };

  useEffect(() => {
    if (!id) return;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const res = await api.get(`/api/games/${id}`);
        const g = res.data.data.game as GameData;
        g.moves = [...(g.moves || [])].sort((a, b) => a.ply - b.ply);
        setGame(g);
        setPlyIndex(0);
      } catch (err) {
        setError(getErrorMessage(err, 'Không tải được ván đấu'));
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const moves = useMemo(() => game?.moves ?? [], [game]);
  const maxPly = moves.length;

  useEffect(() => {
    setShowExplanation(false);
    setExplanationStep(0);
    setExplanationAuto(false);
    setShowBestMove(false);
  }, [plyIndex]);

  useEffect(() => {
    if (!freeMode || !stockfishOn) {
      setFreeAnalysis(null);
      setFreeLoading(false);
      return;
    }
    let cancelled = false;
    setFreeLoading(true);
    // Stockfish on this device answers at once; the server is only the fallback.
    analyzeInBrowser(freeFen, { depth: 18, movetime: 1500 })
      .catch((error) => {
        if (error instanceof Error && error.message === 'superseded') throw error;
        return api.post('/api/games/analyze-position', { fen: freeFen, depth: 14 }).then((response) => response.data.data);
      })
      .then((data) => {
        if (!cancelled) setFreeAnalysis(data);
      })
      .catch(() => {
        if (!cancelled) setFreeAnalysis(null);
      })
      .finally(() => {
        if (!cancelled) setFreeLoading(false);
      });
    return () => { cancelled = true; };
  }, [freeFen, freeMode, stockfishOn]);

  useEffect(() => {
    if (!autoPlay || !game) return;
    if (plyIndex >= maxPly) {
      setAutoPlay(false);
      return;
    }
    const t = setTimeout(() => setPlyIndex((p) => Math.min(maxPly, p + 1)), 900);
    return () => clearTimeout(t);
  }, [autoPlay, plyIndex, maxPly, game]);

  // Keyboard navigation like analysis boards
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showExplanation && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault(); setExplanationAuto(false);
        setExplanationStep(step => Math.max(0, step + (e.key === 'ArrowLeft' ? -1 : 1)));
        return;
      }
      if (freeMode && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const next = Math.max(0, Math.min(freeHistory.length - 1, freeHistoryIndex + (e.key === 'ArrowLeft' ? -1 : 1)));
        if (freeHistory[next]) { setFreeHistoryIndex(next); setFreeFen(freeHistory[next]); }
        return;
      }
      if (e.key === 'ArrowLeft') {
        setAutoPlay(false);
        setPlyIndex((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        setAutoPlay(false);
        setPlyIndex((p) => Math.min(maxPly, p + 1));
      } else if (e.key === 'Home') {
        setAutoPlay(false);
        setPlyIndex(0);
      } else if (e.key === 'End') {
        setAutoPlay(false);
        setPlyIndex(maxPly);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [maxPly, freeMode, freeHistory, freeHistoryIndex, showExplanation]);

  const currentMove = plyIndex > 0 ? moves[plyIndex - 1] : null;
  const boardPrefs = useBoardPrefs();
  // A sound for every move shown: stepping, clicking a move, auto-play. The side at the
  // bottom of the board gets "your move" sound, the other side the opponent's.
  const previousPly = useRef(plyIndex);
  const sideOf = (color: string) => ((color === 'w') === (boardOrientation === 'white') ? 'self' : 'opponent') as 'self' | 'opponent';
  useEffect(() => {
    const before = previousPly.current;
    previousPly.current = plyIndex;
    if (before === plyIndex) return;
    if (plyIndex > before && currentMove) playMoveSound(currentMove.notation, sideOf(currentMove.color));
    else playSound('move', false, 'opponent');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plyIndex, currentMove]);
  const explanationLine = useMemo(() => {
    if (!currentMove?.analysis) return [];
    if (['Brilliant', 'Great', 'Best'].includes(currentMove.analysis.moveQuality)) {
      return parseEngineLine(currentMove.analysis.bestLineUci);
    }
    const playedUci = moveToUci(currentMove);
    const punishment = parseEngineLine(currentMove.analysis.punishmentLineUci);
    return playedUci ? [playedUci, ...punishment] : punishment;
  }, [currentMove]);
  useEffect(() => { setExplanationStep(step => Math.min(step, explanationLine.length)); }, [explanationLine.length]);
  const explanationStartFen = currentMove?.fenBefore;
  const variation = useMemo(
    () => buildVariationState(explanationStartFen || START_FEN, explanationLine, explanationStep),
    [explanationStartFen, explanationLine, explanationStep]
  );

  // Sound for each move of the explained line (the line starts with the side that just moved).
  const previousStep = useRef(0);
  useEffect(() => {
    const before = previousStep.current;
    previousStep.current = explanationStep;
    if (!showExplanation || explanationStep === before || !currentMove) return;
    if (explanationStep > before) {
      const san = variation.sanMoves[explanationStep - 1];
      const mover = explanationStep % 2 === 1 ? currentMove.color : (currentMove.color === 'w' ? 'b' : 'w');
      if (san) playMoveSound(san, sideOf(mover));
    } else playSound('move', false, 'opponent');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [explanationStep, showExplanation]);

  useEffect(() => {
    if (!showExplanation || !explanationAuto || explanationStep >= explanationLine.length) {
      if (explanationStep >= explanationLine.length) setExplanationAuto(false);
      return;
    }
    const timer = window.setTimeout(() => setExplanationStep((step) => step + 1), 1100);
    return () => window.clearTimeout(timer);
  }, [showExplanation, explanationAuto, explanationStep, explanationLine.length]);

  const currentFen = useMemo(() => {
    if (freeMode) return freeFen;
    if (!game || plyIndex <= 0) return START_FEN;
    if (showBestMove && !showExplanation) return currentMove?.fenBefore || START_FEN;
    if (showExplanation && explanationStep === 0) {
      return currentMove?.fenBefore || START_FEN;
    }
    if (showExplanation) return variation.fen;
    return moves[plyIndex - 1]?.fenAfter || START_FEN;
  }, [freeMode, freeFen, game, moves, plyIndex, showExplanation, showBestMove, explanationStep, currentMove, variation.fen]);

  const evalSource = currentMove ?? null;
  const barPercent = evalToBarPercent(evalSource?.analysis);
  const isMatePosition = useMemo(() => {
    try { return currentMove ? new Chess(currentMove.fenAfter).isCheckmate() : false; } catch { return false; }
  }, [currentMove]);
  // After checkmate show the result  instead of "M1".
  const evalText = isMatePosition && currentMove ? (currentMove.color === 'w' ? '1-0' : '0-1') : formatEvalText(evalSource?.analysis);
  const qMeta = qualityMeta(currentMove?.analysis?.moveQuality);
  const arrows = useMemo(
    () => freeMode
      ? (freeAnalysis?.bestMoveUci ? [buildBestArrow(freeAnalysis.bestMoveUci)] : [])
      : showBestMove && !showExplanation
        ? (currentMove?.analysis?.bestMoveUci ? [buildBestArrow(currentMove.analysis.bestMoveUci)] : [])
      : showExplanation && explanationStep === 0
        ? (explanationLine[0] ? [buildMoveArrow(explanationLine[0], qMeta.arrowColor)] : [])
        : showExplanation ? variation.nextArrow : buildAnalysisArrows(currentMove, 'played'),
    [currentMove, showExplanation, showBestMove, explanationStep, explanationLine, qMeta.arrowColor, variation.nextArrow, freeMode, freeAnalysis]
  );
  const squareStyles = useMemo(
    () => (showExplanation || freeMode ? {} : squareStylesForMove(currentMove)),
    [currentMove, showExplanation, freeMode]
  );
  const captured = useMemo(() => getCapturedPieces(moves, plyIndex), [moves, plyIndex]);
  const opening = useMemo(() => detectOpening(moves), [moves]);

  const stats = game?.statistics;
  const legacyAcc =
    !!stats &&
    (stats.whiteAccuracy === 0 || stats.whiteAccuracy == null) &&
    (stats.blackAccuracy === 0 || stats.blackAccuracy == null) &&
    stats.accuracy > 0;
  const whiteAcc = legacyAcc ? stats!.accuracy : (stats?.whiteAccuracy ?? stats?.accuracy);
  const blackAcc = legacyAcc ? stats!.accuracy : (stats?.blackAccuracy ?? stats?.accuracy);


  const moveRows = useMemo(() => {
    const rows: { number: number; white?: MoveData; black?: MoveData }[] = [];
    for (const m of moves) {
      let row = rows.find((r) => r.number === m.moveNumber);
      if (!row) {
        row = { number: m.moveNumber };
        rows.push(row);
      }
      if (m.color === 'w') row.white = m;
      else row.black = m;
    }
    return rows;
  }, [moves]);

  // The review panel matches the board column's height, so the page never scrolls.
  useLayoutEffect(() => {
    const el = boardColumnRef.current;
    if (!el) return;
    const update = () => setPanelHeight(el.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [game]);
  // Keep the current move visible in the list.
  useEffect(() => {
    // Scroll only the list (scrollIntoView would also scroll the page on phones).
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-ply="${plyIndex}"]`);
    if (!list || !row) return;
    const top = row.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top - 4;
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + row.offsetHeight - list.clientHeight + 4;
  }, [plyIndex, tab]);

  const handleFreePieceDrop = ({
    sourceSquare,
    targetSquare,
  }: {
    sourceSquare: string;
    targetSquare: string | null;
  }): boolean => {
    if (!targetSquare) return false;
    try {
      const chess = new Chess(freeMode ? freeFen : currentFen);
      const move = chess.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q',
      });
      if (!move) return false;
      playMoveSound(move.san, sideOf(move.color));
      if (!freeMode) { setFreeHistory([currentFen, chess.fen()]); setFreeHistoryIndex(1); }
      else { const next=[...freeHistory.slice(0, freeHistoryIndex + 1), chess.fen()]; setFreeHistory(next); setFreeHistoryIndex(next.length - 1); }
      setFreeMode(true);
      setShowExplanation(false);
      setFreeFen(chess.fen());
      return true;
    } catch {
      return false;
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center text-sm text-[#888]">
        Đang tải phân tích...
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="flex min-h-[55vh] flex-col items-center justify-center gap-4 text-[#aaa]">
        <p>{error || 'Không tìm thấy ván đấu'}</p>
        <button
          onClick={() => navigate('/dashboard')}
          className="px-4 py-2 bg-brand-primary text-bg-dark font-bold rounded-lg cursor-pointer"
        >
          Về Dashboard
        </button>
      </div>
    );
  }

  const whiteBottom = boardOrientation === 'white';
  const topColor: 'w' | 'b' = whiteBottom ? 'b' : 'w';
  const bottomColor: 'w' | 'b' = whiteBottom ? 'w' : 'b';
  const badgeSquare = !freeMode && !showExplanation && !showBestMove && currentMove?.analysis ? playedTo(currentMove) : null;
  const badgeQuality = currentMove?.analysis?.moveQuality;
  const canExplain = Boolean(currentMove?.analysis && EXPLAINABLE.has(currentMove.analysis.moveQuality));
  const goPly = (ply: number) => { setAutoPlay(false); setFreeMode(false); setPlyIndex(Math.max(0, Math.min(maxPly, ply))); };
  const step = (delta: number) => {
    setAutoPlay(false);
    if (showExplanation) { setExplanationAuto(false); setExplanationStep((s) => Math.max(0, Math.min(explanationLine.length, s + delta))); return; }
    if (freeMode) {
      const next = Math.max(0, Math.min(freeHistory.length - 1, freeHistoryIndex + delta));
      setFreeHistoryIndex(next); if (freeHistory[next]) setFreeFen(freeHistory[next]);
      return;
    }
    setPlyIndex((p) => Math.max(0, Math.min(maxPly, p + delta)));
  };
  const jumpEdge = (end: boolean) => {
    setAutoPlay(false);
    if (showExplanation) { setExplanationAuto(false); setExplanationStep(end ? explanationLine.length : 0); return; }
    if (freeMode) { const i = end ? freeHistory.length - 1 : 0; setFreeHistoryIndex(i); if (freeHistory[i]) setFreeFen(freeHistory[i]); return; }
    setPlyIndex(end ? maxPly : 0);
  };

  const playerBar = (color: 'w' | 'b') => {
    const name = playerName(color === 'w' ? game.white : game.black, color);
    const elo = color === 'w' ? game.whiteElo : game.blackElo;
    const pieces = color === 'w' ? captured.byWhite : captured.byBlack;
    const lead = (color === 'w' ? 1 : -1) * (captured.whiteMaterial - captured.blackMaterial);
    return (
      <div className="flex h-9 items-center gap-2.5 px-1 text-sm">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-base ${color === 'w' ? 'bg-[#f0f0f0] text-black' : 'bg-[#1c1c1c] text-white ring-1 ring-white/15'}`}>{color === 'w' ? '♔' : '♚'}</span>
        <span className="truncate font-semibold text-white">{name}</span>
        {elo && <span className="text-xs text-[#999]">({elo})</span>}
        <span className="ml-1 flex items-center text-[15px] leading-none text-[#bbb]" aria-label="Quân đã ăn">
          {CAPTURE_ORDER.flatMap((piece) => pieces.filter((p) => p === piece)).map((piece, i) => (
            <span key={i} className="-mr-1">{PIECE_GLYPHS[color === 'w' ? 'b' : 'w'][piece]}</span>
          ))}
          {lead > 0 && <span className="ml-2 text-xs font-semibold text-[#999]">+{lead}</span>}
        </span>
      </div>
    );
  };

  return (
    <div className="ui-fade-in mx-auto flex w-full flex-col items-center gap-4 lg:flex-row lg:items-start lg:justify-center" data-analysis-page>
      {/* Board column */}
      <section ref={boardColumnRef} className="flex min-w-0 flex-col">
        {playerBar(topColor)}
        <div className="flex items-stretch gap-2">
          <div
            className="relative w-6 shrink-0 overflow-hidden rounded-[3px] bg-[#403d39]"
            title={`Đánh giá: ${evalText} (góc nhìn Trắng)`}
            style={{ transform: whiteBottom ? undefined : 'rotate(180deg)' }}
          >
            <div className="absolute inset-x-0 bottom-0 bg-[#f0f0f0] transition-[height] duration-300 ease-out" style={{ height: `${barPercent}%` }} />
            <div
              className={`absolute inset-x-0 text-center text-[9px] font-bold ${barPercent >= 50 ? 'bottom-1 text-[#333]' : 'top-1 text-[#eee]'}`}
              style={{ transform: whiteBottom ? undefined : 'rotate(180deg)' }}
            >
              {evalText}
            </div>
          </div>
          <ResizableBoard
            storageId="analysis"
            reserveWidth={wide ? 32 + 400 + 24 : 32}
            reserveBelow={36 + 8}
            overlay={<>{(showExplanation || showBestMove) && (
              <button
                type="button"
                onClick={returnToGamePosition}
                className="absolute left-3 top-3 z-20 flex items-center gap-2 rounded-lg border border-white/15 bg-bg-dark/95 px-3 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur transition hover:bg-[#2b2b2b] cursor-pointer"
              >
                <ArrowLeft size={16} />
                Quay lại thế cờ
              </button>
            )}</>}
          >
            <Chessboard
              options={{
                id: 'analysis-board',
                position: currentFen,
                boardOrientation,
                animationDurationInMs: 160,
                showAnimations: true,
                dragActivationDistance: 2,
                draggingPieceStyle: { filter: 'drop-shadow(0 10px 12px rgba(0,0,0,.38))', transform: 'scale(1.07)' },
                draggingPieceGhostStyle: { opacity: 0.22 },
                dropSquareStyle: { boxShadow: 'inset 0 0 0 4px rgba(127,166,80,.72)' },
                allowDragging: canDragWith(boardPrefs.moveMode),
                onPieceDrop: handleFreePieceDrop,
                allowDrawingArrows: true,
                clearArrowsOnPositionChange: true,
                arrows,
                squareStyles,
                squareRenderer: ({ square, children }) => (
                  <div style={{ width: '100%', height: '100%', position: 'relative', ...squareStyles[square] }}>
                    {children}
                    {square === badgeSquare && badgeQuality && <QualityIcon quality={badgeQuality} className="ui-badge-pop absolute -right-[14%] -top-[14%] z-10 h-[42%] w-[42%] shadow-[0_2px_6px_rgba(0,0,0,.45)]" />}
                  </div>
                ),
                boardStyle: { width: '100%', height: 'auto', aspectRatio: '1 / 1', gap: 0, alignContent: 'start', borderRadius: '3px', boxShadow: '0 8px 24px rgba(0,0,0,0.35)' },
                ...BOARD_SQUARE_STYLES,
              }}
            />
          </ResizableBoard>
        </div>
        {playerBar(bottomColor)}
      </section>

      {/* Review panel: always the height of the board area, only the move list scrolls */}
      <aside
        className="flex w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-bg-panel lg:w-[400px] lg:max-w-none"
        style={wide ? { height: panelHeight } : undefined}
      >
        <header className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2.5">
          <button type="button" onClick={() => navigate(-1)} className="rounded-md p-1.5 text-[#aaa] transition hover:bg-white/[0.06] hover:text-white cursor-pointer" title="Quay lại"><ArrowLeft size={18} /></button>
          <div className="min-w-0 flex-1 text-center">
            <div className="text-[15px] font-bold text-white">Xem lại ván đấu</div>
            <div className="truncate text-[11px] text-[#999]" title={opening}>{opening} · {game.result}</div>
          </div>
          <button type="button" onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))} className="rounded-md p-1.5 text-[#aaa] transition hover:bg-white/[0.06] hover:text-white cursor-pointer" title="Xoay bàn cờ"><RefreshCw size={17} /></button>
        </header>

        <div className="grid grid-cols-2 gap-px border-b border-white/[0.06] bg-white/[0.06] text-center">
          {(['w', 'b'] as const).map((color) => {
            const acc = color === 'w' ? whiteAcc : blackAcc;
            return (
              <div key={color} className="bg-bg-panel px-3 py-2">
                <div className="truncate text-[11px] text-[#999]">{playerName(color === 'w' ? game.white : game.black, color)}</div>
                <div className={`mt-0.5 inline-block rounded px-2 py-0.5 text-lg font-bold leading-tight ${color === 'w' ? 'bg-[#f0f0f0] text-[#222]' : 'bg-[#1c1c1c] text-white ring-1 ring-white/10'}`}>
                  {acc != null ? acc.toFixed(1) : '—'}
                </div>
                <div className="mt-0.5 text-[10px] uppercase tracking-wider text-[#777]">Độ chính xác</div>
              </div>
            );
          })}
        </div>

        {/* Coach card */}
        <div key={freeMode ? 'free' : currentMove?.id || 'start'} className="ui-surface-enter border-b border-white/[0.06] px-3 py-3">
          {freeMode ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-sky-200"><FlaskConical size={16} /> Phân tích tự do</div>
              <p className="text-[13px] leading-5 text-[#bbb]">
                {freeLoading ? 'Stockfish đang tính…' : stockfishOn && freeAnalysis ? <>Nước tốt nhất: <b className="text-white">{freeAnalysis.bestMove}</b> · {formatStoredEval(freeAnalysis.score.type, freeAnalysis.score.value)}</> : 'Stockfish đang tắt.'}
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setStockfishOn((v) => !v)} className="flex-1 rounded-lg bg-white/[0.07] px-3 py-2 text-xs font-semibold text-white hover:bg-white/[0.12] cursor-pointer">Stockfish: {stockfishOn ? 'Bật' : 'Tắt'}</button>
                <button type="button" onClick={() => { setFreeMode(false); setFreeAnalysis(null); }} className="flex-1 rounded-lg bg-[#81b64c] px-3 py-2 text-xs font-bold text-white hover:brightness-110 cursor-pointer">Trở về ván đấu</button>
              </div>
            </div>
          ) : currentMove ? (
            <>
              <div className="flex items-start gap-2.5">
                {currentMove.analysis && <QualityIcon quality={currentMove.analysis.moveQuality} className="mt-0.5 h-7 w-7 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold leading-6 text-white">
                    <span style={{ color: textColor(QUALITY[currentMove.analysis?.moveQuality || '']?.color) }}>{currentMove.moveNumber}{currentMove.color === 'w' ? '.' : '…'} {currentMove.notation}</span>
                    <span className="text-[#ddd]"> {QUALITY[currentMove.analysis?.moveQuality || '']?.phrase ?? ''}</span>
                  </div>
                  <p className="mt-1 text-[13px] leading-5 text-[#aaa]">
                    {showExplanation
                      ? explanationStep === 0 ? 'Xem biến cờ phía sau nước này — dùng ◀ ▶ để đi từng nước.' : `Biến: ${variation.sanMoves.join(' ')}`
                      : coachLine(currentMove)}
                  </p>
                </div>
                <span className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-bold ${evalWhiteFavoured(currentMove) ? 'bg-[#f0f0f0] text-[#222]' : 'bg-[#1c1c1c] text-white ring-1 ring-white/10'}`}>{evalText}</span>
              </div>
              <div className="mt-3 flex gap-2">
                {currentMove.analysis?.bestMoveUci && !QUALITY_IS_TOP.has(currentMove.analysis.moveQuality) && (
                  <button type="button" onClick={() => setShowBestMove((v) => !v)} data-best-move-button data-active={showBestMove ? 'true' : 'false'}
                    className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-semibold transition cursor-pointer ${showBestMove ? 'bg-[#81b64c] text-white' : 'bg-white/[0.07] text-white hover:bg-white/[0.12]'}`}>
                    <Star size={14} className="shrink-0" /> {showBestMove ? 'Ẩn' : <>Tốt nhất<span className="hidden sm:inline">: {currentMove.analysis.bestMove}</span></>}
                  </button>
                )}
                {canExplain && (
                  <button type="button" onClick={() => { setAutoPlay(false); setExplanationStep(0); setExplanationAuto(!showExplanation); setShowExplanation((v) => !v); }}
                    className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-semibold transition cursor-pointer ${showExplanation ? 'bg-sky-600 text-white' : 'bg-white/[0.07] text-white hover:bg-white/[0.12]'}`}>
                    <Lightbulb size={14} className="shrink-0" /> {showExplanation ? 'Thoát' : 'Giải thích'}
                  </button>
                )}
                <button type="button" onClick={() => step(1)} disabled={!showExplanation && plyIndex >= maxPly}
                  className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#81b64c] px-3 py-2 text-[13px] font-bold text-white shadow-[0_3px_0_#5d8a35] transition hover:brightness-110 disabled:opacity-40 cursor-pointer disabled:cursor-default">
                  Tiếp theo <ChevronRight size={15} />
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold text-white">Sẵn sàng xem lại</div>
                <p className="mt-0.5 text-[13px] text-[#aaa]">Đi từng nước để xem đánh giá. Phím ← → cũng dùng được.</p>
              </div>
              <button type="button" onClick={() => step(1)} className="flex items-center gap-1 rounded-lg bg-[#81b64c] px-4 py-2 text-[13px] font-bold text-white shadow-[0_3px_0_#5d8a35] hover:brightness-110 cursor-pointer">Bắt đầu <ChevronRight size={15} /></button>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/[0.06] text-[13px] font-semibold">
          {(['moves', 'summary'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`flex-1 py-2 transition cursor-pointer ${tab === t ? 'border-b-2 border-[#81b64c] text-white' : 'text-[#888] hover:text-[#ccc]'}`}>
              {t === 'moves' ? 'Nước đi' : 'Tổng kết'}
            </button>
          ))}
        </div>

        <div ref={listRef} className="relative max-h-[300px] min-h-[160px] flex-1 overflow-y-auto overscroll-contain lg:max-h-none">
          {tab === 'moves' ? (
            <div className="py-1 text-[13px]">
              {moveRows.map((row) => (
                <div key={row.number} className="grid grid-cols-[38px_1fr_1fr] items-center odd:bg-white/[0.02]">
                  <span className="pl-3 text-[#777]">{row.number}.</span>
                  {[row.white, row.black].map((m, i) => m ? (
                    <button key={m.id} type="button" data-ply={m.ply} onClick={() => goPly(m.ply)}
                      className={`mx-0.5 my-0.5 flex items-center gap-1.5 rounded px-2 py-1 text-left transition cursor-pointer ${plyIndex === m.ply && !freeMode ? 'bg-white/[0.14] font-bold text-white' : 'hover:bg-white/[0.06]'}`}
                      style={plyIndex === m.ply && !freeMode ? undefined : { color: LIST_COLOR.has(m.analysis?.moveQuality || '') ? textColor(QUALITY[m.analysis!.moveQuality].color) : 'var(--move-plain)' }}>
                      {LIST_ICON.has(m.analysis?.moveQuality || '') ? <QualityIcon quality={m.analysis!.moveQuality} className="h-4 w-4 shrink-0" /> : <span className="w-4 shrink-0" />}
                      {m.notation}
                    </button>
                  ) : <span key={i} />)}
                </div>
              ))}
            </div>
          ) : (
            <ReviewSummary moves={moves} engine={game.engineSource} />
          )}
        </div>

        <EvalGraph moves={moves} ply={freeMode ? -1 : plyIndex} onSelect={goPly} />

        <div className="grid grid-cols-5 gap-1.5 border-t border-white/[0.06] p-2">
          <NavButton title="Đầu ván (Home)" onClick={() => jumpEdge(false)}><ChevronsLeft size={20} /></NavButton>
          <NavButton title="Nước trước (←)" onClick={() => step(-1)}><ChevronLeft size={20} /></NavButton>
          <NavButton title={autoPlay || explanationAuto ? 'Dừng' : 'Tự chạy'} onClick={() => (showExplanation ? setExplanationAuto((v) => !v) : setAutoPlay((v) => !v))}>
            {(showExplanation ? explanationAuto : autoPlay) ? <Pause size={18} /> : <Play size={18} />}
          </NavButton>
          <NavButton title="Nước sau (→)" onClick={() => step(1)}><ChevronRight size={20} /></NavButton>
          <NavButton title="Cuối ván (End)" onClick={() => jumpEdge(true)}><ChevronsRight size={20} /></NavButton>
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------------- */

const QUALITY: Record<string, { label: string; phrase: string; color: string; symbol: string }> = {
  Book: { label: 'Lý thuyết', phrase: 'là nước đi theo lý thuyết', color: '#a88865', symbol: 'book' },
  Brilliant: { label: 'Thiên tài', phrase: 'là nước đi thiên tài!', color: '#26c2a3', symbol: '!!' },
  Great: { label: 'Tuyệt vời', phrase: 'là một nước đi tuyệt vời', color: '#5c8bb0', symbol: '!' },
  Best: { label: 'Tốt nhất', phrase: 'là nước đi tốt nhất', color: '#81b64c', symbol: 'star' },
  Excellent: { label: 'Xuất sắc', phrase: 'là nước đi xuất sắc', color: '#81b64c', symbol: 'thumb' },
  Good: { label: 'Tốt', phrase: 'là nước đi tốt', color: '#77915f', symbol: 'check' },
  Inaccuracy: { label: 'Thiếu chính xác', phrase: 'là nước thiếu chính xác', color: '#f7c631', symbol: '?!' },
  Mistake: { label: 'Sai lầm', phrase: 'là một sai lầm', color: '#ffa459', symbol: '?' },
  Miss: { label: 'Bỏ lỡ', phrase: 'đã bỏ lỡ cơ hội', color: '#ff7769', symbol: 'x' },
  Blunder: { label: 'Sai lầm nghiêm trọng', phrase: 'là sai lầm nghiêm trọng', color: '#fa412d', symbol: '??' },
};
const QUALITY_ORDER = ['Brilliant', 'Great', 'Best', 'Excellent', 'Good', 'Book', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder'];
/** Shown with an icon in the move list ; the rest stay plain. */
const LIST_ICON = new Set(['Book', 'Brilliant', 'Great', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder']);
const LIST_COLOR = new Set(['Brilliant', 'Great', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder']);
const QUALITY_IS_TOP = new Set(['Book', 'Brilliant', 'Great', 'Best']);
const EXPLAINABLE = new Set(['Brilliant', 'Great', 'Best', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder']);
const CAPTURE_ORDER: PieceType[] = ['q', 'r', 'b', 'n', 'p'];

function QualityIcon({ quality, className = '' }: { quality: string; className?: string }) {
  const meta = QUALITY[quality];
  if (!meta) return null;
  const icon = meta.symbol === 'book' ? <BookOpen className="h-[62%] w-[62%]" strokeWidth={2.6} />
    : meta.symbol === 'star' ? <Star className="h-[62%] w-[62%]" fill="currentColor" strokeWidth={0} />
    : meta.symbol === 'thumb' ? <ThumbsUp className="h-[58%] w-[58%]" strokeWidth={2.6} />
    : meta.symbol === 'check' ? <Check className="h-[64%] w-[64%]" strokeWidth={3.4} />
    : meta.symbol === 'x' ? <X className="h-[64%] w-[64%]" strokeWidth={3.4} />
    : <span className="font-black leading-none tracking-tighter" style={{ fontSize: '56cqh' }}>{meta.symbol}</span>;
  return (
    <span className={`inline-flex items-center justify-center rounded-full text-white ${className}`} style={{ background: meta.color, containerType: 'size' }} title={meta.label}>
      {icon}
    </span>
  );
}

function NavButton({ children, onClick, title }: { children: ReactNode; onClick: () => void; title: string }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick}
      className="flex h-10 items-center justify-center rounded-lg bg-white/[0.06] text-[#ccc] transition hover:bg-white/[0.12] hover:text-white active:scale-95 cursor-pointer">
      {children}
    </button>
  );
}

/** White's expected score after each ply, drawn like a classic evaluation graph. Click to jump. */
function EvalGraph({ moves, ply, onSelect }: { moves: MoveData[]; ply: number; onSelect: (ply: number) => void }) {
  const W = 400, H = 56;
  const points = useMemo(() => {
    const values = [50, ...moves.map((m) => {
      const a = m.analysis;
      if (!a || a.winChanceAfter == null) return 50;
      return m.color === 'w' ? a.winChanceAfter : 100 - a.winChanceAfter;
    })];
    return values.map((v, i) => [values.length > 1 ? (i / (values.length - 1)) * W : 0, H - (Math.max(0, Math.min(100, v)) / 100) * H] as const);
  }, [moves]);
  if (moves.length < 2) return null;
  const area = `M0,${H} ${points.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} L${W},${H} Z`;
  const pick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    onSelect(Math.round(((event.clientX - rect.left) / rect.width) * moves.length));
  };
  return (
    <div className="border-t border-white/[0.06] px-2 pt-2">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-14 w-full cursor-pointer rounded bg-[#403d39]" onClick={pick} role="img" aria-label="Biểu đồ đánh giá">
        <path d={area} fill="#f0f0f0" />
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#888" strokeWidth="0.6" strokeDasharray="3 3" />
        {moves.map((m, i) => {
          const q = m.analysis?.moveQuality || '';
          if (!['Brilliant', 'Great', 'Mistake', 'Miss', 'Blunder'].includes(q)) return null;
          const [x, y] = points[i + 1];
          return <circle key={m.id} cx={x} cy={y} r="2.6" fill={QUALITY[q].color} stroke="#262522" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />;
        })}
        {ply >= 0 && <line x1={points[ply]?.[0]} x2={points[ply]?.[0]} y1="0" y2={H} stroke="#81b64c" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
      </svg>
    </div>
  );
}

function ReviewSummary({ moves, engine }: { moves: MoveData[]; engine?: string | null }) {
  const count = (q: string, color: 'w' | 'b') => moves.filter((m) => m.color === color && m.analysis?.moveQuality === q).length;
  return (
    <div className="px-3 py-2 text-[13px]">
      <div className="grid grid-cols-[1fr_44px_28px_44px] items-center gap-y-1">
        <span className="text-[11px] uppercase tracking-wider text-[#777]">Phân loại</span>
        <span className="text-center text-[11px] text-[#777]">Trắng</span><span />
        <span className="text-center text-[11px] text-[#777]">Đen</span>
        {QUALITY_ORDER.map((q) => (
          <Fragment key={q}>
            <span className="py-0.5 font-medium" style={{ color: textColor(QUALITY[q].color) }}>{QUALITY[q].label}</span>
            <span className="text-center font-bold text-white">{count(q, 'w')}</span>
            <QualityIcon quality={q} className="mx-auto h-5 w-5" />
            <span className="text-center font-bold text-white">{count(q, 'b')}</span>
          </Fragment>
        ))}
      </div>
      <details className="mt-3 rounded-lg bg-white/[0.03] p-2.5">
        <summary className="cursor-pointer text-xs font-semibold text-[#bbb]">Cách phân loại nước đi</summary>
        <div className="mt-2 space-y-1.5">
          {MOVE_DEFINITIONS.map(([name, text]) => (
            <p key={name} className="text-[11px] leading-4 text-[#999]"><b className="text-[#ccc]">{name}:</b> {text}</p>
          ))}
          <p className="text-[11px] leading-4 text-[#777]">Win% = 1 / (1 + 10^(−Eval/4)). Nhãn được tính từ mức sụt Win% theo Stockfish.</p>
        </div>
      </details>
      <p className="mt-2 text-[11px] text-[#666]">Engine: {engine === 'online' ? 'Lichess Cloud' : 'Stockfish 18'}</p>
    </div>
  );
}

/** PGNs without headers use "?" for the players. */
function playerName(name: string | null | undefined, color: 'w' | 'b'): string {
  const clean = (name || '').trim();
  return clean && clean !== '?' ? clean : color === 'w' ? 'Trắng' : 'Đen';
}

function playedTo(move: MoveData): string | null {
  try {
    const played = new Chess(move.fenBefore).move(move.notation);
    return played ? played.to : null;
  } catch {
    return null;
  }
}

function evalWhiteFavoured(move: MoveData): boolean {
  const a = move.analysis;
  if (!a) return true;
  return a.evalType === 'mate' ? a.evalScore > 0 : a.evalScore >= 0;
}

/** One short sentence like a classic coach. */
function coachLine(move: MoveData): string {
  const a = move.analysis;
  if (!a) return 'Chưa có dữ liệu phân tích.';
  const lost = Math.max(0, Math.round(((a.winChanceBefore ?? 0) - (a.winChanceAfter ?? 0)) * 10) / 10);
  switch (a.moveQuality) {
    case 'Book': return 'Nước đi quen thuộc trong lý thuyết khai cuộc.';
    case 'Brilliant': return 'Một đòn thí quân chính xác — Stockfish xác nhận đây là nước tốt nhất.';
    case 'Great': return 'Nước đi duy nhất giữ được thế trận; các lựa chọn khác đều kém hẳn.';
    case 'Best': return 'Đúng lựa chọn số một của Stockfish.';
    case 'Excellent': return `Gần như tốt nhất — chỉ mất ${lost}% cơ hội thắng.`;
    case 'Good': return `Nước đi ổn, mất ${lost}% cơ hội thắng.`;
    case 'Inaccuracy': return `Có nước tốt hơn: ${a.bestMove}. Mất ${lost}% cơ hội thắng.`;
    case 'Mistake': return `${a.bestMove} tốt hơn hẳn. Nước này mất ${lost}% cơ hội thắng.`;
    case 'Miss': return `Bỏ lỡ ${a.bestMove} — một cơ hội lớn để giành lợi thế.`;
    case 'Blunder': return `Nước này để mất ${lost}% cơ hội thắng. Nên đi ${a.bestMove}.`;
    default: return cleanClassificationReason(move);
  }
}

function formatStoredEval(type?: string | null, score?: number | null): string {
  if (score == null) return '—';
  if (type === 'mate') return score > 0 ? `M${score}` : `-M${Math.abs(score)}`;
  const pawns = score / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

function buildBestArrow(uci: string) {
  return buildMoveArrow(uci, '#3b82f6');
}

function buildMoveArrow(uci: string, color: string) {
  return {
    startSquare: uci.slice(0, 2),
    endSquare: uci.slice(2, 4),
    color,
  };
}

function moveToUci(move: MoveData): string {
  try {
    const chess = new Chess(move.fenBefore);
    const played = chess.move(move.notation);
    return played ? `${played.from}${played.to}${played.promotion || ''}` : '';
  } catch {
    return '';
  }
}

type PieceType = 'p' | 'n' | 'b' | 'r' | 'q';

interface CapturedState {
  byWhite: PieceType[];
  byBlack: PieceType[];
  whiteMaterial: number;
  blackMaterial: number;
}

const PIECE_POINTS: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const PIECE_GLYPHS: Record<'w' | 'b', Record<PieceType, string>> = {
  w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕' },
  b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' },
};

function getCapturedPieces(moves: MoveData[], ply: number): CapturedState {
  const chess = new Chess();
  const byWhite: PieceType[] = [];
  const byBlack: PieceType[] = [];
  for (const item of moves.slice(0, ply)) {
    try {
      const played = chess.move(item.notation);
      if (!played?.captured || played.captured === 'k') continue;
      const piece = played.captured as PieceType;
      if (played.color === 'w') byWhite.push(piece);
      else byBlack.push(piece);
    } catch {
      break;
    }
  }
  const score = (pieces: PieceType[]) => pieces.reduce((sum, piece) => sum + PIECE_POINTS[piece], 0);
  return { byWhite, byBlack, whiteMaterial: score(byWhite), blackMaterial: score(byBlack) };
}

const MOVE_DEFINITIONS = [
  ['📘 Book (Lý thuyết)', 'Nước đi nằm trong thư viện khai cuộc chuẩn.'],
  ['🟢!! Brilliant (Thiên tài)', 'Nước đi THÍ QUÂN được Stockfish kiểm chứng là lựa chọn tốt nhất (Win% không bị giảm) trong thế trận cân bằng/căng thẳng/yếu.'],
  ['🔵! Great Move (Tuyệt vời)', 'Nước đi DUY NHẤT trên bàn cờ giữ được lợi thế hoặc cứu vãn ván đấu (tất cả nước đi khác làm sụt giảm Eval nặng).'],
  ['⭐️ Best Move (Tốt nhất)', 'Lựa chọn tối ưu nhất theo gợi ý hàng đầu của Stockfish (Biến động Win% ≈ 0).'],
  ['🟢 Excellent (Xuất sắc)', 'Nước đi mạnh, an toàn và duy trì vị thế (Độ giảm Win% ≤ 2%).'],
  ['🟢 Good (Tốt)', 'Nước đi tốt, duy trì thế trận (Độ giảm Win% < 5.0%).'],
  ['🟡? Inaccuracy (Thiếu chính xác)', 'Sụt giảm từ 5% - 10% Win%. Mất nhẹ lợi thế hoặc bỏ lỡ cơ hội ép sân.'],
  ['🟠?! Mistake (Sai lầm)', 'Sụt giảm từ 10% - 20% Win%. Mất lợi thế rõ rệt hoặc trao thế chủ động cho đối thủ.'],
  ['🔴?? Blunder (Sai lầm nghiêm trọng)', 'Sụt giảm > 20% Win%. Treo quân vô cớ, bỏ sót chiếu hết, hoặc biến chuyển hoàn toàn cục diện.'],
] as const;

function cleanClassificationReason(move: MoveData): string {
  const analysis = move.analysis;
  if (!analysis) return 'Chưa có dữ liệu phân tích.';
  const before = analysis.winChanceBefore ?? 0;
  const after = analysis.winChanceAfter ?? before;
  const lost = Math.max(0, Math.round((before - after) * 10) / 10);
  switch (analysis.moveQuality) {
    case 'Book': return 'Nước đi nằm trong thư viện khai cuộc chuẩn.';
    case 'Brilliant': return 'Nước đi THIÊN TÀI có đòn thí quân xuất sắc; Stockfish xác nhận biến chính vẫn duy trì hoặc gia tăng lợi thế.';
    case 'Great': return 'Nước đi TUYỆT VỜI giữ vững lợi thế hoặc cứu vãn ván đấu; các lựa chọn khác làm thế trận giảm mạnh.';
    case 'Best': return 'Lựa chọn TỐT NHẤT theo Stockfish, với mức biến động Win% gần bằng 0.';
    case 'Excellent': return `Nước đi XUẤT SẮC, an toàn và duy trì thế trận tốt; Win% chỉ giảm ${lost}%.`;
    case 'Good': return `Nước đi TỐT, bảo đảm cấu trúc vị thế; Win% giảm ${lost}%.`;
    case 'Miss': return `BỎ LỠ CƠ HỘI: nước đi bỏ qua một biến cưỡng bức hoặc lợi thế lớn mà Stockfish tìm thấy; Win% giảm ${lost}%.`;
    case 'Inaccuracy': return `Nước đi THIẾU CHÍNH XÁC: Win% giảm ${lost}%, làm mất nhẹ lợi thế hoặc bỏ qua cơ hội gây sức ép.`;
    case 'Mistake': return `SAI LẦM: Win% giảm ${lost}%, làm mất lợi thế rõ rệt hoặc trao lại thế chủ động cho đối thủ.`;
    case 'Blunder': return `SAI LẦM NGHIÊM TRỌNG: Win% giảm ${lost}%; nước đi có thể treo quân hoặc làm đảo ngược cục diện.`;
    default: return `Duy trì vị thế tương đương với lựa chọn của Stockfish; Win% giảm ${lost}%.`;
  }
}

/** Quality colors are bright for dark surfaces; light themes darken them (see --quality-text in index.css). */
function textColor(color?: string) {
  return color ? `color-mix(in srgb, ${color} var(--quality-text, 100%), #000)` : undefined;
}
