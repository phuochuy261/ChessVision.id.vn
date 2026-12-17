import { BOARD_SQUARE_STYLES } from '../lib/boardThemes';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess, type Square } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { BarChart3, Flag, Handshake, Loader2, Maximize2, Minimize2, RefreshCw, RotateCcw, Trophy, X } from 'lucide-react';
import { FullscreenButton, useFullscreen } from '../components/layout/Fullscreen';
import ResizableBoard from '../components/chess/ResizableBoard';
import PromotionPicker from '../components/chess/PromotionPicker';
import { Button } from '../components/ui/Button';
import { getErrorMessage } from '../lib/api';
import { requiresPromotion, type PendingPromotion, type PromotionPiece } from '../lib/promotion';
import { canClickWith, canDragWith, premoveLimit, useBoardPrefs } from '../lib/boardPrefs';
import { addMoveHints, PREMOVE_STYLE, SELECTED_STYLE } from '../lib/moveHints';
import { addPremove, applyPremoves, boardFromFen, MAX_PREMOVES, premoveDestinations, resolvePremove, toPositionObject, touchesPremove, type Premove } from '../lib/premove';
import { endedByMate, playMoveSound, playSound } from '../lib/sound';
import { useKingWarning } from '../lib/kingWarning';
import { Chess960Game } from '../lib/chess960';
import { formatClock, formatTimeControl, request, speedOf, useOnline, type Color, type OnlineSeat, type OnlineState } from '../lib/online';
import { analyzeGame as runGameAnalysis } from '../lib/gameAnalysis';


export default function OnlineGame() {
  const { gameId = '' } = useParams();
  const navigate = useNavigate();
  const { socket, connected } = useOnline();
  const [state, setState] = useState<OnlineState | null>(null);
  const [receivedAt, setReceivedAt] = useState(Date.now());
  const [myColor, setMyColor] = useState<Color | null>(null);
  const [error, setError] = useState('');
  const [optimisticFen, setOptimisticFen] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [resultDismissed, setResultDismissed] = useState(false);
  const movesBoxRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen();

  const applyState = useCallback((next: OnlineState) => {
    setState(next);
    setReceivedAt(Date.now());
    setOptimisticFen(null);
  }, []);

  // Join (and re-join after reconnecting) the game room.
  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    request<{ ok: boolean; error?: string; color: Color | null; state: OnlineState }>('game:join', { gameId })
      .then((response) => {
        if (cancelled) return;
        if (!response.ok) return setError(response.error || 'Không vào được ván cờ');
        setError('');
        setMyColor(response.color);
        applyState(response.state);
      })
      .catch((err) => !cancelled && setError(err.message));
    return () => { cancelled = true; };
  }, [connected, gameId, applyState]);

  // Leaving this page only stops the board updates: the player is still on the site, so the
  // game goes on as normal. Only closing the site (every tab) counts as leaving.
  useEffect(() => () => { socket.emit('game:leave', { gameId }); }, [socket, gameId]);

  useEffect(() => {
    const onState = (next: OnlineState) => { if (next.id === gameId) applyState(next); };
    const onStart = ({ gameId: next }: { gameId: string }) => { if (next !== gameId) navigate(`/online/game/${next}`); };
    socket.on('game:state', onState);
    socket.on('game:start', onStart);
    return () => { socket.off('game:state', onState); socket.off('game:start', onStart); };
  }, [socket, gameId, applyState, navigate]);

  const running = state?.status === 'playing';
  // Closing or reloading the tab mid-game: ask first.
  const playingAsPlayer = running && Boolean(myColor);
  useEffect(() => {
    if (!playingAsPlayer) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [playingAsPlayer]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [running]);

  // Keep the latest move visible by scrolling the move list itself — never the page
  // (scrollIntoView moved the whole page on phones, where the list sits under the board).
  useEffect(() => { const box = movesBoxRef.current; if (box) box.scrollTop = box.scrollHeight; }, [state?.moves.length]);

  const fen = optimisticFen ?? state?.fen ?? new Chess().fen();
  const is960 = state?.variant === 'chess960';
  const rights = state?.castlingRights;
  /** Rules for the shown position: chess.js, or the Chess960 layer (castling onto the rook). */
  const makeBoard = useCallback((position: string) => (is960 ? new Chess960Game(position, rights ?? []) : new Chess(position)), [is960, rights]);
  const chess = useMemo(() => makeBoard(fen), [fen, makeBoard]);
  const orientation: 'white' | 'black' = ((myColor ?? 'w') === 'w') !== flipped ? 'white' : 'black';
  const paused = Boolean(state?.pause && state.status === 'playing');
  const myTurn = Boolean(state && myColor && state.status === 'playing' && !paused && state.turn === myColor && !optimisticFen);

  // Tab title shows whose turn it is (handy when the game is in a background tab).
  useEffect(() => {
    const original = document.title;
    if (state?.status === 'playing') document.title = !myColor ? 'Đang xem ván đấu — ChessVision' : myTurn ? '● Đến lượt bạn — ChessVision' : 'Đang chờ đối thủ — ChessVision';
    else if (state?.status === 'ended') document.title = `Ván đã kết thúc (${state.result}) — ChessVision`;
    return () => { document.title = original; };
  }, [myTurn, myColor, state?.status, state?.result]);

  // Phones: keep the screen on during a game, and buzz briefly when it becomes your turn.
  const playing = state?.status === 'playing';
  useEffect(() => {
    if (!playing || !('wakeLock' in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let stopped = false;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
        .request('screen').then((l) => { if (stopped) void l.release(); else lock = l; }).catch(() => undefined);
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => { stopped = true; document.removeEventListener('visibilitychange', acquire); void lock?.release().catch(() => undefined); };
  }, [playing]);
  const wasMyTurn = useRef(myTurn);
  useEffect(() => {
    if (myTurn && !wasMyTurn.current && (state?.moves.length ?? 0) > 0 && window.matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(35);
    wasMyTurn.current = myTurn;
  }, [myTurn, state?.moves.length]);

  const clockMs = (color: Color) => {
    if (!state) return 0;
    const base = color === 'w' ? state.clock.whiteMs : state.clock.blackMs;
    return state.clock.running === color ? Math.max(0, base - (now - receivedAt)) : base;
  };

  const prefs = useBoardPrefs();
  const [premoves, setPremoves] = useState<Premove[]>([]);
  const canPlay = Boolean(state && myColor && state.status === 'playing' && !paused);
  const premoveMode = canPlay && !myTurn && prefs.premove;
  const ownSoundAt = useRef<number | null>(null);
  const kingWarning = useKingWarning();
  // The board as it will look after the queued premoves (what the player sees and premoves from).
  // Turning premove off in Settings drops whatever is queued.
  useEffect(() => { if (!prefs.premove) setPremoves([]); }, [prefs.premove]);
  const virtualBoard = useMemo(() => applyPremoves(boardFromFen(fen), premoves), [fen, premoves]);

  const sendMove = async (from: string, to: string, promotion?: PromotionPiece) => {
    const preview = makeBoard(fen);
    let san = '';
    try {
      const played = preview.move({ from: from as Square, to: to as Square, promotion });
      if (!played) return false;
      san = played.san;
    } catch {
      return false;
    }
    playMoveSound(san);
    ownSoundAt.current = (state?.moves.length ?? 0) + 1;
    setOptimisticFen(preview.fen());
    setSelected(null);
    const response = await request<{ ok: boolean; error?: string }>('game:move', { gameId, from, to, promotion }).catch((err) => ({ ok: false, error: err.message as string }));
    if (!response.ok) {
      setOptimisticFen(null);
      setError(response.error || 'Nước đi không được chấp nhận');
      window.setTimeout(() => setError(''), 2500);
    }
    return true;
  };

  /** 'played' = move sent, 'premove' = queued for the next turn, 'none' = not a valid target. */
  const tryMove = (from: string, to: string): 'played' | 'premove' | 'none' => {
    if (myTurn) {
      const piece = chess.get(from as Square);
      if (!piece || piece.color !== myColor) return 'none';
      const legal = chess.moves({ square: from as Square, verbose: true }).some((move) => move.to === to);
      if (!legal) {
        // Moved another piece while in check (or a pinned one): flash the king as usual.
        if (kingWarning.check(fen, from, to)) setSelected(null);
        return 'none';
      }
      if (requiresPromotion(piece, to)) {
        setPendingPromotion({ from, to, color: piece.color });
        return 'premove';
      }
      void sendMove(from, to);
      return 'played';
    }
    if (premoveMode && myColor) {
      const queue = addPremove(premoves, boardFromFen(fen), from, to, myColor, premoveLimit(prefs, MAX_PREMOVES));
      if (!queue) return 'none';
      setPremoves(queue);
      setSelected(null);
      playSound('premove');
      return 'premove';
    }
    return 'none';
  };

  // When it is our turn, play the first queued premove if it is legal in the
  // real position; otherwise cancel the whole queue .
  useEffect(() => {
    if (!premoves.length || !state) return;
    if (state.status !== 'playing') return setPremoves([]);
    if (!myTurn) return;
    const [first, ...rest] = premoves;
    const move = resolvePremove(state.fen, first);
    if (!move) {
      setPremoves([]);
      playSound('illegal');
      return;
    }
    setPremoves(rest);
    // A premoved promotion still asks which piece: never queen on the player's behalf.
    if (move.promotion && myColor) { setPendingPromotion({ from: move.from, to: move.to, color: myColor }); return; }
    void sendMove(move.from, move.to).then((sent) => { if (!sent) setPremoves([]); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn, state?.fen, state?.status]);

  // Sounds: opponent moves, game start / end, low time.
  const soundCount = useRef<number | null>(null);
  const lastStatus = useRef<string | null>(null);
  const lowTimeWarned = useRef(false);
  useEffect(() => {
    if (!state) return;
    const count = state.moves.length;
    if (soundCount.current === null) {
      if (state.status === 'playing' && count === 0) playSound('start');
    } else if (count > soundCount.current && ownSoundAt.current !== count) {
      playMoveSound(state.moves[count - 1], 'opponent');
    }
    soundCount.current = count;
    if (lastStatus.current === 'playing' && state.status === 'ended' && !endedByMate(state.moves[count - 1])) window.setTimeout(() => playSound('end'), 200);
    lastStatus.current = state.status;
  }, [state]);
  useEffect(() => {
    if (!state || !myColor || state.clock.running !== myColor || state.clock.firstMoveDeadlineMs != null) return;
    const left = clockMs(myColor);
    if (left < 10_000 && !lowTimeWarned.current) { lowTimeWarned.current = true; playSound('lowtime'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  const onSquareClick = ({ square }: { square: string }) => {
    if (!canPlay || pendingPromotion || !canClickWith(prefs.moveMode)) return;
    const piece = myTurn ? chess.get(square as Square) : virtualBoard[square];
    // Phones: tap an empty square or a premoved piece to cancel the premoves.
    if (!myTurn && premoves.length && !selected && (!piece || piece.color !== myColor || touchesPremove(premoves, square))) return cancelPremoves();
    if (selected && selected !== square) {
      if (tryMove(selected, square) !== 'none') return;
      if (piece?.color === myColor) return setSelected(square);
      return setSelected(null);
    }
    setSelected(piece?.color === myColor && selected !== square && (myTurn || premoveMode) ? square : null);
  };

  // The board library keeps the drop handler it had when the drag started. Route drops
  // through a ref so a piece held while the opponent moves is played normally on release
  // (instead of being queued as a premove from the stale "not my turn" state).
  const dropRef = useRef<(from: string, to: string | null) => boolean>(() => false);
  dropRef.current = (from, to) => {
    setSelected(null);
    if (!to) return false;
    const result = tryMove(from, to);
    return result === 'played' || (result === 'premove' && !myTurn);
  };

  /** Right click anywhere on the board: cancel every queued premove. */
  const cancelPremoves = () => { setPremoves([]); setSelected(null); };

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    const last = optimisticFen ? null : state?.lastMove;
    if (last) {
      styles[last.from] = { backgroundColor: 'rgba(255, 214, 10, 0.38)' };
      styles[last.to] = { backgroundColor: 'rgba(255, 214, 10, 0.5)' };
    }
    if (chess.inCheck()) {
      const king = chess.board().flat().find((p) => p && p.type === 'k' && p.color === chess.turn());
      if (king) styles[king.square] = { ...styles[king.square], backgroundImage: 'radial-gradient(circle, rgba(235,64,52,.9) 0%, rgba(235,64,52,.45) 45%, transparent 75%)' };
    }
    for (const { from, to } of premoves) {
      styles[from] = { ...styles[from], ...PREMOVE_STYLE };
      styles[to] = { ...styles[to], ...PREMOVE_STYLE };
    }
    if (myTurn) addMoveHints(styles, chess, selected);
    else if (premoveMode && selected) {
      styles[selected] = { ...styles[selected], ...SELECTED_STYLE };
      for (const square of premoveDestinations(virtualBoard, selected)) {
        styles[square] = { ...styles[square], backgroundImage: 'radial-gradient(circle, rgba(0,0,0,.24) 22%, transparent 24%)' };
      }
    }
    for (const [square, style] of Object.entries(kingWarning.styles)) styles[square] = { ...styles[square], ...style };
    return styles;
  }, [chess, selected, state?.lastMove, optimisticFen, premoves, myTurn, premoveMode, virtualBoard, kingWarning.styles]);

  const drawAction = (action: 'offer' | 'accept' | 'decline') => void request('game:draw', { gameId, action });
  const resign = async () => { setConfirmResign(false); await request('game:resign', { gameId }); };

  const analyzeGame = async () => {
    if (!state) return;
    setAnalyzing(true);
    try {
      const replay = new Chess(state.startFen);
      replay.setHeader('Event', 'ChessVision Online');
      replay.setHeader('White', state.white.name);
      replay.setHeader('Black', state.black.name);
      replay.setHeader('Result', state.result);
      replay.setHeader('TimeControl', `${state.timeControl.initial}+${state.timeControl.increment}`);
      for (const san of state.moves) replay.move(san);
      const response = await runGameAnalysis(replay.pgn());
      navigate(`/analysis/${response.data.data.game.id}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Không phân tích được ván này'));
    } finally {
      setAnalyzing(false);
    }
  };

  const tournament = state?.tournament ?? null;
  const playAgain = () => tournament ? navigate(`/tournaments/${tournament.id}`) : navigate('/online', { state: { seek: state?.timeControl, variant: state?.variant === 'chess960' ? 'chess960' : 'standard' } });
  const canAbort = !tournament;

  if (error && !state) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-white/[0.08] bg-bg-panel p-8 text-center">
        <div className="text-white">{error}</div>
        <Link to="/online" className="mt-4 inline-block text-sm font-semibold text-[#a8ca82] hover:underline">Về sảnh chơi online</Link>
      </div>
    );
  }
  if (!state) {
    return <div className="flex items-center justify-center gap-2 py-20 text-sm text-[#999]"><Loader2 className="animate-spin" size={18} />Đang vào ván cờ…</div>;
  }

  const bottomColor: Color = orientation === 'white' ? 'w' : 'b';
  const topColor: Color = bottomColor === 'w' ? 'b' : 'w';
  const seat = (color: Color) => (color === 'w' ? state.white : state.black);
  const ended = state.status === 'ended';
  const plies = state.moves.length;
  const iWon = ended && myColor && ((state.result === '1-0' && myColor === 'w') || (state.result === '0-1' && myColor === 'b'));
  const resultTitle = state.result === '*' ? 'Ván bị hủy' : state.result === '1/2-1/2' ? 'Hòa' : !myColor ? (state.result === '1-0' ? 'Trắng thắng' : 'Đen thắng') : iWon ? 'Bạn thắng!' : 'Bạn thua';
  const opponentOffersDraw = state.drawOffer && myColor && state.drawOffer !== myColor;
  const iOfferedDraw = state.drawOffer && state.drawOffer === myColor;
  const awaySeconds = (ms: number) => Math.max(0, Math.ceil((ms - (now - receivedAt)) / 1000));
  const opponentColor: Color | null = myColor ? (myColor === 'w' ? 'b' : 'w') : null;
  const opponentAwayMs = opponentColor && !ended ? seat(opponentColor).awayMs : null;
  const opponentAway = opponentAwayMs != null ? { seconds: awaySeconds(opponentAwayMs), paused: state.pause?.color === opponentColor } : null;
  const movePairs: Array<[number, string, string | undefined]> = [];
  for (let i = 0; i < state.moves.length; i += 2) movePairs.push([i / 2 + 1, state.moves[i], state.moves[i + 1]]);

  return (
    <div className="ui-fade-in">
      <main className="mx-auto flex max-w-[1400px] flex-wrap items-start justify-center gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <PlayerBar seat={seat(topColor)} color={topColor} ms={clockMs(topColor)} active={state.clock.running === topColor} isMe={myColor === topColor} />
          <ResizableBoard
            storageId="online"
            reserveBelow={56}
            overlay={pendingPromotion ? (
              <PromotionPicker
                color={pendingPromotion.color}
                square={pendingPromotion.to}
                orientation={orientation}
                onSelect={(piece) => { const move = pendingPromotion; setPendingPromotion(null); void sendMove(move.from, move.to, piece); }}
              />
            ) : null}
          >
            <Chessboard options={{
              id: 'online-board',
              position: premoves.length ? toPositionObject(virtualBoard) : fen,
              boardOrientation: orientation,
              animationDurationInMs: 150,
              showAnimations: true,
              dragActivationDistance: 2,
              allowDragging: canPlay && !pendingPromotion && canDragWith(prefs.moveMode),
              canDragPiece: ({ piece }: { piece: { pieceType: string } }) => canPlay && piece.pieceType[0] === myColor,
              onPieceDrag: ({ square }: { square: string | null }) => setSelected(square),
              onPieceDrop: ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => dropRef.current(sourceSquare, targetSquare),
              onSquareClick,
              onSquareRightClick: cancelPremoves,
              squareStyles,
              draggingPieceStyle: { filter: 'drop-shadow(0 10px 12px rgba(0,0,0,.38))', transform: 'scale(1.07)' },
              draggingPieceGhostStyle: { opacity: 0.22 },
              boardStyle: { width: '100%', height: '100%' },
              ...BOARD_SQUARE_STYLES,
            }} />
          </ResizableBoard>
          <PlayerBar seat={seat(bottomColor)} color={bottomColor} ms={clockMs(bottomColor)} active={state.clock.running === bottomColor} isMe={myColor === bottomColor} />
          {/* Phones: the game actions right under the board, no scrolling. */}
          <div className="grid grid-cols-4 gap-1.5 lg:hidden">
            {myColor && !ended ? (
              confirmResign ? (
                <>
                  <button type="button" onClick={() => void resign()} className="col-span-2 rounded-xl bg-[#D9534F] py-2.5 text-xs font-bold text-white">{plies < 2 && canAbort ? 'Hủy ván?' : 'Chắc chắn xin thua?'}</button>
                  <button type="button" onClick={() => setConfirmResign(false)} className="col-span-2 rounded-xl border border-white/10 bg-bg-panel py-2.5 text-xs font-semibold text-[#ccc]">Không</button>
                </>
              ) : (
                <>
                  <MobileAction icon={<Handshake size={18} />} label={iOfferedDraw ? 'Đã xin' : 'Xin hòa'} disabled={Boolean(iOfferedDraw) || plies < 2} onClick={() => drawAction('offer')} />
                  <MobileAction icon={plies < 2 && canAbort ? <X size={18} /> : <Flag size={18} />} label={plies < 2 && canAbort ? 'Hủy ván' : 'Xin thua'} danger onClick={() => setConfirmResign(true)} />
                  <MobileAction icon={<RefreshCw size={18} />} label="Xoay" onClick={() => setFlipped((v) => !v)} />
                  {fullscreen.supported
                    ? <MobileAction icon={fullscreen.active ? <Minimize2 size={18} /> : <Maximize2 size={18} />} label={fullscreen.active ? 'Thu nhỏ' : 'Toàn màn'} onClick={fullscreen.toggle} />
                    : <MobileAction icon={<BarChart3 size={18} />} label="Nước đi" onClick={() => movesBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />}
                </>
              )
            ) : null}
          </div>
        </div>

        <aside className="flex w-full min-w-[280px] max-w-[400px] flex-1 flex-col gap-3 self-stretch">
          <div className="rounded-xl border border-white/[0.08] bg-bg-panel p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-lg font-bold text-white">{formatTimeControl(state.timeControl)} <span className="text-sm font-medium text-[#999]">· {speedOf(state.timeControl)}</span>{state.variant !== 'standard' && <span className="ml-2 rounded-md bg-brand-primary/15 px-1.5 py-0.5 align-middle text-[11px] font-bold text-[#a8ca82]">{state.variant === 'chess960' ? 'Chess960' : 'Thế cờ tùy chỉnh'}</span>}</div>
                <div className="text-xs text-[#888]">{myColor ? `Bạn cầm quân ${myColor === 'w' ? 'Trắng' : 'Đen'}` : 'Đang xem ván đấu'}</div>
                {tournament && <Link to={`/tournaments/${tournament.id}`} className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-xs font-semibold text-amber-200 hover:underline"><Trophy size={12} className="shrink-0" />{tournament.name}{tournament.round ? ` · Vòng ${tournament.round}` : ''}</Link>}
              </div>
              <button type="button" onClick={() => setFlipped((v) => !v)} title="Xoay bàn cờ" aria-label="Xoay bàn cờ" className="rounded-lg p-2 text-[#999] transition hover:bg-white/[0.06] hover:text-white"><RefreshCw size={17} /></button>
            </div>
            <div className="mt-3 hidden lg:block"><FullscreenButton className="w-full justify-center" /></div>
            {!connected && <div className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">Mất kết nối, đang kết nối lại… Hãy quay lại trong 30 giây để không bị xử thua.</div>}
            {state.status === 'playing' && myColor && (seat(myColor).leavesLeft ?? 3) < 3 && (
              <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-[#aaa]">
                Bạn đã rời trận {3 - (seat(myColor).leavesLeft ?? 3)}/3 lần. {seat(myColor).leavesLeft === 0 ? 'Rời thêm lần nữa sẽ bị xử thua ngay.' : 'Rời quá 3 lần sẽ bị xử thua ngay.'}
              </div>
            )}
            {opponentAway && <OpponentAway seconds={opponentAway.seconds} paused={opponentAway.paused} />}
            {state.status === 'playing' && state.clock.firstMoveDeadlineMs != null && (
              <div className="mt-3 rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-xs text-sky-200">
                {state.turn === myColor ? 'Bạn' : 'Đối thủ'} cần đi nước đầu trong {Math.max(0, Math.ceil((state.clock.firstMoveDeadlineMs - (now - receivedAt)) / 1000))} giây, nếu không {tournament ? 'sẽ bị xử thua' : 'ván sẽ bị hủy'}.
              </div>
            )}
            {state.status === 'playing' && myColor && (
              <div className={`mt-3 rounded-lg px-3 py-2 text-center text-sm font-semibold ${myTurn ? 'bg-brand-primary/15 text-[#b7d798]' : 'bg-white/[0.04] text-[#999]'}`}>
                {myTurn ? 'Đến lượt bạn' : premoves.length ? `${premoves.length} premove: ${premoves.map((p) => `${p.from}→${p.to}`).join(', ')} · chuột phải hoặc chạm ô trống để hủy`  : 'Đang chờ đối thủ đi…'}
              </div>
            )}
          </div>

          <div className="flex min-h-40 flex-1 flex-col rounded-xl border border-white/[0.08] bg-bg-panel">
            <div className="border-b border-white/[0.06] px-4 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#777]">Nước đi</div>
            <div ref={movesBoxRef} className="max-h-72 flex-1 overflow-y-auto overscroll-contain px-2 py-2 font-mono text-sm">
              {movePairs.length === 0 && <div className="px-2 py-4 text-center font-sans text-xs text-[#777]">Chưa có nước đi nào</div>}
              {movePairs.map(([number, white, black]) => (
                <div key={number} className="grid grid-cols-[2.5rem_1fr_1fr] rounded px-2 py-0.5 odd:bg-white/[0.02]">
                  <span className="text-[#666]">{number}.</span>
                  <span className="text-white">{white}</span>
                  <span className="text-white">{black || ''}</span>
                </div>
              ))}
            </div>
          </div>

          {opponentOffersDraw && !ended && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-400/30 bg-sky-400/10 p-3">
              <span className="text-sm text-sky-100">Đối thủ đề nghị hòa</span>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => drawAction('decline')}>Từ chối</Button>
                <Button variant="primary" onClick={() => drawAction('accept')}>Đồng ý</Button>
              </div>
            </div>
          )}

          {myColor && !ended && (
            <div className="hidden grid-cols-2 gap-2 lg:grid">
              <Button variant="secondary" icon={<Handshake size={16} />} disabled={Boolean(iOfferedDraw) || plies < 2} onClick={() => drawAction('offer')} title={plies < 2 ? 'Cần đi ít nhất một nước mỗi bên' : undefined}>
                {iOfferedDraw ? 'Đã xin hòa' : 'Xin hòa'}
              </Button>
              {confirmResign ? (
                <div className="flex gap-1">
                  <Button variant="danger" className="flex-1 px-2" onClick={() => void resign()}>{plies < 2 && canAbort ? 'Hủy?' : 'Chắc chắn?'}</Button>
                  <Button variant="ghost" className="px-2" aria-label="Không" onClick={() => setConfirmResign(false)}><X size={16} /></Button>
                </div>
              ) : (
                <Button variant="danger" icon={plies < 2 && canAbort ? <X size={16} /> : <Flag size={16} />} onClick={() => setConfirmResign(true)}>
                  {plies < 2 && canAbort ? 'Hủy ván' : 'Xin thua'}
                </Button>
              )}
            </div>
          )}

          {ended && (
            <div className="grid grid-cols-2 gap-2">
              {plies >= 2 && !is960 && <Button variant="primary" icon={<BarChart3 size={16} />} loading={analyzing} onClick={() => void analyzeGame()}>Phân tích</Button>}
              <Button variant="secondary" icon={tournament ? <Trophy size={16} /> : <RotateCcw size={16} />} onClick={playAgain}>{tournament ? 'Về giải đấu' : 'Ván mới'}</Button>
            </div>
          )}
          {error && <div role="alert" className="rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-xs text-[#ef8d89]">{error}</div>}
        </aside>
      </main>

      {ended && !resultDismissed && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4 backdrop-blur-[2px]" onClick={() => setResultDismissed(true)}>
          <div role="dialog" aria-modal="true" aria-labelledby="result-title" className="ui-surface-enter w-full max-w-sm rounded-2xl border border-white/10 bg-bg-panel p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div id="result-title" className={`text-2xl font-extrabold ${iWon ? 'text-[#a8ca82]' : 'text-white'}`}>{resultTitle}</div>
            <div className="mt-1 text-sm text-[#999]">{state.termination}</div>
            {state.result !== '*' && <div className="mt-3 font-mono text-lg text-white">{state.result}</div>}
            <div className="mt-5 grid gap-2">
              {plies >= 2 && !is960 && <Button variant="primary" icon={<BarChart3 size={16} />} loading={analyzing} onClick={() => void analyzeGame()}>Phân tích ván này</Button>}
              <Button variant="secondary" icon={tournament ? <Trophy size={16} /> : <RotateCcw size={16} />} onClick={playAgain}>{tournament ? 'Về bảng xếp hạng giải' : 'Tìm ván mới'}</Button>
              {tournament && myColor && <div className="text-xs text-[#999]">Ván tiếp theo của giải sẽ tự mở khi được ghép cặp.</div>}
              <Button variant="ghost" onClick={() => setResultDismissed(true)}>Xem lại bàn cờ</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PlayerBar({ seat, color, ms, active, isMe }: { seat: OnlineSeat; color: Color; ms: number; active: boolean; isMe: boolean }) {
  const low = ms < 20_000;
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-lg ${color === 'w' ? 'bg-white text-black' : 'bg-[#111] text-white ring-1 ring-white/15'}`} aria-hidden>{color === 'w' ? '♔' : '♚'}</span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-white">
            <span className={`h-2 w-2 shrink-0 rounded-full ${seat.connected ? 'bg-brand-primary' : 'bg-[#666]'}`} title={seat.connected ? 'Đang online' : 'Mất kết nối'} />
            <span className="truncate">{seat.name}</span>
            {isMe && <span className="text-xs font-normal text-[#888]">(bạn)</span>}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[#777]">
            {seat.isGuest ? 'Khách' : 'Thành viên'}
            {seat.connected && seat.pingMs != null && (
              <span title="Độ trễ mạng tới máy chủ. Thời gian nước đi nằm trên đường truyền được bù lại vào đồng hồ (tối đa 0,5 giây mỗi nước)." className={`inline-flex items-center gap-0.5 ${seat.pingMs < 250 ? 'text-[#8fad70]' : seat.pingMs < 600 ? 'text-amber-300' : 'text-[#ef8d89]'}`}>
                <span className="inline-flex items-end gap-px" aria-hidden>{[0, 1, 2].map((bar) => <span key={bar} className={`w-[3px] rounded-sm ${bar === 0 ? 'h-1.5' : bar === 1 ? 'h-2' : 'h-2.5'} ${(seat.pingMs! < 250 ? 3 : seat.pingMs! < 600 ? 2 : 1) > bar ? 'bg-current' : 'bg-current opacity-25'}`} />)}</span>
                {seat.pingMs} ms
              </span>
            )}
          </div>
        </div>
      </div>
      <div
        className={`min-w-[6.5rem] rounded-lg px-3 py-1.5 text-right font-mono text-2xl font-bold tabular-nums transition ${active ? (low ? 'bg-[#D9534F] text-white' : 'bg-white text-[#151515]') : 'bg-bg-panel-light text-[#aaa]'}`}
        aria-label={`Đồng hồ ${color === 'w' ? 'Trắng' : 'Đen'}`}
      >
        {formatClock(ms)}
      </div>
    </div>
  );
}

/** The opponent left: how long they have, and whether the clocks are stopped. */
function OpponentAway({ seconds, paused }: { seconds: number; paused: boolean }) {
  return (
    <div role="status" className="mt-3 flex items-center gap-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-amber-300/60 font-mono text-sm font-bold tabular-nums text-amber-200">{seconds}</span>
      <span className="text-xs leading-5 text-amber-100">
        <b>Đối thủ đã rời trận.</b> {paused ? 'Trận tạm dừng, đồng hồ đứng yên.' : 'Đối thủ đã hết lượt tạm dừng nên đồng hồ vẫn chạy.'} Nếu không quay lại trong {seconds} giây, đối thủ sẽ bị xử thua.
      </span>
    </div>
  );
}

function MobileAction({ icon, label, onClick, disabled, danger }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition active:scale-95 disabled:opacity-40 ${danger ? 'border-[#D9534F]/30 bg-[#D9534F]/10 text-[#ef8d89]' : 'border-white/[0.08] bg-bg-panel text-[#ccc]'}`}>
      {icon}{label}
    </button>
  );
}
