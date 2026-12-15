import { canDragWith, useBoardPrefs } from '../lib/boardPrefs';
import { playMoveSound, playSound } from '../lib/sound';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ResizableBoard from '../components/chess/ResizableBoard';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { ArrowLeft, Bot, Home } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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

  const moves = game?.moves ?? [];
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
    api.post('/api/games/analyze-position', { fen: freeFen, depth: 14 })
      .then((response) => {
        if (!cancelled) setFreeAnalysis(response.data.data);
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
  // Lichess-style: a sound for each step through the game (forward = that move's sound).
  const previousPly = useRef(plyIndex);
  useEffect(() => {
    const step = plyIndex - previousPly.current;
    previousPly.current = plyIndex;
    if (Math.abs(step) !== 1) return;
    if (step > 0 && currentMove) playMoveSound(currentMove.notation);
    else playSound('move');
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
  // After checkmate show the result (like Chess.com) instead of "M1".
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

  const chartData = useMemo(() => {
    if (!game?.statistics) return [];
    return [
      { name: 'Book', keys: ['Book'], fill: '#38bdf8' },
      { name: 'Thiên tài', keys: ['Brilliant'], fill: '#26c2a3' },
      { name: 'Tuyệt vời', keys: ['Great'], fill: '#3b82f6' },
      { name: 'Tốt nhất', keys: ['Best'], fill: '#6aaa64' },
      { name: 'Xuất sắc', keys: ['Excellent'], fill: '#95bb4a' },
      { name: 'Tốt', keys: ['Good'], fill: '#b4c45a' },
      { name: 'Thiếu chính xác', keys: ['Inaccuracy', 'Miss'], fill: '#f6c431' },
      { name: 'Sai lầm', keys: ['Mistake'], fill: '#fb923c' },
      { name: 'Nghiêm trọng', keys: ['Blunder'], fill: '#ef4444' },
    ].map((item) => ({
      name: item.name,
      fill: item.fill,
      count: game.moves.filter((move) => item.keys.includes(move.analysis?.moveQuality || '')).length,
    }));
  }, [game]);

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

  return (
    <div className="ui-fade-in flex flex-col">
      <header className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#232323] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-bg-panel-light hover:bg-border-dark text-white text-sm font-bold transition-all border border-border-dark cursor-pointer shadow-sm hover:scale-[1.02]"
            title="Quay lại màn hình trước"
          >
            <span>←</span>
            <span className="hidden sm:inline">Quay lại</span>
          </button>
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-bg-panel-light hover:bg-border-dark text-gray-300 hover:text-white text-sm font-semibold transition-all border border-border-dark cursor-pointer shadow-sm"
            title="Trở về Dashboard"
          >
            <Home size={15}/>
            <span className="hidden xl:inline">Dashboard</span>
          </button>
          <div className="h-6 w-px bg-border-dark mx-1 hidden sm:block" />
          <div className="text-white font-bold text-lg m-0 flex items-center gap-2">
            <span>Game Review</span>
            <span className="text-gray-400 font-normal text-sm">{game.result}</span>
          </div>
          <div className="min-w-0 truncate rounded-lg border border-border-dark bg-bg-panel-light px-3 py-1.5 text-xs" title={opening}>
            <span className="text-gray-500">Khai cuộc: </span>
            <span className="font-semibold text-white">{opening}</span>
          </div>
          <div className="hidden 2xl:flex rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs items-center gap-1.5">
            <Bot size={14} className="text-gray-400"/><span className="text-gray-400">Engine:</span>
            <span className="font-bold text-sky-300">
              {game.engineSource === 'online'
                ? 'Lichess Cloud Evaluation (Online)'
                : 'Stockfish 18 Native · AVX-VNNI (Offline)'}
            </span>
          </div>
        </div>
        <div className="hidden shrink-0 text-xs text-gray-400 font-medium 2xl:block">
          Phím ← → để lật nước • Xanh lá: nước đi • Xanh dương: gợi ý engine
        </div>
      </header>

      <main className="flex w-full flex-1 flex-wrap items-start justify-center gap-5">
        {/* Left: players + board + controls */}
        <section className="flex w-max min-w-0 max-w-full flex-col gap-4">
          {/* Board + eval bar */}
          <div className="bg-bg-panel border border-border-dark rounded-xl p-3">
            <div className="flex gap-3 items-stretch justify-center">
              {/* Eval bar */}
              <div
                className="w-7 sm:w-8 rounded-md overflow-hidden flex flex-col border border-border-dark relative shrink-0"
                title={`Eval: ${evalText} (góc nhìn Trắng)`}
              >
                <div
                  className="bg-zinc-900 transition-all duration-300"
                  style={{ height: `${100 - barPercent}%` }}
                />
                <div
                  className="bg-white transition-all duration-300 flex-1"
                  style={{ height: `${barPercent}%` }}
                />
                <div className="absolute inset-x-0 bottom-1 text-center text-[9px] font-bold text-zinc-800 drop-shadow">
                  {evalText}
                </div>
              </div>

              <ResizableBoard
                storageId="analysis"
                reserveWidth={84}
                reserveBelow={44}
                overlay={<>{(showExplanation || showBestMove) && (
                  <button
                    type="button"
                    onClick={returnToGamePosition}
                    className="absolute left-3 top-3 z-20 flex items-center gap-2 rounded-lg border border-white/15 bg-[#181818]/95 px-3 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur transition hover:bg-[#2b2b2b] cursor-pointer"
                    title="Trở lại vị trí sau nước đi đang xem"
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
                    boardOrientation: boardOrientation,
                    animationDurationInMs: 180,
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
                    boardStyle: {
                      width: '100%',
                      height: 'auto',
                      aspectRatio: '1 / 1',
                      gap: 0,
                      alignContent: 'start',
                      borderRadius: '4px',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
                    },
                    darkSquareStyle: { backgroundColor: '#769656' },
                    lightSquareStyle: { backgroundColor: '#eeeed2' },
                  }}
                />
              </ResizableBoard>
            </div>

            {freeMode && (
              <div className="mx-auto mt-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs">
                <span className="text-sky-200">Phân tích tự do · {freeLoading ? 'Stockfish đang tính…' : stockfishOn && freeAnalysis ? `Gợi ý: ${freeAnalysis.bestMove}` : 'Stockfish đang tắt'}</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setStockfishOn((value) => !value)} className="rounded bg-bg-panel-light px-2.5 py-1.5 font-semibold text-white cursor-pointer">
                    Stockfish 18: {stockfishOn ? 'Bật' : 'Tắt'}
                  </button>
                  <button type="button" onClick={() => { setFreeMode(false); setFreeAnalysis(null); }} className="rounded bg-white/10 px-2.5 py-1.5 font-semibold text-white cursor-pointer">
                    ← Trở về ván đấu
                  </button>
                </div>
              </div>
            )}

            <div className="mx-auto w-full pl-0 sm:pl-11">
              <CapturedPiecesPanel captured={captured} />
            </div>

            <div className="flex flex-wrap gap-2 mt-3 justify-center">
              <NavBtn
                title="Đầu ván"
                onClick={() => {
                  setAutoPlay(false);
                  if (showExplanation) { setExplanationAuto(false); setExplanationStep(0); } else if (freeMode) { setFreeHistoryIndex(0); if(freeHistory[0])setFreeFen(freeHistory[0]); } else setPlyIndex(0);
                }}
              >
                ⏮
              </NavBtn>
              <NavBtn
                title="Nước trước"
                onClick={() => {
                  setAutoPlay(false);
                  if (showExplanation) { setExplanationAuto(false); setExplanationStep(step=>Math.max(0,step-1)); } else if (freeMode) { const next=Math.max(0,freeHistoryIndex-1); setFreeHistoryIndex(next); if(freeHistory[next])setFreeFen(freeHistory[next]); } else setPlyIndex((p) => Math.max(0, p - 1));
                }}
              >
                ◀
              </NavBtn>
              <button
                onClick={() => showExplanation ? setExplanationAuto(v => !v) : setAutoPlay((v) => !v)}
                className="px-4 py-2 bg-brand-primary hover:bg-brand-primary-hover text-bg-dark font-bold rounded transition-colors cursor-pointer text-sm"
              >
                {autoPlay ? '⏸ Dừng' : '▶ Auto'}
              </button>
              <NavBtn
                title="Nước tiếp"
                onClick={() => {
                  setAutoPlay(false);
                  if (showExplanation) { setExplanationAuto(false); setExplanationStep(step=>Math.min(explanationLine.length,step+1)); } else if (freeMode) { const next=Math.min(freeHistory.length-1,freeHistoryIndex+1); setFreeHistoryIndex(next); if(freeHistory[next])setFreeFen(freeHistory[next]); } else setPlyIndex((p) => Math.min(maxPly, p + 1));
                }}
              >
                ▶
              </NavBtn>
              <NavBtn
                title="Cuối ván"
                onClick={() => {
                  setAutoPlay(false);
                  if (showExplanation) { setExplanationAuto(false); setExplanationStep(explanationLine.length); } else if (freeMode) { const last=freeHistory.length-1; setFreeHistoryIndex(last); if(freeHistory[last])setFreeFen(freeHistory[last]); } else setPlyIndex(maxPly);
                }}
              >
                ⏭
              </NavBtn>
              <button
                type="button"
                onClick={() => setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
                className="px-3 py-2 bg-bg-panel-light hover:bg-border-dark text-white font-bold rounded transition-colors cursor-pointer text-xs border border-border-dark flex items-center gap-1"
                title="Xoay bàn cờ xem bên quân đen hoặc trắng"
              >
                🔄 Xoay bàn ({boardOrientation === 'white' ? 'Trắng' : 'Đen'})
              </button>
            </div>
            <p className="text-center text-xs text-gray-500 mt-2">
              Ply {plyIndex}/{maxPly}
              {currentMove ? ` · ${currentMove.moveNumber}. ${currentMove.color === 'b' ? '...' : ''}${currentMove.notation}` : ' · Start'}
            </p>
          </div>
        </section>

        {/* Right panel */}
        <section className="flex min-w-[300px] max-w-[520px] flex-1 flex-col gap-4">
          {/* Accuracy cards — both players like Chess.com */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-bg-panel border border-border-dark rounded-xl px-3 py-2.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-white text-black flex items-center justify-center font-bold text-lg">
                ♔
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-white font-semibold truncate flex items-center gap-1.5">
                  <span>{game.white}</span>
                  {game.whiteElo && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-white/10 text-gray-300 font-mono font-normal">
                      ({game.whiteElo})
                    </span>
                  )}
                </div>
                <div className="text-xs text-gray-400">Trắng</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wide text-gray-500">Accuracy</div>
                <div className="text-2xl font-bold text-brand-primary leading-none">
                  {whiteAcc != null ? whiteAcc.toFixed(1) : '—'}
                  <span className="text-sm">%</span>
                </div>
                {game.statistics?.whiteAvgCentipawnLoss != null && (
                  <div className="text-[10px] text-gray-500 mt-1">
                    ACPL {game.statistics.whiteAvgCentipawnLoss.toFixed(0)}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-bg-panel border border-border-dark rounded-xl px-3 py-2.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-zinc-900 text-white border border-border-dark flex items-center justify-center font-bold text-lg">
                ♚
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-white font-semibold truncate flex items-center gap-1.5">
                  <span>{game.black}</span>
                  {game.blackElo && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-white/10 text-gray-300 font-mono font-normal">
                      ({game.blackElo})
                    </span>
                  )}
                </div>
                <div className="text-xs text-gray-400">Đen</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wide text-gray-500">Accuracy</div>
                <div className="text-2xl font-bold text-sky-300 leading-none">
                  {blackAcc != null ? blackAcc.toFixed(1) : '—'}
                  <span className="text-sm">%</span>
                </div>
                {game.statistics?.blackAvgCentipawnLoss != null && (
                  <div className="text-[10px] text-gray-500 mt-1">
                    ACPL {game.statistics.blackAvgCentipawnLoss.toFixed(0)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Move classification */}
          <div key={currentMove?.id || 'start'} data-review-quality className={`ui-surface-enter rounded-xl border p-4 ${qMeta.bgClass} ${qMeta.borderClass}`}>
            <div className="text-xs text-gray-400 mb-1">Nước đi hiện tại</div>
            {currentMove ? (
              <>
                <div className="border-b border-white/10 pb-2 mb-3">
                  <div className={`text-lg font-bold ${qMeta.textClass}`}>
                    {currentMove.moveNumber}. {currentMove.notation} - {qMeta.label}
                  </div>
                </div>
                <div className="space-y-3 text-sm leading-6 text-gray-200">
                  <div>
                    <span className="font-semibold text-gray-400">Sự thay đổi thế trận: </span>
                    <span className="font-mono font-bold text-white">
                      {formatStoredEval(currentMove.analysis?.evalBeforeType, currentMove.analysis?.evalBeforeScore)} ➔ {evalText}
                    </span>
                    <span className="text-gray-400 text-xs ml-1">
                      (Win%: {currentMove.analysis?.winChanceBefore ?? '—'}% ➔ {currentMove.analysis?.winChanceAfter ?? '—'}%)
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-gray-400">Phân tích thuật toán: </span>
                    <span>{cleanClassificationReason(currentMove)}</span>
                  </div>
                  {currentMove.analysis?.suggestionMove && (
                    <div className="rounded-lg bg-blue-500/10 border border-blue-500/30 p-2.5">
                      <span className="font-semibold text-sky-300">Biến thế tối ưu (Nếu đi sai): </span>
                      <span className="font-bold text-white">{currentMove.analysis.suggestionMove}</span>
                      <span className="text-xs text-gray-300 block mt-0.5">Lựa chọn số 1 của Stockfish giúp duy trì lợi thế vị thế.</span>
                    </div>
                  )}
                </div>

                {currentMove.analysis?.bestMoveUci && (
                  <button
                    type="button"
                    onClick={() => setShowBestMove((visible) => !visible)}
                    data-best-move-button
                    data-active={showBestMove ? 'true' : 'false'}
                    className={`mt-3 w-full rounded-lg px-4 py-2 text-sm font-bold cursor-pointer ${
                      showBestMove
                        ? 'bg-blue-500 text-white'
                        : 'bg-blue-500/15 text-blue-200 ring-1 ring-blue-500/30 hover:bg-blue-500/25'
                    }`}
                  >
                    {showBestMove ? 'Ẩn nước đi tốt nhất' : 'Hiện nước đi tốt nhất'}
                  </button>
                )}

                {(currentMove.analysis?.moveQuality === 'Blunder' ||
                  currentMove.analysis?.moveQuality === 'Mistake' ||
                  currentMove.analysis?.moveQuality === 'Miss' ||
                  currentMove.analysis?.moveQuality === 'Inaccuracy' ||
                  currentMove.analysis?.moveQuality === 'Brilliant' ||
                  currentMove.analysis?.moveQuality === 'Great' ||
                  currentMove.analysis?.moveQuality === 'Best') && (
                  <button
                    type="button"
                    onClick={() => {
                      setAutoPlay(false);
                      setExplanationStep(0);
                      setExplanationAuto(true);
                      setShowExplanation(true);
                    }}
                    className="mt-3 w-full rounded-lg bg-white/10 px-4 py-2.5 text-sm font-bold text-white ring-1 ring-white/15 hover:bg-white/15 cursor-pointer"
                  >
                    Giải thích chi tiết chiến thuật (Tại sao?)
                  </button>
                )}
              </>
            ) : (
              <div className="text-white font-semibold">Vị trí ban đầu — bắt đầu lật nước để review</div>
            )}
          </div>

          <MoveDefinitions />

          {/* Quality breakdown */}
          {chartData.length > 0 && (
            <div data-review-chart className="bg-bg-panel border border-border-dark rounded-xl p-4">
              <h3 className="text-sm font-bold text-white mb-3 m-0">Phân loại nước đi (cả ván)</h3>
              <div className="h-36">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#403e3a" />
                    <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fill: '#9ca3af', fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        background: '#312e2b',
                        border: '1px solid #403e3a',
                        borderRadius: 8,
                      }}
                    />
                    <Bar dataKey="count" fill="#81b64c" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {chartData.map((c) => (
                  <span
                    key={c.name}
                    className="text-[11px] px-2 py-0.5 rounded-full bg-bg-panel-light text-gray-300 border border-border-dark"
                  >
                    <span
                      className="inline-block w-2 h-2 rounded-full mr-1"
                      style={{ background: c.fill }}
                    />
                    {c.name}: {c.count}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Move list */}
          <div className="bg-bg-panel border border-border-dark rounded-xl p-4 flex-1 min-h-[280px]">
            <h3 className="text-sm font-bold text-white mb-3 m-0">Danh sách nước đi</h3>
            <div className="bg-bg-panel-light rounded-lg border border-border-dark max-h-[360px] overflow-y-auto p-1">
              <table className="w-full text-sm text-left">
                <thead className="sticky top-0 bg-bg-panel-light">
                  <tr className="text-gray-500 border-b border-border-dark text-xs">
                    <th className="py-2 px-2 w-10">#</th>
                    <th className="py-2 px-1">Trắng</th>
                    <th className="py-2 px-1">Đen</th>
                  </tr>
                </thead>
                <tbody>
                  {moveRows.map((row) => (
                    <tr key={row.number} className="border-b border-border-dark/40">
                      <td className="py-1.5 px-2 text-gray-500 text-xs">{row.number}.</td>
                      <MoveCell
                        move={row.white}
                        active={!!row.white && plyIndex === row.white.ply}
                        onClick={() => row.white && setPlyIndex(row.white.ply)}
                      />
                      <MoveCell
                        move={row.black}
                        active={!!row.black && plyIndex === row.black.ply}
                        onClick={() => row.black && setPlyIndex(row.black.ply)}
                      />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function NavBtn({
  children,
  onClick,
  title,
}: {
  children: ReactNode;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="px-4 py-2 bg-bg-panel-light hover:bg-border-dark text-white font-bold rounded transition-colors cursor-pointer text-sm"
    >
      {children}
    </button>
  );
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

function CapturedPiecesPanel({ captured }: { captured: CapturedState }) {
  const difference = captured.whiteMaterial - captured.blackMaterial;
  const renderPieces = (pieces: PieceType[], color: 'w' | 'b') => {
    const order: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
    const groups = order.map((piece) => ({ piece, count: pieces.filter((item) => item === piece).length }))
      .filter((group) => group.count > 0);
    return groups.length ? groups.map(({ piece, count }) => (
      <span key={piece} className="mr-3 inline-flex items-center gap-0.5 text-xl leading-none" title={`${count} ${piece}`}>
        <span>{PIECE_GLYPHS[color][piece]}</span>
        {count > 1 && <span className="text-xs font-bold text-gray-400">×{count}</span>}
      </span>
    )) : <span className="text-xs text-gray-600">Chưa ăn quân</span>;
  };

  return (
    <div className="mt-3 grid gap-2 rounded-xl border border-border-dark bg-bg-dark/55 p-3 text-sm">
      <div className="flex min-h-8 items-center gap-2">
        <span className="w-24 shrink-0 font-semibold text-white">Trắng đã ăn</span>
        <div className="flex flex-1 flex-wrap items-center">{renderPieces(captured.byWhite, 'b')}</div>
        {difference > 0 && <span className="font-bold text-brand-primary">+{difference}</span>}
      </div>
      <div className="flex min-h-8 items-center gap-2 border-t border-border-dark/60 pt-2">
        <span className="w-24 shrink-0 font-semibold text-gray-300">Đen đã ăn</span>
        <div className="flex flex-1 flex-wrap items-center">{renderPieces(captured.byBlack, 'w')}</div>
        {difference < 0 && <span className="font-bold text-sky-300">+{Math.abs(difference)}</span>}
      </div>
    </div>
  );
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

function MoveDefinitions() {
  return (
    <details className="group rounded-xl border border-border-dark bg-bg-panel p-4">
      <summary className="cursor-pointer list-none text-sm font-bold text-white flex items-center justify-between">
        <span>📖 Ghi chú cách phân loại nước đi (Chess.com)</span>
        <span className="text-gray-500 group-open:rotate-180 transition-transform">⌄</span>
      </summary>
      <div className="mt-3 grid gap-2">
        {MOVE_DEFINITIONS.map(([name, description]) => (
          <div key={name} className="rounded-lg border border-border-dark/70 bg-bg-dark/35 p-2.5">
            <div className="text-xs font-bold text-white">{name}</div>
            <p className="mt-1 text-xs leading-5 text-gray-400">{description}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] leading-5 text-gray-500">
        Công thức tính Win%: <code className="text-gray-300">Win% = 1 / (1 + 10^(-Eval/4)) * 100%</code>. Các nhãn do ứng dụng tự động phân loại dựa trên sự sụt giảm Win% của Stockfish.
      </p>
    </details>
  );
}

function MoveCell({
  move,
  active,
  onClick,
}: {
  move?: MoveData;
  active: boolean;
  onClick: () => void;
}) {
  if (!move) return <td className="py-1.5 px-1" />;
  const meta = qualityMeta(move.analysis?.moveQuality);
  return (
    <td className="py-1 px-1">
      <button
        type="button"
        onClick={onClick}
        className={`w-full text-left px-2 py-1 rounded cursor-pointer transition-colors flex items-center gap-1.5 ${
          active ? 'bg-brand-primary/25 ring-1 ring-brand-primary/50' : 'hover:bg-border-dark/60'
        }`}
      >
        <span
          className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
          style={{ background: meta.dot }}
          title={meta.label}
        />
        <span className={`font-medium ${active ? 'text-brand-primary' : 'text-gray-200'}`}>
          {move.notation}
        </span>
      </button>
    </td>
  );
}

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
