import { BOARD_SQUARE_STYLES } from '../lib/boardThemes';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Chess, type Square } from 'chess.js';
import { Chessboard, defaultPieces, type Arrow } from 'react-chessboard';
import ResizableBoard from '../components/chess/ResizableBoard';
import { Bot, Brain, Camera, Circle, Clipboard, Users } from 'lucide-react';
import PromotionPicker from '../components/chess/PromotionPicker';
import { api, getErrorMessage } from '../lib/api';
import { requiresPromotion, type PendingPromotion, type PromotionPiece } from '../lib/promotion';
import { useEngine } from '../context/EngineContext';
import { canClickWith, canDragWith, premoveLimit, useBoardPrefs } from '../lib/boardPrefs';
import { addMoveHints, PREMOVE_STYLE, SELECTED_STYLE } from '../lib/moveHints';
import { addPremove, applyPremoves, boardFromFen, MAX_PREMOVES, premoveDestinations, resolvePremove, toPositionObject, touchesPremove, type Premove } from '../lib/premove';
import { endedByMate, playMoveSound, playSound, type MoveSide } from '../lib/sound';
import { useKingWarning } from '../lib/kingWarning';
import { analyzeInBrowser, preloadBrowserEngine, stopBrowserEngine, type EngineScore } from '../lib/browserEngine';
import { analyzeGame } from '../lib/gameAnalysis';
import { predictFenWithProgress, useRecognitionProgress } from '../lib/boardRecognition';

type Mode = 'computer' | 'practice' | 'two-player';

interface PositionAnalysis {
  bestMoveUci: string;
  bestMove: string;
  depth: number;
  /** Score normalized to White's perspective (+ favours White, - favours Black). */
  score?: EngineScore;
}

/** A newer position replaced this request: not an error, and no reason to ask the server. */
const isSuperseded = (error: unknown) => error instanceof Error && error.message === 'superseded';

interface TimelineMove {
  uci: string;
  san: string;
  /** Engine evaluation (White's perspective) of the position right after this move. */
  score?: EngineScore;
}

function toWhiteScore(fen: string, score?: EngineScore | null): EngineScore | undefined {
  if (!score) return undefined;
  const isBlack = fen.split(' ')[1] === 'b';
  return { type: score.type, value: isBlack ? -score.value : score.value };
}

function formatScoreShort(score?: EngineScore | null): string {
  if (!score) return '0.0';
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    return score.value > 0 ? `M${score.value}` : `-M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

function scoreToBarPercent(score?: EngineScore | null): number {
  if (!score) return 50;
  if (score.type === 'mate') return score.value > 0 ? 97 : 3;
  const p = 1 / (1 + Math.exp(-score.value / 280));
  return Math.max(3, Math.min(97, p * 100));
}

const BOT_LEVELS = [
  { id: 'beginner', name: 'Người mới · 800', skillLevel: 0, depth: 6, noise: 0.55 },
  { id: 'easy', name: 'Dễ · 1000', skillLevel: 4, depth: 8, noise: 0.30 },
  { id: 'medium', name: 'Trung bình · 1200', skillLevel: 8, depth: 10, noise: 0.15 },
  { id: 'advanced', name: 'Nâng cao · 1500', skillLevel: 14, depth: 14, noise: 0.05 },
  { id: 'stockfish', name: 'Stockfish 19 · mạnh nhất ~3000+', skillLevel: 20, depth: 18, noise: 0 },
] as const;

/** Castling rights a set-up position can have: king and rook still on their home squares. */
function autoCastling(placement: string): string {
  const rows = expandPlacement(placement);
  if (!rows) return '-';
  const at = (square: string) => rows[8 - Number(square[1])]?.['abcdefgh'.indexOf(square[0])];
  let rights = '';
  if (at('e1') === 'K') { if (at('h1') === 'R') rights += 'K'; if (at('a1') === 'R') rights += 'Q'; }
  if (at('e8') === 'k') { if (at('h8') === 'r') rights += 'k'; if (at('a8') === 'r') rights += 'q'; }
  return rights || '-';
}

/**
 * onlineSetup: the board editor used to build a custom start position for an
 * online invite ("Tùy chọn bàn cờ"); finishing it goes back to the lobby.
 */
export default function PlayChess({ initialRecognitionMode = false, onlineSetup = false }: { initialRecognitionMode?: boolean; onlineSetup?: boolean }) {
  const navigate = useNavigate();
  const { engineSource, setEngineSource } = useEngine();
  const { mode: rawMode } = useParams();
  const mode: Mode = rawMode === 'computer' ? 'computer' : rawMode === 'two-player' ? 'two-player' : 'practice';
  const chessRef = useRef(new Chess());
  const requestId = useRef(0);
  const workspace = initialRecognitionMode ? 'recognition' : mode;
  const previousModeRef = useRef<string>(workspace);
  const timelineRef = useRef<TimelineMove[]>([]);
  const timelineIndexRef = useRef(0);
  const [fen, setFen] = useState(chessRef.current.fen());
  const [status, setStatus] = useState('Trắng đi');
  /** The computer is choosing its move (vs computer): the player waits. */
  const [thinking, setThinking] = useState(false);
  /** A hint is being computed (practice): the player can keep moving meanwhile. */
  const [hintLoading, setHintLoading] = useState(false);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [stockfishOn, setStockfishOn] = useState(true);
  const [analysis, setAnalysis] = useState<PositionAnalysis | null>(null);
  const [botLevel, setBotLevel] = useState('stockfish');
  /** Recognition: study the position freely, or play it out against Stockfish. */
  const [recognitionPlay, setRecognitionPlay] = useState<'study' | 'computer'>('study');
  /** The side the player takes against the computer (White in the normal vs-computer page). */
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  /** Against the computer: Stockfish answers by itself; off lets the player move both sides. */
  const [autoReply, setAutoReply] = useState(true);
  const vsComputer = mode === 'computer' || (initialRecognitionMode && recognitionPlay === 'computer');
  const computerColor: 'w' | 'b' = playerColor === 'w' ? 'b' : 'w';
  const computerActive = vsComputer && autoReply;
  const [timeline, setTimeline] = useState<TimelineMove[]>([]);
  const [timelineIndex, setTimelineIndex] = useState(0);
  const [setupMode, setSetupMode] = useState(initialRecognitionMode || onlineSetup);
  const [setupFen, setSetupFen] = useState(() => (onlineSetup && sessionStorage.getItem('onlineCustomFen')) || chessRef.current.fen());
  const [setupTurn, setSetupTurn] = useState<'w' | 'b'>('w');
  const [showTurnPicker, setShowTurnPicker] = useState(false);
  const [selectedSetupPiece, setSelectedSetupPiece] = useState<{ color: 'w'|'b'; type: 'k'|'q'|'r'|'b'|'n'|'p' } | null>(null);
  const [draggedSetupSquare, setDraggedSetupSquare] = useState<string | null>(null);
  const [setupCastling] = useState({ K: true, Q: true, k: true, q: true });
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');
  const [autoFlip, setAutoFlip] = useState(true);
  const [setupBoardOrientation, setSetupBoardOrientation] = useState<'white' | 'black'>('white');
  const [imageOrientation, setImageOrientation] = useState<'auto' | 'white' | 'black'>('auto');
  const [analyzingGame, setAnalyzingGame] = useState(false);
  const [inputFen, setInputFen] = useState('');
  const [predictingFen, setPredictingFen] = useState(false);
  const recognitionProgress = useRecognitionProgress();
  const [fenMessage, setFenMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const initialFenRef = useRef(chessRef.current.fen());
  const boardPrefs = useBoardPrefs();
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [premoves, setPremoves] = useState<Premove[]>([]);
  // Vs computer the player is White: while Stockfish (Black) is to move, moves are queued as premoves.
  const premoveMode = computerActive && !setupMode && !pendingPromotion && boardPrefs.premove && fen.split(' ')[1] === computerColor && !chessRef.current.isGameOver();
  // Turning premove off in Settings drops whatever is queued.
  useEffect(() => { if (!boardPrefs.premove) setPremoves([]); }, [boardPrefs.premove]);
  const virtualBoard = useMemo(() => applyPremoves(boardFromFen(fen), premoves), [fen, premoves]);
  const kingWarning = useKingWarning();
  const queuePremove = (from: string, to: string) => {
    if (!premoveMode) return false;
    const queue = addPremove(premoves, boardFromFen(fen), from, to, playerColor, premoveLimit(boardPrefs, MAX_PREMOVES));
    if (!queue) return false;
    setPremoves(queue);
    setSelectedSquare(null);
    playSound('premove');
    return true;
  };
  const cancelPremoves = () => { setPremoves([]); setSelectedSquare(null); };

  const updatePosition = () => {
    const chess = chessRef.current;
    setFen(chess.fen());
    const ending = getGameEnding(chess);
    setStatus(ending || (chess.turn() === 'w' ? 'Trắng đi' : 'Đen đi'));
    return ending;
  };

  const commitMove = (move: { from: string; to: string; promotion?: string; san: string }, side: MoveSide = 'self') => {
    const entry: TimelineMove = { uci: `${move.from}${move.to}${move.promotion || ''}`, san: move.san };
    playMoveSound(move.san, side);
    setSelectedSquare(null);
    const next = [...timelineRef.current.slice(0, timelineIndexRef.current), entry];
    timelineRef.current = next;
    timelineIndexRef.current = next.length;
    setTimeline(next);
    setTimelineIndex(next.length);
  };

  const restoreTimeline = (nextIndex: number) => {
    if (pendingPromotion) return;
    const bounded = Math.max(0, Math.min(timelineRef.current.length, nextIndex));
    const chess = new Chess(initialFenRef.current);
    for (const item of timelineRef.current.slice(0, bounded)) {
      const promotion = item.uci[4];
      chess.move({
        from: item.uci.slice(0, 2),
        to: item.uci.slice(2, 4),
        ...(promotion ? { promotion } : {}),
      });
    }
    requestId.current += 1;
    setPremoves([]);
    chessRef.current = chess;
    timelineIndexRef.current = bounded;
    setTimelineIndex(bounded);
    setAnalysis(null);
    setThinking(false);
    setHintLoading(false);
    updatePosition();
    if (mode === 'two-player' && autoFlip) {
      setBoardOrientation(chess.turn() === 'w' ? 'white' : 'black');
    }
  };

  useEffect(() => {
    if (setupMode || pendingPromotion || mode !== 'practice' || vsComputer || !stockfishOn || chessRef.current.isGameOver()) {
      setAnalysis(null);
      setHintLoading(false);
      return;
    }
    const id = ++requestId.current;
    setHintLoading(true);
    setAnalysis(null);
    // Stockfish on this device first (instant, no network); the server only if it cannot start.
    const local = () => analyzeInBrowser(fen, { depth: 18, movetime: 1500 })
      .then((res) => ({ bestMoveUci: res.bestMoveUci, bestMove: res.bestMove, depth: res.depth, score: toWhiteScore(fen, res.score) }))
      .catch((error) => {
        if (isSuperseded(error)) throw error;
        return api.post('/api/games/analyze-position', { fen, depth: 14 }).then((r) => {
          const d = r.data.data;
          return { bestMoveUci: d.bestMoveUci, bestMove: d.bestMove, depth: d.depth, score: toWhiteScore(fen, d.score) };
        });
      });
    // Lichess Cloud only knows common positions: fall back to Stockfish when it has nothing.
    const request = engineSource === 'online' ? analyzeOnline(fen).catch(local) : local();
    const plyForEval = timelineIndexRef.current;
    request
      .then((data) => {
        if (id !== requestId.current) return;
        setAnalysis(data);
        if (data.score && plyForEval > 0 && timelineRef.current[plyForEval - 1]) {
          const updated = timelineRef.current.map((item, idx) =>
            idx === plyForEval - 1 ? { ...item, score: data.score } : item
          );
          timelineRef.current = updated;
          setTimeline(updated);
        }
      })
      .catch(() => { if (id === requestId.current) setAnalysis(null); })
      .finally(() => { if (id === requestId.current) setHintLoading(false); });
  }, [fen, mode, stockfishOn, engineSource, pendingPromotion, setupMode, vsComputer]);

  // Computer switched on (or the player changed sides) while it is its turn: let it move.
  useEffect(() => {
    const chess = chessRef.current;
    if (!computerActive || setupMode || thinking || pendingPromotion || chess.isGameOver() || chess.turn() !== computerColor) return;
    void askComputerToMove(chess.fen());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computerActive, computerColor, setupMode]);

  // Warm the on-device engine up front; stop its search when leaving the page.
  useEffect(() => {
    preloadBrowserEngine();
    return () => stopBrowserEngine();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      event.preventDefault();
      if (thinking || pendingPromotion) return;
      restoreTimeline(timelineIndexRef.current + (event.key === 'ArrowLeft' ? -1 : 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [thinking, pendingPromotion]);

  const askComputerToMove = async (positionFen: string, attempt = 0): Promise<void> => {
    setThinking(true);
    let retrying = false;
    try {
      const level = BOT_LEVELS.find((item) => item.id === botLevel) || BOT_LEVELS[4];
      const server = async () => (await api.post('/api/games/analyze-position', {
        fen: positionFen,
        depth: level.depth,
        skillLevel: level.skillLevel,
        noise: level.noise,
      })).data.data;
      // Stockfish on this device; the server only when the browser engine cannot start.
      const local = () => analyzeInBrowser(positionFen, {
        depth: level.depth,
        movetime: level.id === 'stockfish' ? 2000 : 800,
        skillLevel: level.skillLevel,
        noise: level.noise,
      }).catch((error) => { if (isSuperseded(error)) throw error; return server(); });
      // Lichess Cloud has evaluations only for well-known positions (mostly openings) and always
      // plays at full strength. Use it for the strongest level while it has data, otherwise our
      // Stockfish — before, a position Cloud did not know left the computer stuck without a move.
      const responseData = engineSource === 'online' && level.id === 'stockfish'
        ? await analyzeOnline(positionFen).catch(local)
        : await local();
      const uci = responseData.bestMoveUci as string;
      if (!uci || chessRef.current.fen() !== positionFen) return;
      const move = chessRef.current.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
      if (move) commitMove(move, 'opponent');
      if (updatePosition() && !endedByMate(move?.san)) window.setTimeout(() => playSound('end'), 250);
    } catch (error) {
      // A newer position took over: nothing to do. Otherwise (network hiccup, engine busy)
      // try again a couple of times instead of freezing.
      if (isSuperseded(error)) return;
      if (attempt < 2 && chessRef.current.fen() === positionFen) {
        retrying = true;
        window.setTimeout(() => void askComputerToMove(positionFen, attempt + 1), 1200 * (attempt + 1));
      } else if (chessRef.current.fen() === positionFen) {
        setStatus('Máy chưa trả lời được — bấm "Máy đi tiếp" để thử lại.');
      }
    } finally {
      if (!retrying) setThinking(false);
    }
  };

  // Drops go through a ref: the board keeps the handler from drag start, which would treat a
  // piece held while the engine moves as a premove instead of a normal move.
  const dropRef = useRef<(args: { sourceSquare: string; targetSquare: string | null }) => boolean>(() => false);
  const onPieceDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    const chess = chessRef.current;
    if (targetSquare && premoveMode) return queuePremove(sourceSquare, targetSquare);
    if (!targetSquare || chess.isGameOver() || thinking || pendingPromotion) return false;
    if (computerActive && chess.turn() !== playerColor) return false;
    try {
      const piece = chess.get(sourceSquare as Square);
      if (requiresPromotion(piece, targetSquare)) {
        const isLegal = chess.moves({ square: sourceSquare as Square, verbose: true })
          .some((candidate) => candidate.to === targetSquare && Boolean(candidate.promotion));
        if (!isLegal) return false;
        requestId.current += 1;
        setThinking(false);
        setAnalysis(null);
        setPendingPromotion({ from: sourceSquare, to: targetSquare, color: piece.color });
        setStatus('Chọn quân phong cấp để hoàn tất nước đi');
        return true;
      }

      if (!chess.moves({ square: sourceSquare as Square, verbose: true }).some((m) => m.to === targetSquare)) {
        // Ignored a check (or moved a pinned piece): flash the king red three times.
        kingWarning.check(chess.fen(), sourceSquare, targetSquare);
        return false;
      }
      const move = chess.move({ from: sourceSquare, to: targetSquare });
      if (!move) return false;
      finishPlayerMove(move);
      return true;
    } catch {
      return false;
    }
  };

  /** The side the user may move right now (vs computer: only White). */
  const canMovePieceOn = (square: string) => {
    const chess = chessRef.current;
    if (premoveMode) return virtualBoard[square]?.color === playerColor;
    if (setupMode || chess.isGameOver() || thinking || pendingPromotion) return false;
    const piece = chess.get(square as Square);
    if (!piece || piece.color !== chess.turn()) return false;
    return !(computerActive && piece.color !== playerColor);
  };

  // Click-to-move (Classic): click a piece to see its moves, click a dot to play.
  const onPlaySquareClick = ({ square }: { square: string }) => {
    if (!canClickWith(boardPrefs.moveMode)) return;
    if (premoveMode && selectedSquare && selectedSquare !== square && queuePremove(selectedSquare, square)) return;
    // Phones: tap an empty square or a premoved piece to cancel the premoves.
    if (premoveMode && premoves.length && !selectedSquare && (virtualBoard[square]?.color !== playerColor || touchesPremove(premoves, square))) { cancelPremoves(); return; }
    if (selectedSquare && selectedSquare !== square) {
      const legal = chessRef.current.moves({ square: selectedSquare as Square, verbose: true }).some((move) => move.to === square);
      if (legal) {
        const from = selectedSquare;
        setSelectedSquare(null);
        onPieceDrop({ sourceSquare: from, targetSquare: square });
        return;
      }
      if (!premoveMode && canMovePieceOn(selectedSquare) && kingWarning.check(chessRef.current.fen(), selectedSquare, square)) {
        setSelectedSquare(null);
        return;
      }
    }
    setSelectedSquare(selectedSquare !== square && canMovePieceOn(square) ? square : null);
  };

  const lastPlayed = timeline[timelineIndex - 1];
  const kingWarningStyles = kingWarning.styles;
  const playSquareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    if (lastPlayed) {
      styles[lastPlayed.uci.slice(0, 2)] = { backgroundColor: 'rgba(255, 214, 10, 0.38)' };
      styles[lastPlayed.uci.slice(2, 4)] = { backgroundColor: 'rgba(255, 214, 10, 0.5)' };
    }
    const chess = new Chess(fen);
    if (chess.inCheck()) {
      const king = chess.board().flat().find((p) => p && p.type === 'k' && p.color === chess.turn());
      if (king) styles[king.square] = { ...styles[king.square], backgroundImage: 'radial-gradient(circle, rgba(235,64,52,.9) 0%, rgba(235,64,52,.45) 45%, transparent 75%)' };
    }
    for (const { from, to } of premoves) {
      styles[from] = { ...styles[from], ...PREMOVE_STYLE };
      styles[to] = { ...styles[to], ...PREMOVE_STYLE };
    }
    if (premoveMode) {
      if (selectedSquare) {
        styles[selectedSquare] = { ...styles[selectedSquare], ...SELECTED_STYLE };
        for (const square of premoveDestinations(virtualBoard, selectedSquare)) {
          styles[square] = { ...styles[square], backgroundImage: 'radial-gradient(circle, rgba(0,0,0,.24) 22%, transparent 24%)' };
        }
      }
      return styles;
    }
    addMoveHints(styles, chess, selectedSquare);
    for (const [square, style] of Object.entries(kingWarningStyles)) styles[square] = { ...styles[square], ...style };
    return styles;
  }, [fen, lastPlayed, selectedSquare, premoves, premoveMode, virtualBoard, kingWarningStyles]);

  // Stockfish has replied: play the first premove if it is legal now, otherwise drop the whole queue.
  useEffect(() => {
    if (!premoves.length || thinking || !computerActive) return;
    const chess = chessRef.current;
    if (chess.isGameOver()) { setPremoves([]); return; }
    if (chess.turn() !== playerColor) return;
    const [first, ...rest] = premoves;
    const legal = resolvePremove(chess.fen(), first);
    if (!legal) { setPremoves([]); playSound('illegal'); return; }
    const move = chess.move({ from: legal.from, to: legal.to, ...(legal.promotion ? { promotion: legal.promotion } : {}) });
    setPremoves(rest);
    if (move) finishPlayerMove(move);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, thinking]);

  const finishPlayerMove = (move: { from: string; to: string; promotion?: string; san: string }) => {
    const chess = chessRef.current;
    commitMove(move);
    const ending = updatePosition();
    if (ending && !endedByMate(move.san)) window.setTimeout(() => playSound('end'), 250);
    if (mode === 'two-player' && autoFlip) {
      setBoardOrientation(chess.turn() === 'w' ? 'white' : 'black');
    } else if (!ending && computerActive && chess.turn() === computerColor) {
      void askComputerToMove(chess.fen());
    }
  };

  const completePromotion = (promotion: PromotionPiece) => {
    if (!pendingPromotion) return;
    try {
      const move = chessRef.current.move({
        from: pendingPromotion.from,
        to: pendingPromotion.to,
        promotion,
      });
      if (!move) return;
      setPendingPromotion(null);
      finishPlayerMove(move);
    } catch {
      setStatus('Không thể hoàn tất nước phong cấp');
    }
  };

  const reset = () => {
    if (pendingPromotion) return;
    requestId.current += 1;
    initialFenRef.current = new Chess().fen();
    setPremoves([]);
    chessRef.current = new Chess(initialFenRef.current);
    timelineRef.current = [];
    timelineIndexRef.current = 0;
    setTimeline([]);
    setTimelineIndex(0);
    setAnalysis(null);
    setThinking(false);
    setBoardOrientation('white');
    updatePosition();
    playSound('start');
  };

  useEffect(() => {
    if (previousModeRef.current === workspace) return;
    previousModeRef.current = workspace;
    requestId.current += 1;
    const freshGame = new Chess();
    initialFenRef.current = freshGame.fen();
    chessRef.current = freshGame;
    timelineRef.current = [];
    timelineIndexRef.current = 0;
    setFen(freshGame.fen());
    setStatus('Trắng đi');
    setTimeline([]);
    setTimelineIndex(0);
    setAnalysis(null);
    setThinking(false);
    setPendingPromotion(null);
    setSetupMode(initialRecognitionMode);
    setShowTurnPicker(false);
    setBoardOrientation('white');
    if (mode === 'practice') setStockfishOn(true);
  }, [workspace, initialRecognitionMode, mode]);

  useEffect(() => {
    if (!initialRecognitionMode) return;
    const imported = sessionStorage.getItem('recognitionFen');
    if (!imported) return;
    sessionStorage.removeItem('recognitionFen');
    setInputFen(imported);
    setSetupFen(`${imported.split(' ')[0]} w - - 0 1`);
    setSetupTurn('w');
    setSetupMode(true);
    setFenMessage({ type: 'success', text: 'AI đã nhận diện ảnh. Hãy kiểm tra bàn cờ trước khi bắt đầu.' });
  }, [initialRecognitionMode]);

  const toggleBoardOrientation = () => {
    if (pendingPromotion) return;
    setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
  };

  const handleAnalyzeGame = async () => {
    if (pendingPromotion) return;
    const chess = chessRef.current;
    if (chess.history().length === 0) {
      setStatus('Chưa có nước đi nào để phân tích ván đấu');
      return;
    }
    setAnalyzingGame(true);
    try {
      const pgn = chess.pgn();
      const res = await analyzeGame(pgn, engineSource);
      const game = res.data.data.game;
      navigate(`/analysis/${game.id}`);
    } catch (err) {
      setStatus('Không thể phân tích ván đấu. Vui lòng thử lại.');
    } finally {
      setAnalyzingGame(false);
    }
  };

  const enterSetup = () => { if (pendingPromotion) return; requestId.current += 1; setThinking(false); setAnalysis(null); setSetupMode(true); setShowTurnPicker(false); setSetupFen(chessRef.current.fen()); setSetupTurn(chessRef.current.turn()); setSetupBoardOrientation(boardOrientation); };
  const clearSetup = () => { setShowTurnPicker(false); setSetupFen('8/8/8/8/8/8/8/8 w - - 0 1'); };
  const onSetupDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    setDraggedSetupSquare(null);
    if (!targetSquare) { removeSetupAt(sourceSquare); return true; }
    const piece = getPlacementPiece(setupFen.split(' ')[0], sourceSquare);
    if (!piece) return false;
    let placement = editPlacement(setupFen.split(' ')[0], sourceSquare, ' ');
    placement = editPlacement(placement, targetSquare, piece.color === 'w' ? piece.type.toUpperCase() : piece.type);
    setSetupFen(`${placement} ${setupTurn} - - 0 1`);
    return true;
  };
  const placeSetupPiece = (square: string, piece = selectedSetupPiece) => {
    if (!piece) return;
    const parts=setupFen.split(' '); parts[0]=editPlacement(parts[0], square, piece.color === 'w' ? piece.type.toUpperCase() : piece.type); parts[1]=setupTurn; parts[2]=Object.entries(setupCastling).filter(([,v])=>v).map(([k])=>k).join('')||'-'; parts[3]='-'; parts[4]='0'; parts[5]='1'; setSetupFen(parts.join(' '));
  };
  const onSetupBoardDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault(); const pieceData=event.dataTransfer.getData('application/chess-piece'); if (!pieceData) return;
    const rect=event.currentTarget.getBoundingClientRect();
    const isBlack = setupBoardOrientation === 'black';
    const fileIdx = Math.floor((event.clientX-rect.left)/(rect.width/8));
    const rankIdx = Math.floor((event.clientY-rect.top)/(rect.height/8));
    const file = isBlack ? 7 - fileIdx : fileIdx;
    const rank = isBlack ? rankIdx : 7 - rankIdx;
    if (file>=0&&file<8&&rank>=0&&rank<8) placeSetupPiece(`${'abcdefgh'[file]}${rank+1}`, JSON.parse(pieceData));
  };
  const selectSetupPiece = (piece: { color: 'w'|'b'; type: 'k'|'q'|'r'|'b'|'n'|'p' }) => setSelectedSetupPiece(piece);
  const removeSetupAt = (square: string) => { const parts=setupFen.split(' '); parts[0]=editPlacement(parts[0], square, ' '); parts[1]=setupTurn; setSetupFen(parts.join(' ')); };
  const rotateSetupPosition180 = () => {
    const parts = setupFen.split(' ');
    const rows = expandPlacement(parts[0]);
    if (!rows) return;
    const rotated = rows.slice().reverse().map((row) => compressRank(row.split('').reverse().join(''))).join('/');
    setSetupFen(`${rotated} ${setupTurn} - - 0 1`);
    setShowTurnPicker(false);
    setSelectedSetupPiece(null);
    setFenMessage({ type: 'success', text: 'Đã đảo vị trí quân cờ 180°. Màu quân và bên đến lượt không thay đổi.' });
  };
  const dropSetupPieceInTrash = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (draggedSetupSquare) removeSetupAt(draggedSetupSquare);
    setDraggedSetupSquare(null);
    setSelectedSetupPiece(null);
  };
  /* Legacy prompt flow removed.
    const validationError = validateSetupPlacement(setupFen.split(' ')[0]);
    if (validationError) {
      setFenMessage({ type: 'error', text: validationError || 'Vị trí không hợp lệ.' });
      return;
    }
    try {
      new Chess(`${setupFen.split(' ')[0]} ${setupTurn} - - 0 1`);
    } catch {
      setFenMessage({ type: 'error', text: 'Vị trí không hợp lệ theo luật cờ vua. Hãy chỉnh lại bàn cờ.' });
      return;
    }
    try {
      const board = new Chess(setupFen); const pieces = board.board().flat().filter(Boolean) as any[];
      if (pieces.filter(x => x.type === 'k').length !== 2) { setStatus('Vị trí cần có đủ Vua trắng và Vua đen'); return; }
      const whiteKings = pieces.filter(x => x.type === 'k' && x.color === 'w').length;
      const blackKings = pieces.filter(x => x.type === 'k' && x.color === 'b').length;
      if (whiteKings !== 1 || blackKings !== 1) { setStatus('Vị trí không hợp lệ: mỗi bên phải có đúng một Vua'); return; }
      const turnChoice = window.prompt('Chọn bên đi trước: nhập W (Trắng) hoặc B (Đen)', setupTurn === 'w' ? 'W' : 'B');
      if (turnChoice && !['w','b'].includes(turnChoice.trim().toLowerCase())) { setStatus('Lượt đi không hợp lệ'); return; }
      if (!turnChoice) { setStatus('Bạn chưa chọn lượt đi; vị trí chưa được bắt đầu.'); return; }
      const startColor = turnChoice?.trim().toLowerCase() === 'b' ? 'b' : 'w';
      const parts = setupFen.split(' '); parts[1] = startColor; initialFenRef.current = parts.join(' '); chessRef.current = new Chess(initialFenRef.current);
      timelineRef.current = []; timelineIndexRef.current = 0; setTimeline([]); setTimelineIndex(0); setSetupMode(false); setAnalysis(null);
      // The side to move and the viewer's orientation are independent.
      // Preserve the image/setup perspective so the bottom side always moves
      // forward on screen: White toward rank 8, Black toward rank 1.
      setBoardOrientation(setupBoardOrientation);
      updatePosition();
    } catch { setStatus('Vị trí bàn cờ không hợp lệ'); }
  };

  */
  const requestSetupStart = () => {
    const placement = setupFen.split(' ')[0];
    const validationError = validateSetupPlacement(placement);
    if (validationError) {
      setFenMessage({ type: 'error', text: validationError });
      return;
    }
    try {
      new Chess(`${placement} w - - 0 1`);
      setFenMessage(null);
      setShowTurnPicker(true);
    } catch {
      setFenMessage({ type: 'error', text: 'Vị trí không hợp lệ theo luật cờ vua. Hãy chỉnh lại bàn cờ.' });
    }
  };

  const confirmSetupStart = (startColor: 'w' | 'b') => {
    const placement = setupFen.split(' ')[0];
    if (onlineSetup) {
      let customFen = `${placement} ${startColor} ${autoCastling(placement)} - 0 1`;
      try { customFen = new Chess(customFen).fen(); } catch {
        try { customFen = new Chess(`${placement} ${startColor} - - 0 1`).fen(); } catch {
          setFenMessage({ type: 'error', text: 'Không thể dùng thế cờ này.' });
          setShowTurnPicker(false);
          return;
        }
      }
      sessionStorage.setItem('onlineCustomFen', customFen);
      navigate('/online', { state: { customFen } });
      return;
    }
    const startFen = `${placement} ${startColor} - - 0 1`;
    try {
      const board = new Chess(startFen);
      requestId.current += 1;
      setSetupTurn(startColor);
      initialFenRef.current = board.fen();
      chessRef.current = board;
      timelineRef.current = [];
      timelineIndexRef.current = 0;
      setTimeline([]);
      setTimelineIndex(0);
      setSetupMode(false);
      setShowTurnPicker(false);
      setAnalysis(null);
      setThinking(false);
      setPendingPromotion(null);
      setFenMessage(null);
      setBoardOrientation(initialRecognitionMode && recognitionPlay === 'computer' ? (playerColor === 'w' ? 'white' : 'black') : setupBoardOrientation);
      updatePosition();
      // The computer's first move, if it is its turn, comes from the effect that watches setupMode.
    } catch {
      setFenMessage({ type: 'error', text: 'Không thể bắt đầu từ vị trí này.' });
      setShowTurnPicker(false);
    }
  };
  const startFromSetup = requestSetupStart;

  const applyFenString = (targetFen: string) => {
    if (pendingPromotion) return;
    let trimmed = targetFen.trim();
    if (!trimmed) {
      setFenMessage({ type: 'error', text: 'Vui lòng nhập chuỗi FEN hợp lệ' });
      return;
    }
    if (trimmed.split(' ').length === 1 && trimmed.includes('/')) {
      trimmed = `${trimmed} w - - 0 1`;
    }
    try {
      const testChess = new Chess(trimmed);
      requestId.current += 1;
      initialFenRef.current = testChess.fen();
      chessRef.current = testChess;
      timelineRef.current = [];
      timelineIndexRef.current = 0;
      setTimeline([]);
      setTimelineIndex(0);
      setAnalysis(null);
      setThinking(false);
      if (setupMode) {
        setSetupFen(testChess.fen());
        setSetupTurn(testChess.turn());
      }
      // Applying a FEN must not rotate the viewer's board based on whose turn it is.
      updatePosition();
      setFenMessage({ type: 'success', text: 'Đã cập nhật vị trí bàn cờ từ chuỗi FEN thành công!' });
    } catch {
      setFenMessage({ type: 'error', text: 'Chuỗi FEN không hợp lệ hoặc thiếu Vua (K/k). Vui lòng kiểm tra lại.' });
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (pendingPromotion) return;
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setFenMessage({ type: 'error', text: 'Vui lòng chọn file định dạng hình ảnh (PNG, JPG, WEBP)' });
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64Data = event.target?.result as string;
      if (!base64Data) return;

      setPredictingFen(true);
      setFenMessage(null);
      try {
        const data = await predictFenWithProgress(base64Data, imageOrientation);
        const predictedFen = data.fen;
        if (predictedFen) {
          const debug = data.debug;
          console.debug('[predict-fen]', debug);
          setInputFen(predictedFen);
          const placement = predictedFen.split(' ')[0];
          setSetupFen(`${placement} w - - 0 1`);
          setSetupTurn('w');
          const detectedOrientation: 'white' | 'black' = debug?.orientation === 'black' ? 'black' : 'white';
          setSetupBoardOrientation(detectedOrientation);
          setShowTurnPicker(false);
          setSetupMode(true);
          if (debug?.orientationAmbiguous) {
            setTimeout(() => setFenMessage({ type: 'success', text: 'AI chưa chắc chắn về hướng. Hệ thống sẽ dùng hướng đang hiển thị; bạn vẫn có thể Bắt đầu hoặc Xoay bàn nếu cần.' }), 0);
          }
          setFenMessage({ type: 'success', text: '✨ AI đã nhận diện vị trí bàn cờ từ ảnh thành công!' });
        }
      } catch (err) {
        setFenMessage({ type: 'error', text: getErrorMessage(err, 'Không thể nhận diện hình ảnh bàn cờ') });
      } finally {
        setPredictingFen(false);
        e.target.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const recognizeClipboardImage = (image: Blob) => {
    if (pendingPromotion) return;
    if (!image.type.startsWith('image/')) {
      setFenMessage({ type: 'error', text: 'Clipboard không chứa hình ảnh hợp lệ.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const base64Data = reader.result as string;
      if (!base64Data) return;
      setPredictingFen(true);
      setFenMessage(null);
      try {
        const data = await predictFenWithProgress(base64Data, imageOrientation);
        const predictedFen = data.fen;
        const debug = data.debug;
        const detectedOrientation: 'white' | 'black' = debug?.orientation === 'black' ? 'black' : 'white';
        console.debug('[predict-fen:clipboard]', debug);
        setInputFen(predictedFen);
        setSetupFen(`${predictedFen.split(' ')[0]} w - - 0 1`);
        setSetupTurn('w');
        setSetupBoardOrientation(detectedOrientation);
        setShowTurnPicker(false);
        setSetupMode(true);
        setFenMessage(debug?.orientationAmbiguous
          ? { type: 'success', text: 'AI chưa chắc chắn về hướng. Hệ thống sẽ dùng hướng đang hiển thị; bạn vẫn có thể Bắt đầu hoặc Xoay bàn nếu cần.' }
          : { type: 'success', text: `Đã dán ảnh và nhận diện góc nhìn ${detectedOrientation === 'white' ? 'Trắng' : 'Đen'}.` });
      } catch (err) {
        setFenMessage({ type: 'error', text: getErrorMessage(err, 'Không thể nhận diện ảnh từ clipboard') });
      } finally {
        setPredictingFen(false);
      }
    };
    reader.onerror = () => setFenMessage({ type: 'error', text: 'Không thể đọc ảnh từ clipboard.' });
    reader.readAsDataURL(image);
  };

  const pasteImageFromClipboard = async () => {
    try {
      if (!navigator.clipboard?.read) throw new Error('Trình duyệt không hỗ trợ đọc ảnh clipboard');
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((type) => type.startsWith('image/'));
        if (imageType) {
          recognizeClipboardImage(await item.getType(imageType));
          return;
        }
      }
      setFenMessage({ type: 'error', text: 'Clipboard hiện không có ảnh. Hãy chụp màn hình rồi thử lại.' });
    } catch (err) {
      setFenMessage({ type: 'error', text: getErrorMessage(err, 'Không thể đọc clipboard. Bạn có thể nhấn Ctrl+V để dán ảnh.') });
    }
  };

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const imageItem = Array.from(event.clipboardData?.items || []).find((item) => item.type.startsWith('image/'));
      const image = imageItem?.getAsFile();
      if (!image) return;
      event.preventDefault();
      recognizeClipboardImage(image);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [imageOrientation]);

  dropRef.current = onPieceDrop;
  const arrows: Arrow[] = analysis?.bestMoveUci && stockfishOn
    ? [{ startSquare: analysis.bestMoveUci.slice(0, 2), endSquare: analysis.bestMoveUci.slice(2, 4), color: '#3b82f6' }]
    : [];
  const boardPosition = pendingPromotion
    ? createPendingBoardPosition(fen, pendingPromotion)
    : premoves.length ? toPositionObject(virtualBoard) : fen;
  const startParts = initialFenRef.current.split(' ');
  const startsWithBlack = startParts[1] === 'b';
  const firstMoveNumber = Math.max(1, Number(startParts[5]) || 1);
  const notationRows: { number: number; white?: { move: TimelineMove; ply: number }; black?: { move: TimelineMove; ply: number } }[] = [];
  timeline.forEach((move, idx) => {
    const ply = idx + 1;
    const isBlack = startsWithBlack ? idx % 2 === 0 : idx % 2 === 1;
    const offset = startsWithBlack ? Math.floor((idx + 1) / 2) : Math.floor(idx / 2);
    const number = firstMoveNumber + offset;
    let row = notationRows[notationRows.length - 1];
    if (!row || row.number !== number) {
      row = { number };
      notationRows.push(row);
    }
    if (isBlack) row.black = { move, ply };
    else row.white = { move, ply };
  });

  const showEvalBar = mode === 'practice' && !vsComputer && stockfishOn;
  const activeScore: EngineScore | undefined = (() => {
    if (chessRef.current.isCheckmate()) {
      return { type: 'mate', value: chessRef.current.turn() === 'w' ? -1 : 1 };
    }
    return analysis?.score ?? (timelineIndex > 0 ? timeline[timelineIndex - 1]?.score : undefined);
  })();
  const evalText = chessRef.current.isCheckmate()
    ? (chessRef.current.turn() === 'w' ? '0-1' : '1-0')
    : formatScoreShort(activeScore);
  const evalBarPercent = chessRef.current.isCheckmate()
    ? (chessRef.current.turn() === 'w' ? 0 : 100)
    : scoreToBarPercent(activeScore);
  const evalWhiteFavoured = !activeScore || activeScore.value >= 0;

  if (setupMode) return (
    <div className="ui-fade-in">
      <main className="mx-auto flex max-w-[1400px] flex-wrap items-start justify-center gap-4">
        <ResizableBoard storageId="setup" className="shrink-0">
          <div className="relative h-full w-full" onDragOver={e=>e.preventDefault()} onDropCapture={onSetupBoardDrop} onDrop={onSetupBoardDrop}>
              <Chessboard options={{id:'setup-board',position:placementToBoardPosition(setupFen.split(' ')[0]),boardOrientation:setupBoardOrientation,animationDurationInMs:160,showAnimations:true,dragActivationDistance:2,draggingPieceStyle:{filter:'drop-shadow(0 8px 10px rgba(0,0,0,.35))',transform:'scale(1.06)'},dropSquareStyle:{boxShadow:'inset 0 0 0 4px rgba(127,166,80,.72)'},allowDragging:true,allowDragOffBoard:true,onPieceDrag:({square}:{square:string|null})=>setDraggedSetupSquare(square),onPieceDrop:onSetupDrop,onSquareClick:({square}: {square:string})=>selectedSetupPiece ? placeSetupPiece(square) : removeSetupAt(square),...BOARD_SQUARE_STYLES,boardStyle:{width:'100%',height:'auto',aspectRatio:'1 / 1',gap:0}}}/>
              {showTurnPicker && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
                <div role="dialog" aria-modal="true" aria-labelledby="turn-picker-title" className="ui-surface-enter w-full max-w-[430px] rounded-2xl border border-white/15 bg-bg-panel/95 p-5 shadow-2xl">
                  {initialRecognitionMode && (
                    <div className="mb-4">
                      <div className="text-center text-sm font-bold text-white">Bạn muốn làm gì với thế cờ này?</div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {(['study', 'computer'] as const).map((value) => (
                          <button key={value} type="button" onClick={() => setRecognitionPlay(value)} className={`rounded-xl border-2 px-2 py-2.5 text-left transition cursor-pointer ${recognitionPlay === value ? 'border-brand-primary bg-brand-primary/15' : 'border-border-dark bg-bg-dark hover:border-gray-500'}`}>
                            <span className="flex items-center gap-1.5 text-sm font-extrabold text-white">{value === 'study' ? <><Brain size={15}/> Tự nghiên cứu</> : <><Bot size={15}/> Chơi với máy</>}</span>
                            <span className="mt-0.5 block text-[11px] leading-tight text-gray-400">{value === 'study' ? 'Tự đi cả hai bên, có gợi ý Stockfish bật/tắt.' : 'Máy tự đi nước tốt nhất cho bên kia (tắt được).'}</span>
                          </button>
                        ))}
                      </div>
                      {recognitionPlay === 'computer' && (
                        <div className="mt-2 flex items-center justify-center gap-2 text-xs">
                          <span className="text-gray-400">Bạn cầm</span>
                          {(['w', 'b'] as const).map((color) => (
                            <button key={color} type="button" onClick={() => setPlayerColor(color)} className={`h-8 rounded-lg border px-3 font-bold cursor-pointer ${playerColor === color ? 'border-brand-primary bg-brand-primary/15 text-white' : 'border-border-dark bg-bg-dark text-gray-400'}`}>{color === 'w' ? 'Trắng' : 'Đen'}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="text-center">
                    <div id="turn-picker-title" className="text-xl font-extrabold text-white">Bên nào đến lượt?</div>
                    <div className="mt-1 text-xs text-gray-400">Chọn người đi trước để bắt đầu ván cờ</div>
                  </div>
                  <div className="mt-5 grid grid-cols-3 gap-3">
                    <button type="button" onClick={() => confirmSetupStart('w')} className="rounded-xl border-2 border-amber-300/70 bg-white px-2 py-4 text-gray-950 shadow-lg transition hover:-translate-y-0.5 hover:border-amber-300 cursor-pointer"><span className="mx-auto block h-11 w-11">{renderBoardPiece('wK')}</span><span className="mt-2 block text-sm font-extrabold">Trắng</span></button>
                    <button type="button" onClick={() => confirmSetupStart('b')} className="rounded-xl border-2 border-slate-500 bg-slate-900 px-2 py-4 text-white shadow-lg transition hover:-translate-y-0.5 hover:border-purple-300 cursor-pointer"><span className="mx-auto block h-11 w-11">{renderBoardPiece('bK')}</span><span className="mt-2 block text-sm font-extrabold">Đen</span></button>
                    <button type="button" onClick={() => setShowTurnPicker(false)} className="rounded-xl border-2 border-gray-600 bg-bg-dark px-2 py-4 text-gray-300 shadow-lg transition hover:-translate-y-0.5 hover:border-red-400 hover:text-white cursor-pointer"><span className="block text-3xl leading-none">✕</span><span className="mt-3 block text-sm font-extrabold">Hủy</span></button>
                  </div>
                </div>
              </div>
              )}
          </div>
        </ResizableBoard>

        <aside className="flex w-full min-w-[280px] max-w-[400px] flex-1 flex-col gap-3 rounded-xl border border-border-dark bg-bg-panel p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <button type="button" onClick={() => navigate(onlineSetup ? '/online' : '/dashboard')} className="text-xs font-semibold text-gray-400 transition hover:text-white cursor-pointer">← {onlineSetup ? 'Chơi online' : 'Dashboard'}</button>
              <h1 className="text-lg font-bold text-white">{onlineSetup ? 'Tùy chọn bàn cờ' : initialRecognitionMode ? 'AI nhận diện bàn cờ' : 'Xếp bàn cờ'}</h1>
              {onlineSetup && <p className="mt-0.5 text-[11px] leading-snug text-gray-400">Xếp thế cờ (chấp quân, thế cờ từ ảnh…), bấm <b className="text-gray-200">Xong</b>, rồi chọn màu quân và gửi link cho bạn.</p>}
            </div>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setSetupBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))} title={`Xoay góc nhìn (đang ${setupBoardOrientation === 'white' ? 'Trắng' : 'Đen'} ở dưới) — không đổi ô của quân`} aria-label="Xoay góc nhìn" className="rounded-lg border border-border-dark bg-bg-panel-light px-2.5 py-1.5 text-xs font-bold text-white hover:bg-border-dark">⟲ Xoay</button>
              <button type="button" onClick={rotateSetupPosition180} title="Chuyển mỗi quân sang ô đối diện qua tâm bàn cờ, không đổi màu" className="rounded-lg border border-brand-primary/40 bg-brand-primary/10 px-2.5 py-1.5 text-xs font-bold text-[#b9d59a] hover:bg-brand-primary/20">Đảo 180°</button>
            </div>
          </div>

          <div className="rounded-lg border border-brand-primary/30 bg-brand-primary/[0.06] p-2.5">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#a8ca82]">Nhận diện từ ảnh</div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand-primary px-3 text-xs font-bold text-bg-dark transition hover:brightness-110 cursor-pointer whitespace-nowrap">
                {predictingFen ? (<><span className="animate-spin text-sm">⏳</span><span>AI đang phân tích…</span></>) : (<><Camera size={14}/><span>Tải ảnh lên</span></>)}
                <input type="file" accept="image/*" disabled={predictingFen} onChange={handleImageUpload} className="hidden" />
              </label>
              <button type="button" onClick={() => void pasteImageFromClipboard()} disabled={predictingFen} title="Dán ảnh từ clipboard (Ctrl+V)" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-bold text-gray-200 transition hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer whitespace-nowrap"><Clipboard size={14}/> Dán ảnh</button>
            </div>
            <select value={imageOrientation} onChange={(e) => setImageOrientation(e.target.value as 'auto' | 'white' | 'black')} disabled={predictingFen} aria-label="Góc nhìn của ảnh bàn cờ" className="mt-2 h-8 w-full rounded-lg border border-white/10 bg-bg-dark px-2 text-xs font-semibold text-gray-200 outline-none focus:border-brand-primary/70">
              <option value="auto">Hướng ảnh: tự nhận diện</option>
              <option value="white">Hướng ảnh: Trắng ở dưới</option>
              <option value="black">Hướng ảnh: Đen ở dưới</option>
            </select>
            <div className="mt-2 flex gap-2">
              <input type="text" value={inputFen} onChange={(e) => setInputFen(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') applyFenString(inputFen); }} placeholder="Hoặc dán chuỗi FEN…" aria-label="Chuỗi FEN" className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-bg-dark px-2 text-xs font-mono text-white placeholder-gray-600 outline-none focus:border-brand-primary/70" />
              <button type="button" onClick={() => applyFenString(inputFen)} className="h-8 rounded-lg border border-white/10 bg-white/[0.06] px-3 text-xs font-bold text-white hover:bg-white/10 cursor-pointer">Áp dụng</button>
            </div>
            {predictingFen && recognitionProgress && (
              <div role="status" className="mt-2 rounded-md border border-brand-primary/30 bg-bg-dark/70 px-2.5 py-2">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-white">{recognitionProgress.stage}</span>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#aaa]">
                    {recognitionProgress.percent}%{recognitionProgress.elapsedSec > 0 ? ` · ${recognitionProgress.elapsedSec}s` : ''}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-brand-primary transition-[width] duration-300" style={{ width: `${recognitionProgress.percent}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-[#888]">{recognitionProgress.hint}</p>
              </div>
            )}
            {fenMessage && (
              <div className={`mt-2 flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-semibold ${fenMessage.type === 'success' ? 'border border-emerald-500/30 bg-emerald-500/20 text-emerald-300' : 'border border-red-500/30 bg-red-500/20 text-red-300'}`}>
                <span>{fenMessage.text}</span>
                <button onClick={() => setFenMessage(null)} className="ml-2 text-gray-400 hover:text-white cursor-pointer" aria-label="Đóng">✕</button>
              </div>
            )}
          </div>

          <div>
            <div className="mb-1.5 text-[11px] text-gray-400">Khay quân · kéo vào bàn hoặc chạm để chọn rồi chạm ô</div>
            {([['w','Trắng'],['b','Đen']] as const).map(([color,label]) => (
              <div key={color} className="mb-1.5 grid grid-cols-6 gap-1.5" aria-label={`Quân ${label}`}>
                {(['k','q','r','b','n','p'] as const).map(type => {
                  const piece={color,type}; const active=selectedSetupPiece?.color===color&&selectedSetupPiece?.type===type;
                  return <button key={color+type} type="button" draggable onDragStart={e=>{selectSetupPiece(piece);e.dataTransfer.setData('application/chess-piece',JSON.stringify(piece));}} onClick={()=>selectSetupPiece(piece)} title={`${label} - ${type}`} className={`aspect-square rounded-lg border p-1 transition hover:-translate-y-0.5 cursor-grab active:cursor-grabbing ${color==='w'?'border-white/15 bg-[#3a3a3a]':'border-white/15 bg-[#d8d8d8]'} ${active?'ring-2 ring-brand-primary ring-offset-2 ring-offset-bg-panel':''}`}>{renderBoardPiece(`${color}${type.toUpperCase()}`)}</button>;
                })}
              </div>
            ))}
            <div role="button" tabIndex={0} onClick={()=>setSelectedSetupPiece(null)} onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect='move';}} onDrop={dropSetupPieceInTrash} className={`flex items-center justify-center gap-2 rounded-lg border-2 border-dashed px-3 py-2 text-center text-xs font-bold transition cursor-pointer ${draggedSetupSquare?'border-red-400 bg-red-500/20 text-red-200':'border-gray-600 bg-bg-dark/50 text-gray-400 hover:border-red-400/70 hover:bg-red-500/10 hover:text-red-200'}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 10v6M14 10v6"/></svg>
              Kéo quân vào đây để xóa
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 border-t border-border-dark/60 pt-3">
            <button type="button" onClick={clearSetup} className="rounded-lg border border-red-400/30 bg-red-500/80 px-2 py-2 text-sm font-bold text-white transition hover:bg-red-500 cursor-pointer">Xóa bàn</button>
            <button type="button" onClick={()=>onlineSetup ? navigate('/online') : initialRecognitionMode ? navigate('/dashboard') : setSetupMode(false)} className="rounded-lg border border-border-dark bg-bg-panel-light px-2 py-2 text-sm font-bold text-white transition hover:bg-border-dark cursor-pointer">Hủy</button>
            <button type="button" onClick={startFromSetup} className="rounded-lg bg-brand-primary px-2 py-2 text-sm font-extrabold text-bg-dark shadow transition hover:brightness-110 cursor-pointer">{onlineSetup ? 'Xong' : 'Bắt đầu'}</button>
          </div>
        </aside>
      </main>
    </div>
  );
  return (
    <div className="ui-fade-in">
      <aside className="hidden">
        <button onClick={() => navigate('/dashboard')} className="rounded-xl px-3 py-3 text-left text-sm font-bold text-gray-300 transition hover:bg-bg-panel-light hover:text-white cursor-pointer">← Dashboard</button>
        <div className="my-3 border-t border-border-dark" />
        <div className="px-2 text-[11px] font-bold uppercase tracking-widest text-gray-500">Chế độ chơi</div>
        <nav className="mt-2 flex flex-col gap-2">
          <button onClick={() => navigate('/play/computer')} className={`rounded-xl px-3 py-3 text-left text-sm font-bold transition cursor-pointer ${mode === 'computer' ? 'bg-brand-primary text-bg-dark shadow-lg' : 'bg-bg-dark/40 text-gray-300 hover:bg-bg-panel-light hover:text-white'}`}><span className="mr-2">♟</span>Đấu với máy</button>
          <button onClick={() => navigate('/play/practice')} className={`rounded-xl px-3 py-3 text-left text-sm font-bold transition cursor-pointer ${mode === 'practice' ? 'bg-brand-primary text-bg-dark shadow-lg' : 'bg-bg-dark/40 text-gray-300 hover:bg-bg-panel-light hover:text-white'}`}><span className="mr-2">♞</span>Tự luyện</button>
          <button onClick={() => navigate('/play/two-player')} className={`rounded-xl px-3 py-3 text-left text-sm font-bold transition cursor-pointer ${mode === 'two-player' ? 'bg-brand-primary text-bg-dark shadow-lg' : 'bg-bg-dark/40 text-gray-300 hover:bg-bg-panel-light hover:text-white'}`}><span className="mr-2">♚</span>Hai người</button>
        </nav>
        <div className="my-3 border-t border-border-dark" />
        <div className="px-2 text-[11px] font-bold uppercase tracking-widest text-gray-500">Bàn cờ</div>
        <div className="mt-2 flex flex-col gap-2">
          <button onClick={reset} className="rounded-xl bg-bg-dark/40 px-3 py-3 text-left text-sm font-bold text-gray-300 transition hover:bg-bg-panel-light hover:text-white cursor-pointer">↻ Ván mới</button>
          <button onClick={enterSetup} className="rounded-xl bg-purple-500/15 px-3 py-3 text-left text-sm font-bold text-purple-200 transition hover:bg-purple-500/25 cursor-pointer">✦ Xếp bàn cờ</button>
        </div>
        <div className="mt-auto rounded-xl border border-border-dark bg-bg-dark/40 p-3 text-xs leading-relaxed text-gray-500">Chọn chế độ hoặc xếp vị trí từ ảnh/FEN.</div>
      </aside>

      <main className="mx-auto flex max-w-[1400px] flex-wrap items-start justify-center gap-4">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-stretch gap-2">
            {showEvalBar && (
              <div
                className="relative w-6 shrink-0 overflow-hidden rounded-[3px] bg-[#403d39]"
                title={`Đánh giá: ${evalText} (góc nhìn Trắng)`}
                style={{ transform: boardOrientation === 'white' ? undefined : 'rotate(180deg)' }}
              >
                <div className="absolute inset-x-0 bottom-0 bg-[#f0f0f0] transition-[height] duration-300 ease-out" style={{ height: `${evalBarPercent}%` }} />
                <div
                  className={`absolute inset-x-0 text-center text-[9px] font-bold ${evalBarPercent >= 50 ? 'bottom-1 text-[#333]' : 'top-1 text-[#eee]'}`}
                  style={{ transform: boardOrientation === 'white' ? undefined : 'rotate(180deg)' }}
                >
                  {evalText}
                </div>
              </div>
            )}
            <ResizableBoard
              storageId="play"
              reserveBelow={56}
              overlay={pendingPromotion ? (
                <PromotionPicker
                  color={pendingPromotion.color}
                  square={pendingPromotion.to}
                  orientation={boardOrientation}
                  onSelect={completePromotion}
                />
              ) : null}
            >
              <Chessboard options={{
                id: 'play-board',
                position: setupMode ? setupFen : boardPosition,
                boardOrientation: boardOrientation,
                animationDurationInMs: 180,
                showAnimations: true,
                dragActivationDistance: 2,
                draggingPieceStyle: { filter: 'drop-shadow(0 10px 12px rgba(0,0,0,.38))', transform: 'scale(1.07)' },
                draggingPieceGhostStyle: { opacity: 0.22 },
                dropSquareStyle: { boxShadow: 'inset 0 0 0 4px rgba(127,166,80,.72)' },
                allowDragging: !pendingPromotion && (!thinking || premoveMode) && (setupMode || canDragWith(boardPrefs.moveMode)),
                canDragPiece: setupMode ? undefined : ({ square }: { square: string | null }) => Boolean(square && canMovePieceOn(square)),
                onPieceDrag: setupMode ? undefined : ({ square }: { square: string | null }) => setSelectedSquare(square && canMovePieceOn(square) ? square : null),
                onPieceDrop: setupMode ? onSetupDrop : (args: { sourceSquare: string; targetSquare: string | null }) => { setSelectedSquare(null); return dropRef.current(args); },
                onSquareClick: setupMode ? ({ square }: { square: string }) => placeSetupPiece(square) : onPlaySquareClick,
                onSquareRightClick: setupMode ? undefined : cancelPremoves,
                squareStyles: setupMode ? undefined : playSquareStyles,
                arrows: setupMode || pendingPromotion ? [] : arrows,
                boardStyle: { width: '100%', height: 'auto', aspectRatio: '1 / 1', gap: 0 },
                ...BOARD_SQUARE_STYLES,
              }} />
            </ResizableBoard>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button type="button" title="Hoàn lui" onClick={() => restoreTimeline(timelineIndex - 1)} disabled={timelineIndex === 0 || thinking || Boolean(pendingPromotion)} className="rounded-lg bg-bg-panel-light px-4 py-2 text-lg text-white disabled:opacity-30 cursor-pointer hover:bg-border-dark">←</button>
              <button type="button" title="Hoàn tới" onClick={() => restoreTimeline(timelineIndex + 1)} disabled={timelineIndex >= timeline.length || thinking || Boolean(pendingPromotion)} className="rounded-lg bg-bg-panel-light px-4 py-2 text-lg text-white disabled:opacity-30 cursor-pointer hover:bg-border-dark">→</button>
              <button type="button" onClick={toggleBoardOrientation} disabled={Boolean(pendingPromotion)} className="rounded-lg bg-bg-panel-light px-3 py-2 text-xs font-bold text-white hover:bg-border-dark cursor-pointer flex items-center gap-1 border border-border-dark disabled:cursor-not-allowed disabled:opacity-40">
                🔄 Xoay bàn ({boardOrientation === 'white' ? 'Trắng dưới' : 'Đen dưới'})
              </button>
            </div>
            {mode === 'two-player' && (
              <button
                type="button"
                onClick={() => setAutoFlip((prev) => !prev)}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors cursor-pointer border ${autoFlip ? 'border-brand-primary bg-brand-primary/20 text-brand-primary' : 'border-border-dark bg-bg-panel-light text-gray-400'}`}
              >
                Tự xoay theo lượt: {autoFlip ? 'Bật' : 'Tắt'}
              </button>
            )}
          </div>
        </div>

        <aside className="flex w-full min-w-[280px] max-w-[420px] flex-1 flex-col justify-between rounded-xl border border-border-dark bg-bg-panel p-3">
          <div>
            <header className="mb-3 flex flex-col gap-2 border-b border-border-dark/60 pb-3">
              <div className="flex items-baseline justify-between gap-2">
                <h1 className="text-base font-bold text-white">
                  {initialRecognitionMode ? 'Chơi từ bàn cờ đã nhận diện' : mode === 'computer' ? 'Đấu với Stockfish' : mode === 'two-player' ? 'Chơi 2 người (Pass & Play)' : 'Tự luyện với Stockfish'}
                </h1>
                <button onClick={() => navigate('/dashboard')} className="shrink-0 text-xs text-gray-400 hover:text-white cursor-pointer">← Dashboard</button>
              </div>
              {initialRecognitionMode && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 rounded-lg border border-border-dark bg-bg-dark/40 p-1">
                    {(['study', 'computer'] as const).map((value) => (
                      <button key={value} onClick={() => setRecognitionPlay(value)} className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer ${recognitionPlay === value ? 'bg-brand-primary text-bg-dark' : 'text-gray-400 hover:text-white'}`}>
                        {value === 'study' ? <><Brain size={13}/> Tự nghiên cứu</> : <><Bot size={13}/> Chơi với máy</>}
                      </button>
                    ))}
                  </div>
                  {vsComputer && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-gray-400">Bạn cầm</span>
                      {(['w', 'b'] as const).map((color) => (
                        <button key={color} onClick={() => { setPlayerColor(color); setBoardOrientation(color === 'w' ? 'white' : 'black'); }} className={`h-7 rounded-md border px-2 font-bold ${playerColor === color ? 'border-brand-primary bg-brand-primary/15 text-white' : 'border-border-dark bg-bg-panel-light text-gray-400'}`}>{color === 'w' ? 'Trắng' : 'Đen'}</button>
                      ))}
                      <button onClick={() => setAutoReply((on) => !on)} className="ml-auto h-7 rounded-md border border-border-dark bg-bg-panel-light px-2 font-bold text-white hover:bg-border-dark">
                        Máy tự đi: <Circle size={8} fill="currentColor" className={`ml-0.5 inline ${autoReply ? 'text-brand-primary' : 'text-[#777]'}`}/> {autoReply ? 'Bật' : 'Tắt'}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {!initialRecognitionMode && <div className="grid grid-cols-3 rounded-lg border border-border-dark bg-bg-dark/40 p-1">
                <button onClick={() => navigate('/play/computer')} className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer ${mode === 'computer' ? 'bg-brand-primary text-bg-dark' : 'text-gray-400 hover:text-white'}`}><Bot size={13}/> Máy</button>
                <button onClick={() => navigate('/play/practice')} className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer ${mode === 'practice' ? 'bg-brand-primary text-bg-dark' : 'text-gray-400 hover:text-white'}`}><Brain size={13}/> Tự luyện</button>
                <button onClick={() => navigate('/play/two-player')} className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer ${mode === 'two-player' ? 'bg-brand-primary text-bg-dark' : 'text-gray-400 hover:text-white'}`}><Users size={13}/> 2 Người</button>
              </div>}
              {mode !== 'two-player' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select value={engineSource} onChange={(e) => setEngineSource(e.target.value as 'offline' | 'online')} aria-label="Nguồn engine" className="h-8 min-w-0 flex-1 basis-full rounded-lg border border-border-dark bg-bg-panel-light px-2 text-xs font-bold text-white outline-none cursor-pointer">
                    <option value="offline">Stockfish 19 · CPU máy bạn</option>
                    <option value="online">Stockfish Cloud (~3200+)</option>
                  </select>
                  {vsComputer && engineSource === 'offline' && (
                    <select value={botLevel} onChange={(event) => setBotLevel(event.target.value)} aria-label="Mức sức mạnh Stockfish" className="h-8 min-w-0 flex-1 rounded-lg border border-border-dark bg-bg-panel-light px-2 text-xs font-bold text-white outline-none cursor-pointer">
                      {BOT_LEVELS.map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}
                    </select>
                  )}
                  {vsComputer && (
                  <div className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${engineSource==='online'?'border-sky-400/25 bg-sky-500/10 text-sky-200':'border-brand-primary/30 bg-brand-primary/10 text-[#b9d59a]'}`} title="Elo chỉ là mức ước tính; sức mạnh thực tế phụ thuộc độ sâu, thời gian suy nghĩ và phần cứng máy chủ hoặc thiết bị">
                    {engineSource==='online'
                      ? 'Cloud · Elo ước tính 3200+'
                      : `CPU máy bạn · Elo ${BOT_LEVELS.find(level=>level.id===botLevel)?.name.match(/~?\d{3,}\+?/)?.[0]||'ước tính'}`}
                  </div>
                )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <button onClick={reset} className="h-8 rounded-lg bg-brand-primary px-3 text-xs font-bold text-bg-dark cursor-pointer hover:brightness-110">Ván mới</button>
                <button onClick={enterSetup} className="h-8 rounded-lg border border-border-dark bg-bg-panel-light px-3 text-xs font-bold text-white cursor-pointer hover:bg-border-dark">Xếp bàn cờ</button>
                {!vsComputer && (mode === 'practice' || !initialFenRef.current.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR')) && (
                  <button onClick={() => setStockfishOn((on) => !on)} className="h-8 rounded-lg border border-border-dark bg-bg-panel-light px-3 text-xs font-bold text-white cursor-pointer hover:bg-border-dark">
                    Gợi ý: <Circle size={8} fill="currentColor" className={`ml-0.5 inline ${stockfishOn?'text-brand-primary':'text-[#777]'}`}/> {stockfishOn ? 'Bật' : 'Tắt'}
                  </button>
                )}
              </div>
            </header>
            <div className="flex items-center justify-between text-base font-bold text-white">
              <span>{thinking ? 'Stockfish đang suy nghĩ…' : hintLoading ? `${status} · đang tìm gợi ý…` : status}</span>
              {mode === 'two-player' && (
                <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${chessRef.current.turn() === 'w' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-purple-500/20 text-purple-300 border border-purple-500/40'}`}>
                  Lượt: {chessRef.current.turn() === 'w' ? 'Trắng' : 'Đen'}
                </span>
              )}
            </div>

            {premoves.length > 0 && (
              <div className="mt-1 text-xs font-semibold text-[#e58a83]">{premoves.length} premove: {premoves.map((p) => `${p.from}→${p.to}`).join(', ')} · chuột phải hoặc chạm ô trống để hủy</div>
            )}

            {mode === 'practice' && !vsComputer && analysis && stockfishOn && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2">
                <span className="text-xs text-blue-300">Nước tốt nhất <b className="ml-1 text-lg text-white">{analysis.bestMove}</b></span>
                <div className="flex items-center gap-2">
                  {activeScore && (
                    <span className={`rounded px-1.5 py-0.5 font-mono text-xs font-bold ${evalWhiteFavoured ? 'bg-[#f0f0f0] text-[#222]' : 'bg-[#1c1c1c] text-white ring-1 ring-white/15'}`}>
                      {evalText}
                    </span>
                  )}
                  <span className="text-xs text-gray-400">Depth {analysis.depth}</span>
                </div>
              </div>
            )}

            <div className="mt-3 rounded-lg border border-border-dark bg-bg-dark/40 p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-gray-500">
                <span>Biên bản nước đi</span>
                {timeline.length > 0 && <span className="font-normal normal-case text-gray-500">{timelineIndex}/{timeline.length}</span>}
              </div>
              <div className="max-h-40 overflow-y-auto text-sm">
                {notationRows.length === 0 ? <span className="text-gray-600">Chưa có nước đi</span> : notationRows.map((row) => (
                  <div key={row.number} className="grid grid-cols-[2rem_1fr_1fr] items-center gap-1 border-b border-border-dark/40 py-0.5 text-gray-200">
                    <span className="text-xs text-gray-500">{row.number}.</span>
                    {[row.white, row.black].map((cell, i) => cell ? (
                      <button
                        key={cell.ply}
                        type="button"
                        onClick={() => restoreTimeline(cell.ply)}
                        disabled={thinking || Boolean(pendingPromotion)}
                        className={`flex items-center justify-between gap-1 rounded px-1.5 py-0.5 text-left text-[13px] transition cursor-pointer disabled:cursor-default ${
                          timelineIndex === cell.ply
                            ? 'bg-white/[0.15] font-bold text-white'
                            : cell.ply > timelineIndex
                              ? 'text-gray-500 hover:bg-white/[0.06] hover:text-gray-300'
                              : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="truncate">{cell.move.san}</span>
                        {cell.move.score && (
                          <span className={`shrink-0 rounded px-1 py-0.5 font-mono text-[10px] font-bold leading-none ${
                            cell.move.score.value >= 0
                              ? 'bg-white/90 text-[#222]'
                              : 'bg-[#1b1b1b] text-gray-200 ring-1 ring-white/15'
                          }`}>
                            {formatScoreShort(cell.move.score)}
                          </span>
                        )}
                      </button>
                    ) : (
                      <span key={i} className="px-1.5 text-xs text-gray-600">{i === 0 && row.black ? '…' : ''}</span>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {vsComputer && !thinking && !pendingPromotion && fen.split(' ')[1] === computerColor && !chessRef.current.isGameOver() && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5">
                <span className="text-xs text-amber-300">{status.startsWith('Máy chưa') ? status : 'Đến lượt máy.'}</span>
                <button type="button" onClick={() => void askComputerToMove(chessRef.current.fen())} className="shrink-0 rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-bold text-bg-dark hover:brightness-110 cursor-pointer">Máy đi tiếp</button>
              </div>
            )}
            {chessRef.current.isGameOver() && (
              <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-center">
                <div className="text-sm font-bold text-emerald-400">🏁 Ván đấu kết thúc</div>
                <div className="mt-1 text-xs text-gray-300">{status}</div>
              </div>
            )}
            {/* FEN / image import, collapsed so the panel fits beside the board */}
            <details className="group mt-3 rounded-lg border border-border-dark bg-bg-dark/40 px-2.5 py-2" open={Boolean(fenMessage) || predictingFen || undefined}>
              <summary className="cursor-pointer list-none text-[11px] font-bold uppercase tracking-wide text-gray-400 hover:text-white">
                <span className="inline-block transition group-open:rotate-90">▸</span> Nhập thế cờ từ FEN hoặc ảnh
              </summary>
              <div className="mt-2 grid gap-2">
                <div className="flex min-w-0 gap-2">
                  <input
                    type="text"
                    value={inputFen}
                    onChange={(e) => setInputFen(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') applyFenString(inputFen); }}
                    placeholder="Dán chuỗi FEN rồi Enter…"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-bg-dark px-2 text-xs font-mono text-white placeholder-gray-600 outline-none transition focus:border-brand-primary/70 focus:ring-2 focus:ring-brand-primary/10"
                  />
                  <button
                    type="button"
                    onClick={() => applyFenString(inputFen)}
                    className="h-8 rounded-lg bg-brand-primary px-3 text-xs font-bold text-bg-dark transition hover:brightness-110 cursor-pointer whitespace-nowrap"
                  >
                    Áp dụng
                  </button>
                </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={imageOrientation}
                      onChange={(e) => setImageOrientation(e.target.value as 'auto' | 'white' | 'black')}
                      disabled={predictingFen}
                      aria-label="Góc nhìn của ảnh bàn cờ"
                      className="h-8 min-w-0 rounded-lg border border-white/10 bg-bg-dark px-2 text-xs font-semibold text-gray-200 outline-none focus:border-brand-primary/70"
                    >
                      <option value="auto">Ảnh: Tự nhận diện hướng</option>
                      <option value="white">Ảnh: Trắng ở dưới</option>
                      <option value="black">Ảnh: Đen ở dưới</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void pasteImageFromClipboard()}
                      disabled={predictingFen}
                      title="Dán ảnh từ clipboard (Ctrl+V)"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-bold text-gray-200 transition hover:border-white/20 hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Clipboard size={14}/> Dán ảnh
                    </button>
                    <label className="relative inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand-primary/40 bg-brand-primary/10 px-3 text-xs font-bold text-[#b9d59a] transition hover:bg-brand-primary/20 cursor-pointer whitespace-nowrap">
                    {predictingFen ? (
                      <>
                        <span className="animate-spin text-sm">⏳</span>
                        <span>AI đang phân tích ảnh...</span>
                      </>
                    ) : (
                      <>
                        <Camera size={14}/>
                        <span>Upload ảnh bàn cờ</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={predictingFen}
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {fenMessage && (
                <div className={`mt-2 rounded-md px-3 py-1.5 text-xs font-semibold flex items-center justify-between transition-all ${
                  fenMessage.type === 'success' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'
                }`}>
                  <span>{fenMessage.text}</span>
                  <button onClick={() => setFenMessage(null)} className="ml-2 text-gray-400 hover:text-white cursor-pointer">✕</button>
                </div>
              )}
            </details>
          </div>

          {!initialFenRef.current.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') ? (
            <div className="mt-3 pt-3 border-t border-border-dark/60 text-center">
              <div className="rounded-lg border border-purple-500/30 bg-purple-500/10 p-3 text-xs text-purple-200">
                💡 <strong>Thế cờ FEN tùy chỉnh</strong>: Bạn có thể đi các nước cờ, sử dụng nút <strong>Hoàn lui (←) / Hoàn tới (→)</strong> và <strong>Gợi ý Stockfish (Bật/Tắt)</strong>.
              </div>
            </div>
          ) : (
            <div className="mt-3 pt-3 border-t border-border-dark/60">
              <button
                onClick={handleAnalyzeGame}
                disabled={analyzingGame || timeline.length === 0}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 px-4 flex items-center justify-center gap-2 cursor-pointer shadow-lg disabled:opacity-40 transition-all hover:scale-[1.01]"
              >
                {analyzingGame ? (
                  <span className="flex items-center gap-2">
                    <span className="animate-spin text-lg">⏳</span> Đang phân tích ván đấu...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <span className="text-lg">🔍</span> Phân tích ván đấu này
                  </span>
                )}
              </button>
              {timeline.length === 0 && (
                <p className="mt-2 text-center text-xs text-gray-500">Thực hiện ít nhất 1 nước đi để bật phân tích.</p>
              )}
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}

async function analyzeOnline(fen: string): Promise<PositionAnalysis> {
  const response = await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=1`, { signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error('Chessify Stockfish Cloud chưa có dữ liệu cho vị trí này');
  const data = await response.json(); const pv = data.pvs?.[0]; const uci = String(pv?.moves || '').split(/\s+/)[0];
  if (!uci) throw new Error('Chessify Stockfish Cloud không trả về nước đi');
  const chess = new Chess(fen); const move = chess.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4] || 'q'});
  const score: EngineScore | undefined = typeof pv?.mate === 'number'
    ? { type: 'mate', value: pv.mate }
    : typeof pv?.cp === 'number'
      ? { type: 'cp', value: pv.cp }
      : undefined;
  return { bestMoveUci: uci, bestMove: move?.san || uci, depth: Number(data.depth || pv.depth || 0), score };
}

function getGameEnding(chess: Chess): string | null {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 'Đen thắng bằng chiếu bí' : 'Trắng thắng bằng chiếu bí';
  if (chess.isStalemate()) return 'Hòa do hết nước đi hợp lệ';
  if (chess.isInsufficientMaterial()) return 'Hòa do không đủ vật chất chiếu bí';
  if (chess.isThreefoldRepetition()) return 'Hòa do lặp lại vị trí ba lần';
  if (chess.isDrawByFiftyMoves()) return 'Hòa theo luật 50 nước';
  if (chess.isDraw()) return 'Ván đấu hòa';
  return null;
}

function renderBoardPiece(pieceType: string) {
  const Piece = defaultPieces[pieceType as keyof typeof defaultPieces];
  return Piece ? <Piece svgStyle={{ width: '100%', height: '100%' }} /> : null;
}

function compressRank(rank: string): string { let out='', empty=0; for (const ch of rank) { if (ch===' ') empty++; else { if(empty){out+=empty;empty=0;} out+=ch; } } if(empty) out+=empty; return out; }
function expandPlacement(placement: string): string[] | null {
  const ranks = placement.split('/');
  if (ranks.length !== 8) return null;
  const expanded = ranks.map((rank) => {
    let row = '';
    for (const char of rank) {
      if (/^[1-8]$/.test(char)) row += ' '.repeat(Number(char));
      else if (/^[prnbqkPRNBQK]$/.test(char)) row += char;
      else return '';
    }
    return row;
  });
  return expanded.every((rank) => rank.length === 8) ? expanded : null;
}
function getPlacementPiece(placement: string, square: string): { color: 'w'|'b'; type: 'k'|'q'|'r'|'b'|'n'|'p' } | null {
  const ranks = expandPlacement(placement); const file = 'abcdefgh'.indexOf(square[0]); const row = 8 - Number(square[1]);
  if (!ranks || file < 0 || row < 0 || row > 7) return null;
  const symbol = ranks[row][file];
  if (!symbol || symbol === ' ') return null;
  return { color: symbol === symbol.toUpperCase() ? 'w' : 'b', type: symbol.toLowerCase() as 'k'|'q'|'r'|'b'|'n'|'p' };
}
function placementToBoardPosition(placement: string): Record<string, { pieceType: string }> {
  const ranks = expandPlacement(placement); const position: Record<string, { pieceType: string }> = {};
  if (!ranks) return position;
  for (let row=0; row<8; row++) for (let file=0; file<8; file++) {
    const symbol = ranks[row][file]; if (symbol === ' ') continue;
    const color = symbol === symbol.toUpperCase() ? 'w' : 'b';
    position[`${'abcdefgh'[file]}${8-row}`] = { pieceType: `${color}${symbol.toUpperCase()}` };
  }
  return position;
}

function createPendingBoardPosition(fen: string, pending: PendingPromotion): Record<string, { pieceType: string }> {
  let placement = editPlacement(fen.split(' ')[0], pending.from, ' ');
  placement = editPlacement(placement, pending.to, pending.color === 'w' ? 'P' : 'p');
  return placementToBoardPosition(placement);
}
function validateSetupPlacement(placement: string): string | null {
  const ranks = expandPlacement(placement);
  if (!ranks) return 'FEN nhận diện có cấu trúc bàn cờ không hợp lệ.';
  const pieces = ranks.join('').replace(/ /g, '');
  if ((pieces.match(/K/g) || []).length !== 1 || (pieces.match(/k/g) || []).length !== 1) return 'Mỗi bên phải có đúng một Vua.';
  if (/[Pp]/.test(ranks[0]) || /[Pp]/.test(ranks[7])) return 'Tốt không được nằm ở hàng 1 hoặc hàng 8.';
  if ((pieces.match(/P/g) || []).length > 8 || (pieces.match(/p/g) || []).length > 8) return 'Mỗi bên không được có quá 8 Tốt.';
  if ((pieces.match(/[A-Z]/g) || []).length > 16 || (pieces.match(/[a-z]/g) || []).length > 16) return 'Mỗi bên không được có quá 16 quân.';
  return null;
}
function editPlacement(placement: string, square: string, piece: string): string {
  const rows=placement.split('/'); const rank=8-Number(square[1]); const file='abcdefgh'.indexOf(square[0]); if(rank<0||rank>7||file<0)return placement;
  let chars=''; for(const ch of rows[rank]) chars+=/\d/.test(ch)?' '.repeat(Number(ch)):ch; const arr=chars.padEnd(8,' ').split(''); arr[file]=piece; rows[rank]=compressRank(arr.join('')); return rows.join('/');
}
