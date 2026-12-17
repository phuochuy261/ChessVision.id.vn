import type { Server as HttpServer } from "http";
import crypto from "crypto";
import { Server, Socket } from "socket.io";
import { Chess } from "chess.js";
import { verifyToken } from "../auth/jwt";
import { isAdminEmail } from "../auth/admin";
import { Chess960Game, chess960StartFen } from "../chess/chess960";
import { prisma } from "../database/prisma";
import { areFriends, attachFriendsSocket, initFriends, notifyUser } from "./friends";
import { setOnlineCounter } from "./stats";
import { attachTournamentSocket, initTournaments, onTournamentGameEnd, tournamentBlocking, type TournamentRef } from "./tournaments";

/**
 * Real-time games between two people (Socket.IO).
 *
 * The server is authoritative: it validates every move with chess.js and owns
 * both clocks (initial time + increment per move, Fischer). Clocks start after
 * each side has made a first move (like Lichess); a side that does not make its
 * first move in time aborts the game. Live games live in memory (single Render
 * instance); finished games are saved for logged-in players.
 */

type Color = "w" | "b";

interface TimeControl {
  initial: number; // seconds
  increment: number; // seconds
}

interface Identity {
  id: string; // userId or "guest:<uuid>"
  userId: string | null;
  name: string;
  isAdmin?: boolean;
}

interface Seat extends Identity {
  sockets: Set<string>;
  disconnectTimer: NodeJS.Timeout | null;
  /** Short wait before a dropped connection counts as leaving (reload, fullscreen, network blip). */
  blipTimer: NodeJS.Timeout | null;
  /** When an away player loses if they have not come back (ms epoch). */
  awayDeadline: number | null;
  /** Times this player really left the site during the game. */
  leaves: number;
}

type Variant = "standard" | "chess960" | "custom";

/** What a live game needs from its rules engine (chess.js, or Chess960Game for 960). */
interface Board {
  fen(): string;
  history(): string[];
  turn(): Color;
  inCheck(): boolean;
  board(): ({ type: string; color: Color } | null)[][];
  move(move: { from: string; to: string; promotion?: string }): { from: string; to: string } | null;
  isCheckmate(): boolean;
  isStalemate(): boolean;
  isInsufficientMaterial(): boolean;
  isThreefoldRepetition(): boolean;
  isDrawByFiftyMoves(): boolean;
  setHeader(key: string, value: string): unknown;
  pgn(): string;
}

interface GameSetup {
  variant: Variant;
  /** Start position (custom and 960); null = standard start. */
  fen: string | null;
}

interface LiveGame {
  id: string;
  white: Seat;
  black: Seat;
  chess: Board;
  variant: Variant;
  startFen: string;
  timeControl: TimeControl;
  clocks: Record<Color, number>; // remaining ms at turn start
  turnStartedAt: number;
  status: "playing" | "ended";
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
  termination: string | null;
  drawOffer: Color | null;
  lastMove: { from: string; to: string } | null;
  timer: NodeJS.Timeout | null;
  createdAt: number;
  endedAt: number | null;
  tournament: TournamentRef | null;
  lagQuota: Record<Color, number>;
  /** Clocks frozen because this player left; moves wait until they return. */
  pause: { color: Color; endsAt: number; startedAt: number; counted: boolean } | null;
  pausesUsed: Record<Color, number>;
}

interface Seek {
  identity: Identity;
  socketId: string;
  timeControl: TimeControl;
  /** "<initial>+<inc>" for standard, "960:<initial>+<inc>" for Chess960, "random" for random pairing. */
  key: string;
  variant: "standard" | "chess960" | "random";
  since: number;
}

interface Challenge {
  code: string;
  identity: Identity;
  socketId: string;
  timeControl: TimeControl;
  createdAt: number;
  setup: GameSetup;
  /** Creator's color; "random" = decided when the game starts. */
  color: Color | "random";
}

const RANDOM_DEFAULT_TC: TimeControl = { initial: 300, increment: 0 };

const FIRST_MOVE_MS = 30_000;

/*
 * Lag compensation (like Lichess): the time a move spends on the network is
 * not charged to the player's clock. The server measures each connection's
 * round trip; per move it gives back up to half of it (max LAG_MAX_PER_MOVE_MS),
 * paid from a quota that refills a little every move so it cannot be abused.
 * The same allowance delays flagging a player whose move may still be on its way.
 */
const LAG_MAX_PER_MOVE_MS = 500;
/** Every move costs at least this much, premoves included (0.1 s), so a long premove chain can still flag. */
const MIN_MOVE_COST_MS = 100;
const LAG_QUOTA_START_MS = 1000;
const LAG_QUOTA_GAIN_MS = 150;
const LAG_QUOTA_MAX_MS = 2000;
const PING_INTERVAL_MS = 4000;
const socketRtt = new Map<string, number>(); // socket id -> smoothed round trip (ms)

/** Estimated one-way delay of a seat's best connection (0 when unknown). */
function seatLag(seat: { sockets: Set<string> }): number {
  let best: number | null = null;
  for (const id of seat.sockets) {
    const rtt = socketRtt.get(id);
    if (rtt !== undefined) best = best === null ? rtt : Math.min(best, rtt);
  }
  return best === null ? 0 : Math.round(best / 2);
}
/**
 * A player who leaves the game (closes the tab, loses the connection or opens
 * another page of the site) has RECONNECT_GRACE_MS to come back or loses.
 * Meanwhile the game is paused: both clocks stop and no one can move, so the
 * opponent does not lose time to someone else's network. Each player can pause
 * a game at most MAX_PAUSES times, so leaving cannot be used to stop the clock
 * to think; after that the clock keeps running while they are away.
 */
const RECONNECT_GRACE_MS = 30_000;
/** A connection back within this long is a blip, not leaving. */
const BLIP_MS = 5_000;
/** Leaving the site more often than this during one game loses it on the spot. */
const MAX_LEAVES = 3;
const MAX_PAUSES = 2;
const ENDED_GAME_TTL_MS = 30 * 60_000;
const CHALLENGE_TTL_MS = 30 * 60_000;

const games = new Map<string, LiveGame>();
const activeGameByPlayer = new Map<string, string>();
const seeks = new Map<string, Seek>(); // by player id
const challenges = new Map<string, Challenge>();

const tcKey = (tc: TimeControl) => `${tc.initial}+${tc.increment}`;
const tcLabel = (tc: TimeControl) => `${tc.initial % 60 === 0 ? tc.initial / 60 : (tc.initial / 60).toFixed(1)}+${tc.increment}`;

function parseTimeControl(raw: any): TimeControl | null {
  const initial = Math.round(Number(raw?.initial));
  const increment = Math.round(Number(raw?.increment));
  if (!Number.isFinite(initial) || !Number.isFinite(increment)) return null;
  if (initial < 15 || initial > 3 * 60 * 60) return null;
  if (increment < 0 || increment > 180) return null;
  return { initial, increment };
}

async function identify(socket: Socket): Promise<Identity> {
  const auth = socket.handshake.auth || {};
  if (typeof auth.token === "string" && auth.token) {
    try {
      const payload = verifyToken(auth.token);
      const user = await prisma.user.findUnique({ where: { id: payload.id }, select: { id: true, name: true, email: true } });
      if (user) return { id: user.id, userId: user.id, name: user.name, isAdmin: isAdminEmail(user.email) };
    } catch {
      // fall back to guest
    }
  }
  const guestId = typeof auth.guestId === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(auth.guestId)
    ? auth.guestId
    : crypto.randomUUID();
  return { id: `guest:${guestId}`, userId: null, name: `Khách ${guestId.replace(/-/g, "").slice(-4).toUpperCase()}` };
}

function colorOf(game: LiveGame, playerId: string): Color | null {
  if (game.white.id === playerId) return "w";
  if (game.black.id === playerId) return "b";
  return null;
}

const seatOf = (game: LiveGame, color: Color) => (color === "w" ? game.white : game.black);
const other = (color: Color): Color => (color === "w" ? "b" : "w");
const plyOf = (game: LiveGame) => game.chess.history().length;
const clocksRunning = (game: LiveGame) => plyOf(game) >= 2;

function newBoard(setup: GameSetup): Board {
  if (setup.variant === "chess960") return new Chess960Game(setup.fen || chess960StartFen());
  return (setup.fen ? new Chess(setup.fen) : new Chess()) as unknown as Board;
}

/** Validates a custom start position; returns the normalized FEN or an error. */
function parseCustomFen(raw: unknown): { fen: string } | { error: string } {
  const text = String(raw || "").trim();
  if (!text || text.length > 120) return { error: "Thế cờ không hợp lệ" };
  let chess: Chess;
  try { chess = new Chess(text); } catch { return { error: "Thế cờ không hợp lệ theo luật cờ vua" }; }
  const parts = chess.fen().split(" ");
  // The side that is NOT to move may not be in check.
  try {
    const flipped = new Chess([parts[0], parts[1] === "w" ? "b" : "w", "-", "-", "0", "1"].join(" "));
    if (flipped.inCheck()) return { error: `${parts[1] === "w" ? "Đen" : "Trắng"} đang bị chiếu nhưng không tới lượt` };
  } catch { return { error: "Thế cờ không hợp lệ" }; }
  if (chess.isGameOver()) return { error: "Thế cờ này đã kết thúc (chiếu hết, hết nước hoặc không đủ quân)" };
  return { fen: chess.fen() };
}

function remaining(game: LiveGame, color: Color, now = Date.now()): number {
  if (game.pause || game.status !== "playing" || !clocksRunning(game) || game.chess.turn() !== color) return game.clocks[color];
  return Math.max(0, game.clocks[color] - (now - game.turnStartedAt));
}

function snapshot(game: LiveGame) {
  const now = Date.now();
  const seat = (s: Seat) => ({
    name: s.name, isGuest: !s.userId, connected: s.sockets.size > 0, pingMs: s.sockets.size ? seatLag(s) * 2 || null : null,
    awayMs: s.awayDeadline && game.status === "playing" ? Math.max(0, s.awayDeadline - now) : null,
    leavesLeft: Math.max(0, MAX_LEAVES - s.leaves),
  });
  return {
    id: game.id,
    fen: game.chess.fen(),
    variant: game.variant,
    startFen: game.startFen,
    castlingRights: game.chess instanceof Chess960Game ? game.chess.rights : null,
    moves: game.chess.history(),
    lastMove: game.lastMove,
    turn: game.chess.turn(),
    inCheck: game.chess.inCheck(),
    white: seat(game.white),
    black: seat(game.black),
    timeControl: game.timeControl,
    clock: {
      whiteMs: remaining(game, "w", now),
      blackMs: remaining(game, "b", now),
      running: game.status === "playing" && clocksRunning(game) && !game.pause ? game.chess.turn() : null,
      firstMoveDeadlineMs: game.status === "playing" && !clocksRunning(game)
        ? Math.max(0, FIRST_MOVE_MS - (now - game.turnStartedAt))
        : null,
    },
    status: game.status,
    result: game.result,
    termination: game.termination,
    drawOffer: game.drawOffer,
    tournament: game.tournament,
    pause: game.pause && game.status === "playing" ? { color: game.pause.color, remainingMs: Math.max(0, game.pause.endsAt - now) } : null,
    pausesLeft: { w: Math.max(0, MAX_PAUSES - game.pausesUsed.w), b: Math.max(0, MAX_PAUSES - game.pausesUsed.b) },
  };
}

function hasMatingMaterial(chess: Board, color: Color): boolean {
  const pieces = chess.board().flat().filter((p) => p && p.color === color).map((p) => p!.type);
  const nonKing = pieces.filter((t) => t !== "k");
  if (nonKing.some((t) => t === "q" || t === "r" || t === "p")) return true;
  return nonKing.length >= 2; // two minors can mate (in practice); a lone minor cannot
}

export function attachOnlineChess(httpServer: HttpServer, allowedOrigins: string[]): Server {
  const io = new Server(httpServer, {
    cors: { origin: allowedOrigins, credentials: true },
    maxHttpBufferSize: 16 * 1024,
  });

  /**
   * Every page of the site (not only the game page) learns whether its player
   * has a game in progress, and how long they have left to come back to it.
   */
  const activeSummary = (game: LiveGame, color: Color) => {
    const seat = seatOf(game, color);
    return {
      gameId: game.id,
      playing: game.status === "playing",
      color,
      opponent: seatOf(game, other(color)).name,
      awayMs: seat.awayDeadline && game.status === "playing" ? Math.max(0, seat.awayDeadline - Date.now()) : null,
      result: game.result,
      termination: game.termination,
    };
  };
  const broadcastState = (game: LiveGame) => {
    io.to(`game:${game.id}`).emit("game:state", snapshot(game));
    for (const color of ["w", "b"] as Color[]) io.to(`player:${seatOf(game, color).id}`).emit("game:active", activeSummary(game, color));
  };

  const lobbyStats = () => {
    const bySeek: Record<string, number> = {};
    for (const seek of seeks.values()) bySeek[seek.key] = (bySeek[seek.key] || 0) + 1;
    let playing = 0;
    for (const game of games.values()) if (game.status === "playing") playing++;
    return { online: io.engine.clientsCount, playing, seeks: bySeek, waiting: seeks.size };
  };
  let statsQueued = false;
  const emitLobbyStats = () => {
    if (statsQueued) return;
    statsQueued = true;
    setTimeout(() => {
      statsQueued = false;
      io.emit("lobby:stats", lobbyStats());
    }, 300);
  };

  const scheduleTimer = (game: LiveGame) => {
    if (game.timer) clearTimeout(game.timer);
    game.timer = null;
    if (game.status !== "playing" || game.pause) return;
    const turn = game.chess.turn();
    if (!clocksRunning(game)) {
      const wait = Math.max(0, FIRST_MOVE_MS - (Date.now() - game.turnStartedAt));
      game.timer = setTimeout(() => {
        if (game.status === "playing" && !clocksRunning(game)) void endGame(game, "*", "Ván bị hủy: không đi nước đầu tiên kịp thời");
      }, wait + 50);
      return;
    }
    const grace = lagAllowance(game, turn, seatLag(seatOf(game, turn)));
    game.timer = setTimeout(() => {
      if (game.status !== "playing" || game.chess.turn() !== turn) return;
      if (remaining(game, turn) + lagAllowance(game, turn, seatLag(seatOf(game, turn))) > 0) return scheduleTimer(game);
      game.clocks[turn] = 0;
      const winner = other(turn);
      if (!hasMatingMaterial(game.chess, winner)) {
        void endGame(game, "1/2-1/2", `${turn === "w" ? "Trắng" : "Đen"} hết giờ, đối thủ không đủ quân chiếu hết`);
      } else {
        void endGame(game, winner === "w" ? "1-0" : "0-1", `${turn === "w" ? "Trắng" : "Đen"} hết giờ`);
      }
    }, remaining(game, turn) + grace + 50);
  };

  /** How much network delay we may forgive this player right now. */
  const lagAllowance = (game: LiveGame, color: Color, lagMs: number) =>
    Math.max(0, Math.min(lagMs, game.lagQuota[color], LAG_MAX_PER_MOVE_MS));

  async function endGame(game: LiveGame, result: LiveGame["result"], termination: string) {
    if (game.status === "ended") return;
    // Tournament games are never aborted: the side that did not make its first move loses.
    if (game.tournament && result === "*") {
      const whiteMoved = plyOf(game) >= 1;
      result = whiteMoved ? "1-0" : "0-1";
      termination = `${whiteMoved ? "Đen" : "Trắng"} không đi nước đầu tiên (xử thua)`;
    }
    const now = Date.now();
    for (const color of ["w", "b"] as Color[]) game.clocks[color] = remaining(game, color, now);
    game.pause = null;
    game.status = "ended";
    game.result = result;
    game.termination = termination;
    game.drawOffer = null;
    game.endedAt = now;
    if (game.timer) clearTimeout(game.timer);
    game.timer = null;
    for (const seat of [game.white, game.black]) {
      if (seat.disconnectTimer) clearTimeout(seat.disconnectTimer);
      if (seat.blipTimer) clearTimeout(seat.blipTimer);
      seat.disconnectTimer = null;
      seat.blipTimer = null;
      seat.awayDeadline = null;
      if (activeGameByPlayer.get(seat.id) === game.id) activeGameByPlayer.delete(seat.id);
    }
    broadcastState(game);
    emitLobbyStats();
    setTimeout(() => games.delete(game.id), ENDED_GAME_TTL_MS).unref();
    if (game.tournament) onTournamentGameEnd(game.tournament.id, game.id, result, termination);

    const aborted = result === "*";
    if (!aborted && (game.white.userId || game.black.userId)) {
      try {
        const date = new Date(game.createdAt).toISOString().slice(0, 10).replace(/-/g, ".");
        const headers: Record<string, string> = {
          Event: game.tournament ? `${game.tournament.name}${game.tournament.round ? ` · Vòng ${game.tournament.round}` : ""}` : "ChessVision Online",
          Site: "https://chessvision.id.vn",
          Date: date,
          White: game.white.name,
          Black: game.black.name,
          Result: result,
          TimeControl: `${game.timeControl.initial}+${game.timeControl.increment}`,
          Termination: termination,
          ...(game.variant === "custom" ? { SetUp: "1", FEN: game.startFen } : {}),
        };
        for (const [key, value] of Object.entries(headers)) game.chess.setHeader(key, value);
        await prisma.onlineGame.create({
          data: {
            id: game.id,
            whiteUserId: game.white.userId,
            blackUserId: game.black.userId,
            whiteName: game.white.name,
            blackName: game.black.name,
            timeControl: tcLabel(game.timeControl),
            result,
            termination,
            pgn: game.chess.pgn(),
            moveCount: plyOf(game),
          },
        });
      } catch (err) {
        console.error("Saving online game failed:", err);
      }
    }
  }

  const seatFor = (identity: Identity, socketId: string): Seat => ({
    ...identity,
    sockets: new Set([socketId]),
    disconnectTimer: null,
    blipTimer: null,
    leaves: 0,
    awayDeadline: null,
  });

  function startGame(a: { identity: Identity; socketId: string }, b: { identity: Identity; socketId: string }, timeControl: TimeControl, setup: GameSetup = { variant: "standard", fen: null }, aColor: Color | "random" = "random") {
    const aWhite = aColor === "random" ? Math.random() < 0.5 : aColor === "w";
    const [whiteSide, blackSide] = aWhite ? [a, b] : [b, a];
    return createGame(whiteSide.identity, blackSide.identity, timeControl, null, setup);
  }

  function createGame(white: Identity, black: Identity, timeControl: TimeControl, tournament: TournamentRef | null, setup: GameSetup = { variant: "standard", fen: null }): string {
    const board = newBoard(setup);
    const whiteSide = { identity: white }, blackSide = { identity: black };
    const id = crypto.randomUUID();
    const game: LiveGame = {
      id,
      white: { ...white, sockets: new Set(), disconnectTimer: null, blipTimer: null, awayDeadline: null, leaves: 0 },
      black: { ...black, sockets: new Set(), disconnectTimer: null, blipTimer: null, awayDeadline: null, leaves: 0 },
      chess: board,
      variant: setup.variant,
      startFen: board.fen(),
      timeControl,
      clocks: { w: timeControl.initial * 1000, b: timeControl.initial * 1000 },
      turnStartedAt: Date.now(),
      status: "playing",
      result: "*",
      termination: null,
      drawOffer: null,
      lastMove: null,
      timer: null,
      createdAt: Date.now(),
      endedAt: null,
      tournament,
      lagQuota: { w: LAG_QUOTA_START_MS, b: LAG_QUOTA_START_MS },
      pause: null,
      pausesUsed: { w: 0, b: 0 },
    };
    games.set(id, game);
    for (const side of [whiteSide, blackSide]) {
      activeGameByPlayer.set(side.identity.id, id);
      seeks.delete(side.identity.id);
      for (const [code, challenge] of challenges) if (challenge.identity.id === side.identity.id) challenges.delete(code);
    }
    // Every socket of both players joins the room (the same person may have several tabs).
    for (const [, socket] of io.sockets.sockets) {
      const playerId = (socket.data.identity as Identity | undefined)?.id;
      if (playerId === game.white.id || playerId === game.black.id) {
        seatOf(game, colorOf(game, playerId)!).sockets.add(socket.id);
        socket.join(`game:${id}`);
        socket.emit("game:start", { gameId: id, color: colorOf(game, playerId), tournament });
      }
    }
    // A tournament player who is offline gets the usual reconnect grace before losing.
    for (const seat of [game.white, game.black]) {
      if (tournament && seat.sockets.size === 0) markDisconnected(game, seat === game.white ? "w" : "b");
    }
    scheduleTimer(game);
    broadcastState(game);
    emitLobbyStats();
    return id;
  }

  /** Freeze both clocks while `color` is away (after both sides have moved). */
  function pauseGame(game: LiveGame, color: Color, endsAt: number, counted: boolean) {
    if (game.status !== "playing" || game.pause || !clocksRunning(game)) return;
    if (counted && game.pausesUsed[color] >= MAX_PAUSES) return;
    const now = Date.now();
    const turn = game.chess.turn();
    game.clocks[turn] = remaining(game, turn, now);
    game.turnStartedAt = now;
    game.pause = { color, endsAt, startedAt: now, counted };
    if (counted) game.pausesUsed[color] += 1;
    scheduleTimer(game);
  }

  function resumeGame(game: LiveGame) {
    if (!game.pause) return;
    game.pause = null;
    game.turnStartedAt = Date.now();
    // Still paused if the other player is away too.
    for (const color of ["w", "b"] as Color[]) {
      const seat = seatOf(game, color);
      if (seat.awayDeadline) { pauseGame(game, color, seat.awayDeadline, false); break; }
    }
    scheduleTimer(game);
  }

  /**
   * The player's last connection to the site dropped. Another page or tab of the site
   * keeps them present; only closing the site counts. A connection back within BLIP_MS
   * (reload, fullscreen, network hiccup) is ignored.
   */
  function markDisconnected(game: LiveGame, color: Color) {
    const seat = seatOf(game, color);
    if (seat.sockets.size > 0 || seat.disconnectTimer || seat.blipTimer) return;
    seat.blipTimer = setTimeout(() => {
      seat.blipTimer = null;
      if (game.status !== "playing" || seat.sockets.size > 0) return;
      markAway(game, color);
      broadcastState(game);
    }, BLIP_MS);
  }

  /**
   * Really gone. Leaves 1-2: clocks freeze for up to 30 s. Leave 3: the clock keeps
   * running, 30 s to come back. Leave 4: the game is lost at once (no stalling).
   */
  function markAway(game: LiveGame, color: Color) {
    const seat = seatOf(game, color);
    seat.leaves += 1;
    if (seat.leaves > MAX_LEAVES && plyOf(game) >= 2) {
      void endGame(game, color === "w" ? "0-1" : "1-0", `${color === "w" ? "Trắng" : "Đen"} rời trận quá ${MAX_LEAVES} lần`);
      return;
    }
    seat.awayDeadline = Date.now() + RECONNECT_GRACE_MS;
    pauseGame(game, color, seat.awayDeadline, true);
    seat.disconnectTimer = setTimeout(() => {
      seat.disconnectTimer = null;
      seat.awayDeadline = null;
      if (game.status !== "playing" || seat.sockets.size > 0) return;
      if (plyOf(game) < 2) void endGame(game, "*", "Ván bị hủy: người chơi rời đi");
      else void endGame(game, color === "w" ? "0-1" : "1-0", `${color === "w" ? "Trắng" : "Đen"} rời trận quá 30 giây`);
    }, RECONNECT_GRACE_MS);
  }

  /** A player is back in the game: cancel the forfeit and resume the clocks. */
  function markReturned(game: LiveGame, color: Color) {
    const seat = seatOf(game, color);
    if (seat.blipTimer) clearTimeout(seat.blipTimer);
    seat.blipTimer = null;
    if (seat.disconnectTimer) clearTimeout(seat.disconnectTimer);
    seat.disconnectTimer = null;
    seat.awayDeadline = null;
    if (game.pause?.color === color) resumeGame(game);
  }

  const onlineIds = () => {
    const ids = new Set<string>();
    for (const [, s] of io.sockets.sockets) { const id = (s.data.identity as Identity | undefined)?.id; if (id) ids.add(id); }
    return ids;
  };
  let onlineCache = { at: 0, ids: new Set<string>() };
  setOnlineCounter(() => onlineIds().size);
  initTournaments(io, {
    createGame,
    hasLiveGame: (gameId) => games.get(gameId)?.status === "playing",
    isBusy: (identityId) => { const id = activeGameByPlayer.get(identityId); return Boolean(id && games.get(id)?.status === "playing"); },
    isOnline: (identityId) => {
      if (Date.now() - onlineCache.at > 500) onlineCache = { at: Date.now(), ids: onlineIds() };
      return onlineCache.ids.has(identityId);
    },
  });

  initFriends(io, {
    isOnline: (userId) => {
      if (Date.now() - onlineCache.at > 500) onlineCache = { at: Date.now(), ids: onlineIds() };
      return onlineCache.ids.has(userId);
    },
    activeGameId: (userId) => {
      const id = activeGameByPlayer.get(userId);
      return id && games.get(id)?.status === "playing" ? id : null;
    },
  });

  io.on("connection", async (socket) => {
    const identity = await identify(socket);
    socket.data.identity = identity;
    socket.join(`player:${identity.id}`);
    attachTournamentSocket(socket, identity);
    if (identity.userId) {
      socket.join(`user:${identity.userId}`);
      attachFriendsSocket(socket, identity);
    }

    // Round-trip measurement for lag compensation (clients ack "net:ping").
    const ping = () => {
      const sentAt = Date.now();
      socket.timeout(PING_INTERVAL_MS).emit("net:ping", sentAt, (err: unknown) => {
        if (err) return;
        const rtt = Math.min(5000, Date.now() - sentAt);
        const previous = socketRtt.get(socket.id);
        socketRtt.set(socket.id, previous === undefined ? rtt : Math.round(previous * 0.7 + rtt * 0.3));
      });
    };
    ping();
    const pingTimer = setInterval(ping, PING_INTERVAL_MS);
    socket.on("disconnect", () => { clearInterval(pingTimer); socketRtt.delete(socket.id); });
    socket.emit("me", { id: identity.id, name: identity.name, isGuest: !identity.userId, isAdmin: Boolean(identity.isAdmin), activeGameId: activeGameByPlayer.get(identity.id) || null });
    socket.on("game:active", (ack) => {
      const id = activeGameByPlayer.get(identity.id);
      const game = id ? games.get(id) : undefined;
      const color = game ? colorOf(game, identity.id) : null;
      reply(ack, game && color ? activeSummary(game, color) : { gameId: null });
    });
    emitLobbyStats();

    // Back on the site (any page, any tab): present in their game again.
    {
      const id = activeGameByPlayer.get(identity.id);
      const game = id ? games.get(id) : undefined;
      const color = game && game.status === "playing" ? colorOf(game, identity.id) : null;
      if (game && color) {
        seatOf(game, color).sockets.add(socket.id);
        markReturned(game, color);
        broadcastState(game);
      }
    }

    const activeGame = () => {
      const id = activeGameByPlayer.get(identity.id);
      return id ? games.get(id) : undefined;
    };
    const reply = (ack: unknown, payload: Record<string, unknown>) => {
      if (typeof ack === "function") ack(payload);
    };
    const playerGame = (gameId: unknown) => {
      const game = games.get(String(gameId));
      if (!game) return { error: "Không tìm thấy ván cờ" } as const;
      const color = colorOf(game, identity.id);
      if (!color) return { error: "Bạn không phải người chơi của ván này" } as const;
      return { game, color } as const;
    };

    socket.on("lobby:stats", (ack) => reply(ack, lobbyStats()));

    // Everyone: who is online right now and which games are being played (open one to watch).
    socket.on("lobby:live", (ack) => {
      const now = Date.now();
      const users = new Map<string, { id: string; name: string; gameId: string | null }>();
      let guests = 0;
      const seenGuests = new Set<string>();
      for (const [, s] of io.sockets.sockets) {
        const who = s.data.identity as Identity | undefined;
        if (!who) continue;
        if (!who.userId) { if (!seenGuests.has(who.id)) { seenGuests.add(who.id); guests += 1; } continue; }
        if (users.has(who.id)) continue;
        const gameId = activeGameByPlayer.get(who.id);
        users.set(who.id, { id: who.id, name: who.name, gameId: gameId && games.get(gameId)?.status === "playing" ? gameId : null });
      }
      const live = [...games.values()]
        .filter((game) => game.status === "playing")
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 30)
        .map((game) => ({
          id: game.id,
          white: { name: game.white.name, userId: game.white.userId },
          black: { name: game.black.name, userId: game.black.userId },
          timeControl: game.timeControl,
          variant: game.variant,
          moves: plyOf(game),
          fen: game.chess.fen(),
          startedMinutesAgo: Math.floor((now - game.createdAt) / 60000),
          tournament: game.tournament,
        }));
      const list = [...users.values()].sort((a, b) => Number(Boolean(a.gameId)) - Number(Boolean(b.gameId)) || a.name.localeCompare(b.name, "vi"));
      reply(ack, { ok: true, users: list.slice(0, 100), totalUsers: list.length, guests, games: live });
    });

    // Admin: every game being played right now (open one to watch it live).
    socket.on("admin:games", (ack) => {
      if (!identity.isAdmin) return reply(ack, { ok: false, error: "Chỉ admin mới xem được" });
      const now = Date.now();
      const list = [...games.values()]
        .filter((game) => game.status === "playing")
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((game) => ({
          id: game.id,
          white: { name: game.white.name, isGuest: !game.white.userId, connected: game.white.sockets.size > 0 },
          black: { name: game.black.name, isGuest: !game.black.userId, connected: game.black.sockets.size > 0 },
          timeControl: game.timeControl,
          variant: game.variant,
          moves: plyOf(game),
          fen: game.chess.fen(),
          startedMinutesAgo: Math.floor((now - game.createdAt) / 60000),
          tournament: game.tournament,
        }));
      reply(ack, { ok: true, games: list, seeks: seeks.size, online: io.engine.clientsCount });
    });

    const canSeek = (ack: unknown) => {
      if (activeGame()?.status === "playing") { reply(ack, { ok: false, error: "Bạn đang có một ván chưa kết thúc", activeGameId: activeGame()!.id }); return false; }
      const inTournament = tournamentBlocking(identity.id);
      if (inTournament) { reply(ack, { ok: false, error: `Bạn đang thi đấu giải "${inTournament}"` }); return false; }
      return true;
    };
    const setupOf = (variant: Seek["variant"]): GameSetup => ({ variant: variant === "chess960" ? "chess960" : "standard", fen: null });

    socket.on("seek:start", (raw, ack) => {
      const timeControl = parseTimeControl(raw);
      if (!timeControl) return reply(ack, { ok: false, error: "Thời gian không hợp lệ" });
      if (!canSeek(ack)) return;
      const variant: Seek["variant"] = raw?.variant === "chess960" ? "chess960" : "standard";
      const key = `${variant === "chess960" ? "960:" : ""}${tcKey(timeControl)}`;
      seeks.delete(identity.id);
      // Same time control and variant first; otherwise someone waiting for "random" pairing takes this game.
      const candidates = [...seeks.values()].filter((seek) => seek.identity.id !== identity.id).sort((x, y) => x.since - y.since);
      const opponent = candidates.find((seek) => seek.key === key) || candidates.find((seek) => seek.variant === "random");
      if (opponent) {
        seeks.delete(opponent.identity.id);
        reply(ack, { ok: true, matched: true });
        startGame(opponent, { identity, socketId: socket.id }, timeControl, setupOf(variant));
        return;
      }
      seeks.set(identity.id, { identity, socketId: socket.id, timeControl, key, variant, since: Date.now() });
      reply(ack, { ok: true, matched: false });
      emitLobbyStats();
    });

    // Random pairing: play whoever has been waiting longest, with their settings;
    // two random seekers play 5+0 standard.
    socket.on("seek:random", (ack) => {
      if (!canSeek(ack)) return;
      seeks.delete(identity.id);
      const opponent = [...seeks.values()].filter((seek) => seek.identity.id !== identity.id).sort((x, y) => x.since - y.since)[0];
      if (opponent) {
        seeks.delete(opponent.identity.id);
        const timeControl = opponent.variant === "random" ? RANDOM_DEFAULT_TC : opponent.timeControl;
        reply(ack, { ok: true, matched: true });
        startGame(opponent, { identity, socketId: socket.id }, timeControl, setupOf(opponent.variant));
        return;
      }
      seeks.set(identity.id, { identity, socketId: socket.id, timeControl: RANDOM_DEFAULT_TC, key: "random", variant: "random", since: Date.now() });
      reply(ack, { ok: true, matched: false });
      emitLobbyStats();
    });

    socket.on("seek:cancel", (ack) => {
      seeks.delete(identity.id);
      reply(ack, { ok: true });
      emitLobbyStats();
    });

    /** Builds an invitation from the client's options (time, board, color); returns its code or an error. */
    const makeChallenge = (raw: any): { code: string; timeControl: TimeControl; challenge: Challenge } | { error: string; activeGameId?: string } => {
      const timeControl = parseTimeControl(raw);
      if (!timeControl) return { error: "Thời gian không hợp lệ" };
      if (activeGame()?.status === "playing") return { error: "Bạn đang có một ván chưa kết thúc", activeGameId: activeGame()!.id };
      let setup: GameSetup = { variant: "standard", fen: null };
      if (raw?.variant === "chess960") setup = { variant: "chess960", fen: chess960StartFen() };
      else if (raw?.fen) {
        const parsed = parseCustomFen(raw.fen);
        if ("error" in parsed) return { error: parsed.error };
        setup = { variant: "custom", fen: parsed.fen };
      }
      const color: Challenge["color"] = raw?.color === "w" || raw?.color === "b" ? raw.color : "random";
      for (const [code, challenge] of challenges) if (challenge.identity.id === identity.id) challenges.delete(code);
      const code = crypto.randomBytes(5).toString("base64url");
      const challenge: Challenge = { code, identity, socketId: socket.id, timeControl, createdAt: Date.now(), setup, color };
      challenges.set(code, challenge);
      return { code, timeControl, challenge };
    };

    socket.on("challenge:create", (raw, ack) => {
      const made = makeChallenge(raw);
      if ("error" in made) return reply(ack, { ok: false, ...made });
      reply(ack, { ok: true, code: made.code, timeControl: made.timeControl });
    });

    // Invite a friend directly: they get a notification on every open tab.
    socket.on("friends:challenge", async (raw, ack) => {
      const friendId = String(raw?.userId || "");
      if (!identity.userId) return reply(ack, { ok: false, error: "Hãy đăng nhập để mời bạn bè" });
      if (!(await areFriends(identity.userId, friendId))) return reply(ack, { ok: false, error: "Người này chưa là bạn của bạn" });
      if (!onlineIds().has(friendId)) return reply(ack, { ok: false, error: "Bạn của bạn đang offline" });
      if (activeGameByPlayer.has(friendId) && games.get(activeGameByPlayer.get(friendId)!)?.status === "playing") return reply(ack, { ok: false, error: "Bạn của bạn đang trong một ván khác" });
      const made = makeChallenge(raw);
      if ("error" in made) return reply(ack, { ok: false, ...made });
      notifyUser(friendId, "friend:challenge", {
        code: made.code,
        from: { id: identity.userId, name: identity.name },
        timeControl: made.timeControl,
        variant: made.challenge.setup.variant,
        yourColor: made.challenge.color === "random" ? "random" : other(made.challenge.color),
      });
      reply(ack, { ok: true, code: made.code });
    });

    socket.on("friends:challenge-decline", (raw) => {
      const challenge = challenges.get(String(raw?.code || ""));
      if (!challenge || !challenge.identity.userId) return;
      challenges.delete(challenge.code);
      notifyUser(challenge.identity.userId, "friend:challenge-declined", { by: identity.name });
    });

    socket.on("challenge:info", (raw, ack) => {
      const challenge = challenges.get(String(raw?.code || ""));
      if (!challenge || Date.now() - challenge.createdAt > CHALLENGE_TTL_MS) return reply(ack, { ok: false, error: "Lời mời không còn hiệu lực" });
      reply(ack, {
        ok: true,
        from: challenge.identity.name,
        timeControl: challenge.timeControl,
        isOwn: challenge.identity.id === identity.id,
        variant: challenge.setup.variant,
        fen: challenge.setup.variant === "custom" ? challenge.setup.fen : null,
        // Color of the person opening the link.
        yourColor: challenge.color === "random" ? "random" : other(challenge.color),
      });
    });

    socket.on("challenge:accept", (raw, ack) => {
      const challenge = challenges.get(String(raw?.code || ""));
      if (!challenge || Date.now() - challenge.createdAt > CHALLENGE_TTL_MS) return reply(ack, { ok: false, error: "Lời mời không còn hiệu lực" });
      if (challenge.identity.id === identity.id) return reply(ack, { ok: false, error: "Hãy gửi link này cho người khác" });
      if (activeGame()?.status === "playing") return reply(ack, { ok: false, error: "Bạn đang có một ván chưa kết thúc", activeGameId: activeGame()!.id });
      const creatorBusy = activeGameByPlayer.has(challenge.identity.id);
      if (creatorBusy) {
        challenges.delete(challenge.code);
        return reply(ack, { ok: false, error: "Người mời đang chơi ván khác" });
      }
      challenges.delete(challenge.code);
      reply(ack, { ok: true });
      startGame(challenge, { identity, socketId: socket.id }, challenge.timeControl, challenge.setup, challenge.color);
    });

    socket.on("challenge:cancel", (ack) => {
      for (const [code, challenge] of challenges) if (challenge.identity.id === identity.id) challenges.delete(code);
      reply(ack, { ok: true });
    });

    socket.on("game:join", (raw, ack) => {
      const game = games.get(String(raw?.gameId || ""));
      if (!game) return reply(ack, { ok: false, error: "Ván cờ không tồn tại hoặc đã quá hạn" });
      socket.join(`game:${game.id}`);
      const color = colorOf(game, identity.id);
      if (color) {
        const seat = seatOf(game, color);
        seat.sockets.add(socket.id);
        if (game.status === "playing") markReturned(game, color);
        broadcastState(game);
      }
      reply(ack, { ok: true, color, state: snapshot(game) });
    });

    socket.on("game:move", (raw, ack) => {
      const found = playerGame(raw?.gameId);
      if ("error" in found) return reply(ack, { ok: false, error: found.error });
      const { game, color } = found;
      if (game.status !== "playing") return reply(ack, { ok: false, error: "Ván cờ đã kết thúc" });
      if (game.pause) return reply(ack, { ok: false, error: "Trận đang tạm dừng, chờ người chơi quay lại", state: snapshot(game) });
      if (game.chess.turn() !== color) return reply(ack, { ok: false, error: "Chưa tới lượt bạn" });

      const now = Date.now();
      const running = clocksRunning(game);
      const lag = running ? lagAllowance(game, color, Math.round((socketRtt.get(socket.id) ?? 0) / 2)) : 0;
      if (running && remaining(game, color, now) + lag <= 0) {
        scheduleTimer(game);
        return reply(ack, { ok: false, error: "Hết giờ" });
      }
      // Not even the minimum 0.1 s left for this move: the player flags.
      if (running) {
        const cost = Math.max(MIN_MOVE_COST_MS, (now - game.turnStartedAt) - lag);
        if (game.clocks[color] - cost <= 0) {
          game.clocks[color] = 0;
          game.turnStartedAt = now;
          const winner = other(color);
          reply(ack, { ok: false, error: "Hết giờ" });
          if (!hasMatingMaterial(game.chess, winner)) return void endGame(game, "1/2-1/2", `${color === "w" ? "Trắng" : "Đen"} hết giờ, đối thủ không đủ quân chiếu hết`);
          return void endGame(game, winner === "w" ? "1-0" : "0-1", `${color === "w" ? "Trắng" : "Đen"} hết giờ`);
        }
      }
      let move;
      try {
        move = game.chess.move({ from: String(raw?.from), to: String(raw?.to), promotion: raw?.promotion ? String(raw.promotion) : undefined });
      } catch {
        move = null;
      }
      if (!move) return reply(ack, { ok: false, error: "Nước đi không hợp lệ", state: snapshot(game) });

      if (running) {
        const elapsed = now - game.turnStartedAt;
        const compensation = Math.min(lag, elapsed);
        game.lagQuota[color] = Math.min(LAG_QUOTA_MAX_MS, game.lagQuota[color] - compensation + LAG_QUOTA_GAIN_MS);
        game.clocks[color] = Math.max(0, game.clocks[color] - Math.max(MIN_MOVE_COST_MS, elapsed - compensation)) + game.timeControl.increment * 1000;
      }
      game.turnStartedAt = now;
      game.lastMove = { from: move.from, to: move.to };
      game.drawOffer = null;
      reply(ack, { ok: true });

      if (game.chess.isCheckmate()) return void endGame(game, color === "w" ? "1-0" : "0-1", "Chiếu hết");
      if (game.chess.isStalemate()) return void endGame(game, "1/2-1/2", "Hết nước đi (pat)");
      if (game.chess.isInsufficientMaterial()) return void endGame(game, "1/2-1/2", "Không đủ quân chiếu hết");
      if (game.chess.isThreefoldRepetition()) return void endGame(game, "1/2-1/2", "Lặp lại thế cờ 3 lần");
      if (game.chess.isDrawByFiftyMoves()) return void endGame(game, "1/2-1/2", "Luật 50 nước");
      scheduleTimer(game);
      broadcastState(game);
    });

    socket.on("game:resign", (raw, ack) => {
      const found = playerGame(raw?.gameId);
      if ("error" in found) return reply(ack, { ok: false, error: found.error });
      const { game, color } = found;
      if (game.status !== "playing") return reply(ack, { ok: false, error: "Ván cờ đã kết thúc" });
      reply(ack, { ok: true });
      if (plyOf(game) < 2 && !game.tournament) return void endGame(game, "*", `${color === "w" ? "Trắng" : "Đen"} hủy ván`);
      void endGame(game, color === "w" ? "0-1" : "1-0", `${color === "w" ? "Trắng" : "Đen"} xin thua`);
    });

    socket.on("game:draw", (raw, ack) => {
      const found = playerGame(raw?.gameId);
      if ("error" in found) return reply(ack, { ok: false, error: found.error });
      const { game, color } = found;
      if (game.status !== "playing") return reply(ack, { ok: false, error: "Ván cờ đã kết thúc" });
      const action = String(raw?.action || "offer");
      if (action === "offer") {
        if (game.drawOffer === other(color)) {
          reply(ack, { ok: true });
          return void endGame(game, "1/2-1/2", "Hai bên đồng ý hòa");
        }
        game.drawOffer = color;
      } else if (action === "accept") {
        if (game.drawOffer !== other(color)) return reply(ack, { ok: false, error: "Không có lời cầu hòa" });
        reply(ack, { ok: true });
        return void endGame(game, "1/2-1/2", "Hai bên đồng ý hòa");
      } else if (action === "decline") {
        if (game.drawOffer === other(color)) game.drawOffer = null;
      }
      reply(ack, { ok: true });
      broadcastState(game);
    });

    // The player opened another page of the site: they stop receiving the board, but they
    // are still here (the clock keeps running as normal). Only closing the site is leaving.
    socket.on("game:leave", (raw) => {
      const game = games.get(String(raw?.gameId || ""));
      if (!game) return;
      socket.leave(`game:${game.id}`);
    });

    socket.on("disconnect", () => {
      seeks.delete(identity.id);
      for (const [code, challenge] of challenges) if (challenge.socketId === socket.id) challenges.delete(code);
      const game = activeGame();
      if (game && game.status === "playing") {
        const color = colorOf(game, identity.id);
        if (color) {
          const seat = seatOf(game, color);
          seat.sockets.delete(socket.id);
          markDisconnected(game, color);
          broadcastState(game);
        }
      }
      emitLobbyStats();
    });
  });

  setInterval(() => {
    const now = Date.now();
    for (const [code, challenge] of challenges) if (now - challenge.createdAt > CHALLENGE_TTL_MS) challenges.delete(code);
  }, 60_000).unref();

  return io;
}
