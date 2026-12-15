import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess, type Square } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { BarChart3, Flag, Handshake, Loader2, RefreshCw, RotateCcw, X } from 'lucide-react';
import ResizableBoard from '../components/chess/ResizableBoard';
import PromotionPicker from '../components/chess/PromotionPicker';
import { Button } from '../components/ui/Button';
import { api, getErrorMessage } from '../lib/api';
import { requiresPromotion, type PendingPromotion, type PromotionPiece } from '../lib/promotion';
import { formatClock, formatTimeControl, request, speedOf, useOnline, type Color, type OnlineSeat, type OnlineState } from '../lib/online';

const LIGHT = '#eeeed2';
const DARK = '#769656';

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
  const movesEndRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    const onState = (next: OnlineState) => { if (next.id === gameId) applyState(next); };
    const onStart = ({ gameId: next }: { gameId: string }) => { if (next !== gameId) navigate(`/online/game/${next}`); };
    socket.on('game:state', onState);
    socket.on('game:start', onStart);
    return () => { socket.off('game:state', onState); socket.off('game:start', onStart); };
  }, [socket, gameId, applyState, navigate]);

  const running = state?.status === 'playing';
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => { movesEndRef.current?.scrollIntoView({ block: 'nearest' }); }, [state?.moves.length]);

  const fen = optimisticFen ?? state?.fen ?? new Chess().fen();
  const chess = useMemo(() => new Chess(fen), [fen]);
  const orientation: 'white' | 'black' = ((myColor ?? 'w') === 'w') !== flipped ? 'white' : 'black';
  const myTurn = Boolean(state && myColor && state.status === 'playing' && state.turn === myColor && !optimisticFen);

  // Tab title shows whose turn it is (handy when the game is in a background tab).
  useEffect(() => {
    const original = document.title;
    if (state?.status === 'playing') document.title = myTurn ? '● Đến lượt bạn — ChessVision' : 'Đang chờ đối thủ — ChessVision';
    else if (state?.status === 'ended') document.title = `Ván đã kết thúc (${state.result}) — ChessVision`;
    return () => { document.title = original; };
  }, [myTurn, state?.status, state?.result]);

  const clockMs = (color: Color) => {
    if (!state) return 0;
    const base = color === 'w' ? state.clock.whiteMs : state.clock.blackMs;
    return state.clock.running === color ? Math.max(0, base - (now - receivedAt)) : base;
  };

  const sendMove = async (from: string, to: string, promotion?: PromotionPiece) => {
    const preview = new Chess(fen);
    try {
      preview.move({ from: from as Square, to: to as Square, promotion });
    } catch {
      return false;
    }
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

  const tryMove = (from: string, to: string): boolean => {
    if (!myTurn) return false;
    const piece = chess.get(from as Square);
    if (!piece || piece.color !== myColor) return false;
    const legal = chess.moves({ square: from as Square, verbose: true }).filter((move) => move.to === to);
    if (!legal.length) return false;
    if (requiresPromotion(piece, to)) {
      setPendingPromotion({ from, to, color: piece.color });
      return false;
    }
    void sendMove(from, to);
    return true;
  };

  const onSquareClick = ({ square }: { square: string }) => {
    if (!myTurn || pendingPromotion) return;
    const piece = chess.get(square as Square);
    if (selected && selected !== square) {
      if (tryMove(selected, square)) return;
      if (piece?.color === myColor) return setSelected(square);
      return setSelected(null);
    }
    setSelected(piece?.color === myColor && selected !== square ? square : null);
  };

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    const last = optimisticFen ? null : state?.lastMove;
    if (last) {
      styles[last.from] = { backgroundColor: 'rgba(255, 214, 10, 0.38)' };
      styles[last.to] = { backgroundColor: 'rgba(255, 214, 10, 0.5)' };
    }
    if (chess.inCheck()) {
      const king = chess.board().flat().find((p) => p && p.type === 'k' && p.color === chess.turn());
      if (king) styles[king.square] = { ...styles[king.square], background: 'radial-gradient(circle, rgba(235,64,52,.9) 0%, rgba(235,64,52,.45) 45%, transparent 75%)' };
    }
    if (selected) {
      styles[selected] = { ...styles[selected], backgroundColor: 'rgba(127, 166, 80, 0.55)' };
      for (const move of chess.moves({ square: selected as Square, verbose: true })) {
        styles[move.to] = {
          ...styles[move.to],
          background: move.captured
            ? 'radial-gradient(circle, transparent 58%, rgba(0,0,0,.28) 60%)'
            : 'radial-gradient(circle, rgba(0,0,0,.24) 22%, transparent 24%)',
        };
      }
    }
    return styles;
  }, [chess, selected, state?.lastMove, optimisticFen]);

  const drawAction = (action: 'offer' | 'accept' | 'decline') => void request('game:draw', { gameId, action });
  const resign = async () => { setConfirmResign(false); await request('game:resign', { gameId }); };

  const analyzeGame = async () => {
    if (!state) return;
    setAnalyzing(true);
    try {
      const replay = new Chess();
      replay.setHeader('Event', 'ChessVision Online');
      replay.setHeader('White', state.white.name);
      replay.setHeader('Black', state.black.name);
      replay.setHeader('Result', state.result);
      replay.setHeader('TimeControl', `${state.timeControl.initial}+${state.timeControl.increment}`);
      for (const san of state.moves) replay.move(san);
      const response = await api.post('/api/games/analyze', { pgn: replay.pgn() });
      navigate(`/analysis/${response.data.data.game.id}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Không phân tích được ván này'));
    } finally {
      setAnalyzing(false);
    }
  };

  const playAgain = () => navigate('/online', { state: { seek: state?.timeControl } });

  if (error && !state) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-white/[0.08] bg-[#232323] p-8 text-center">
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
  const movePairs: Array<[number, string, string | undefined]> = [];
  for (let i = 0; i < state.moves.length; i += 2) movePairs.push([i / 2 + 1, state.moves[i], state.moves[i + 1]]);

  return (
    <div className="ui-fade-in">
      <main className="mx-auto flex max-w-[1400px] flex-wrap items-start justify-center gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <PlayerBar seat={seat(topColor)} color={topColor} ms={clockMs(topColor)} active={state.clock.running === topColor} isMe={myColor === topColor} />
          <ResizableBoard
            storageId="online"
            reserveHeight={240}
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
              position: fen,
              boardOrientation: orientation,
              animationDurationInMs: 150,
              showAnimations: true,
              dragActivationDistance: 2,
              allowDragging: myTurn && !pendingPromotion,
              canDragPiece: ({ piece }: { piece: { pieceType: string } }) => myTurn && piece.pieceType[0] === myColor,
              onPieceDrop: ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
              onSquareClick,
              squareStyles,
              draggingPieceStyle: { filter: 'drop-shadow(0 10px 12px rgba(0,0,0,.38))', transform: 'scale(1.07)' },
              draggingPieceGhostStyle: { opacity: 0.22 },
              boardStyle: { width: '100%', height: '100%' },
              darkSquareStyle: { backgroundColor: DARK },
              lightSquareStyle: { backgroundColor: LIGHT },
            }} />
          </ResizableBoard>
          <PlayerBar seat={seat(bottomColor)} color={bottomColor} ms={clockMs(bottomColor)} active={state.clock.running === bottomColor} isMe={myColor === bottomColor} />
        </div>

        <aside className="flex w-full min-w-[280px] max-w-[400px] flex-1 flex-col gap-3 self-stretch">
          <div className="rounded-xl border border-white/[0.08] bg-[#232323] p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-lg font-bold text-white">{formatTimeControl(state.timeControl)} <span className="text-sm font-medium text-[#999]">· {speedOf(state.timeControl)}</span></div>
                <div className="text-xs text-[#888]">{myColor ? `Bạn cầm quân ${myColor === 'w' ? 'Trắng' : 'Đen'}` : 'Đang xem ván đấu'}</div>
              </div>
              <button type="button" onClick={() => setFlipped((v) => !v)} title="Xoay bàn cờ" aria-label="Xoay bàn cờ" className="rounded-lg p-2 text-[#999] transition hover:bg-white/[0.06] hover:text-white"><RefreshCw size={17} /></button>
            </div>
            {!connected && <div className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">Mất kết nối, đang kết nối lại… Đồng hồ vẫn chạy.</div>}
            {state.status === 'playing' && state.clock.firstMoveDeadlineMs != null && (
              <div className="mt-3 rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-xs text-sky-200">
                {state.turn === myColor ? 'Bạn' : 'Đối thủ'} cần đi nước đầu trong {Math.max(0, Math.ceil((state.clock.firstMoveDeadlineMs - (now - receivedAt)) / 1000))} giây, nếu không ván sẽ bị hủy.
              </div>
            )}
            {state.status === 'playing' && myColor && (
              <div className={`mt-3 rounded-lg px-3 py-2 text-center text-sm font-semibold ${myTurn ? 'bg-[#7FA650]/15 text-[#b7d798]' : 'bg-white/[0.04] text-[#999]'}`}>
                {myTurn ? 'Đến lượt bạn' : 'Đang chờ đối thủ đi…'}
              </div>
            )}
          </div>

          <div className="flex min-h-40 flex-1 flex-col rounded-xl border border-white/[0.08] bg-[#232323]">
            <div className="border-b border-white/[0.06] px-4 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#777]">Nước đi</div>
            <div className="max-h-72 flex-1 overflow-y-auto px-2 py-2 font-mono text-sm">
              {movePairs.length === 0 && <div className="px-2 py-4 text-center font-sans text-xs text-[#777]">Chưa có nước đi nào</div>}
              {movePairs.map(([number, white, black]) => (
                <div key={number} className="grid grid-cols-[2.5rem_1fr_1fr] rounded px-2 py-0.5 odd:bg-white/[0.02]">
                  <span className="text-[#666]">{number}.</span>
                  <span className="text-white">{white}</span>
                  <span className="text-white">{black || ''}</span>
                </div>
              ))}
              <div ref={movesEndRef} />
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
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" icon={<Handshake size={16} />} disabled={Boolean(iOfferedDraw) || plies < 2} onClick={() => drawAction('offer')} title={plies < 2 ? 'Cần đi ít nhất một nước mỗi bên' : undefined}>
                {iOfferedDraw ? 'Đã xin hòa' : 'Xin hòa'}
              </Button>
              {confirmResign ? (
                <div className="flex gap-1">
                  <Button variant="danger" className="flex-1 px-2" onClick={() => void resign()}>{plies < 2 ? 'Hủy?' : 'Chắc chắn?'}</Button>
                  <Button variant="ghost" className="px-2" aria-label="Không" onClick={() => setConfirmResign(false)}><X size={16} /></Button>
                </div>
              ) : (
                <Button variant="danger" icon={plies < 2 ? <X size={16} /> : <Flag size={16} />} onClick={() => setConfirmResign(true)}>
                  {plies < 2 ? 'Hủy ván' : 'Xin thua'}
                </Button>
              )}
            </div>
          )}

          {ended && (
            <div className="grid grid-cols-2 gap-2">
              {plies >= 2 && <Button variant="primary" icon={<BarChart3 size={16} />} loading={analyzing} onClick={() => void analyzeGame()}>Phân tích</Button>}
              <Button variant="secondary" icon={<RotateCcw size={16} />} onClick={playAgain}>Ván mới</Button>
            </div>
          )}
          {error && <div role="alert" className="rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-xs text-[#ef8d89]">{error}</div>}
        </aside>
      </main>

      {ended && !resultDismissed && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4 backdrop-blur-[2px]" onClick={() => setResultDismissed(true)}>
          <div role="dialog" aria-modal="true" aria-labelledby="result-title" className="ui-surface-enter w-full max-w-sm rounded-2xl border border-white/10 bg-[#232323] p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div id="result-title" className={`text-2xl font-extrabold ${iWon ? 'text-[#a8ca82]' : 'text-white'}`}>{resultTitle}</div>
            <div className="mt-1 text-sm text-[#999]">{state.termination}</div>
            {state.result !== '*' && <div className="mt-3 font-mono text-lg text-white">{state.result}</div>}
            <div className="mt-5 grid gap-2">
              {plies >= 2 && <Button variant="primary" icon={<BarChart3 size={16} />} loading={analyzing} onClick={() => void analyzeGame()}>Phân tích ván này</Button>}
              <Button variant="secondary" icon={<RotateCcw size={16} />} onClick={playAgain}>Tìm ván mới</Button>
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
            <span className={`h-2 w-2 shrink-0 rounded-full ${seat.connected ? 'bg-[#7FA650]' : 'bg-[#666]'}`} title={seat.connected ? 'Đang online' : 'Mất kết nối'} />
            <span className="truncate">{seat.name}</span>
            {isMe && <span className="text-xs font-normal text-[#888]">(bạn)</span>}
          </div>
          <div className="text-[11px] text-[#777]">{seat.isGuest ? 'Khách' : 'Thành viên'}</div>
        </div>
      </div>
      <div
        className={`min-w-[6.5rem] rounded-lg px-3 py-1.5 text-right font-mono text-2xl font-bold tabular-nums transition ${active ? (low ? 'bg-[#D9534F] text-white' : 'bg-white text-[#151515]') : 'bg-[#2c2c2c] text-[#aaa]'}`}
        aria-label={`Đồng hồ ${color === 'w' ? 'Trắng' : 'Đen'}`}
      >
        {formatClock(ms)}
      </div>
    </div>
  );
}
