import crypto from "crypto";
import type { Server, Socket } from "socket.io";
import { prisma } from "../database/prisma";
import { hashPassword, verifyPassword } from "../auth/password";
import {
  computeStandings,
  pairArena,
  pairSwissRound,
  roundRobinSchedule,
  TIEBREAK_HELP,
  TIEBREAK_LABELS,
  type Format,
  type GameResult,
  type RoundPairing,
  type TGame,
  type TPlayer,
} from "../tournament/tournamentLogic";

/**
 * Tournaments on top of the live-game server. Owners create a tournament
 * (optionally password protected), players join, the owner starts it (or it
 * starts at the scheduled time) and games are created automatically:
 * - swiss: N rounds, next round once every game of the round is over;
 * - round_robin: everyone meets everyone (1 or more cycles);
 * - arena: for X minutes, players who finish a game are paired again at once
 *   with someone other than their last opponent; most points wins.
 * State is kept in memory and saved to the database (survives restarts).
 */

export interface Identity { id: string; userId: string | null; name: string; isAdmin?: boolean }
export interface TimeControl { initial: number; increment: number }
export interface TournamentRef { id: string; name: string; round: number }

export interface GameHost {
  createGame(white: Identity, black: Identity, timeControl: TimeControl, tournament: TournamentRef): string;
  hasLiveGame(gameId: string): boolean;
  isBusy(identityId: string): boolean;
  isOnline(identityId: string): boolean;
}

type Status = "registering" | "running" | "finished" | "cancelled";

interface Settings {
  timeControl: TimeControl;
  rounds: number; // swiss: rounds, round robin: cycles
  durationMinutes: number; // arena
  maxPlayers: number;
  startsAt: number | null;
  roundBreakSeconds: number;
  description: string;
}

interface Tournament {
  id: string;
  name: string;
  creatorId: string; // identity id of the owner
  creatorName: string;
  format: Format;
  passwordHash: string | null;
  status: Status;
  settings: Settings;
  players: TPlayer[];
  games: TGame[];
  unlocked: string[]; // identity ids that entered the password
  currentRound: number;
  nextRoundAt: number | null;
  schedule: RoundPairing[] | null; // round robin
  startedAt: number | null;
  endsAt: number | null; // arena
  finishedAt: number | null;
  createdAt: number;
  notice: string | null;
}

const FORMATS: Format[] = ["swiss", "round_robin", "arena"];
export const FORMAT_LABEL: Record<Format, string> = { swiss: "Hệ Thụy Sĩ", round_robin: "Vòng tròn", arena: "Arena" };
const MAX_ACTIVE_PER_CREATOR = 3;
const ARENA_REST_MS = 3_000; // pause after a game before the next pairing
const LIVE_GAME_GRACE_MS = 8_000;
/** Local testing without a database (nobody can log in): let guests create tournaments. Never set in production. */
const GUEST_CREATE = process.env.TOURNAMENT_GUEST_CREATE === "1" && process.env.NODE_ENV !== "production";

const tournaments = new Map<string, Tournament>();
let host: GameHost | null = null;
let io: Server | null = null;

/* ------------------------------------------------------------------ */
/* Persistence                                                          */
/* ------------------------------------------------------------------ */

const saveTimers = new Map<string, NodeJS.Timeout>();
let dbWarned = false;

function persist(t: Tournament) {
  if (saveTimers.has(t.id)) return;
  saveTimers.set(t.id, setTimeout(async () => {
    saveTimers.delete(t.id);
    const { id, name, creatorId, creatorName, format, passwordHash, status, settings, ...rest } = t;
    const state = JSON.parse(JSON.stringify(rest));
    try {
      await prisma.tournament.upsert({
        where: { id },
        create: { id, name, creatorId, creatorName, format, passwordHash, status, settings: settings as any, state },
        update: { name, passwordHash, status, settings: settings as any, state },
      });
    } catch (err) {
      if (!dbWarned) console.error("Saving tournament failed (kept in memory):", (err as Error).message);
      dbWarned = true;
    }
  }, 800));
}

async function loadFromDatabase() {
  try {
    const since = new Date(Date.now() - 60 * 24 * 3600_000);
    const rows = await prisma.tournament.findMany({
      where: { OR: [{ status: { in: ["registering", "running"] } }, { createdAt: { gte: since } }] },
      orderBy: { createdAt: "desc" },
      take: 300,
    });
    for (const row of rows) {
      const state = row.state as any;
      tournaments.set(row.id, {
        ...state,
        id: row.id,
        name: row.name,
        creatorId: row.creatorId,
        creatorName: row.creatorName,
        format: row.format as Format,
        passwordHash: row.passwordHash,
        status: row.status as Status,
        settings: row.settings as any,
      });
    }
    if (rows.length) console.log(`Loaded ${rows.length} tournaments`);
  } catch (err) {
    console.error("Loading tournaments failed:", (err as Error).message);
  }
}

/* ------------------------------------------------------------------ */
/* Views                                                                */
/* ------------------------------------------------------------------ */

const totalRounds = (t: Tournament) =>
  t.format === "round_robin" ? (t.schedule?.length ?? Math.max(0, (t.players.filter((p) => !p.withdrawn).length - (t.players.filter((p) => !p.withdrawn).length % 2 === 0 ? 1 : 0)) * t.settings.rounds))
  : t.format === "swiss" ? t.settings.rounds
  : 0;

function summary(t: Tournament) {
  const standings = t.status === "finished" ? computeStandings(t.format, t.players, t.games, totalRounds(t)) : null;
  return {
    id: t.id,
    name: t.name,
    creatorName: t.creatorName,
    format: t.format,
    timeControl: t.settings.timeControl,
    rounds: t.settings.rounds,
    totalRounds: totalRounds(t),
    durationMinutes: t.settings.durationMinutes,
    maxPlayers: t.settings.maxPlayers,
    playerCount: t.players.filter((p) => !p.withdrawn).length,
    hasPassword: Boolean(t.passwordHash),
    status: t.status,
    startsAt: t.settings.startsAt,
    startedAt: t.startedAt,
    endsAt: t.endsAt,
    finishedAt: t.finishedAt,
    currentRound: t.currentRound,
    createdAt: t.createdAt,
    winner: standings?.[0] ? { name: standings[0].name, score: standings[0].score } : null,
  };
}

function detail(t: Tournament) {
  const rounds = totalRounds(t);
  const standings = computeStandings(t.format, t.players, t.games, rounds);
  const nameOf = (key: number | null) => (key === null ? null : t.players.find((p) => p.key === key)?.name ?? "?");
  const busyGame = new Map<number, string>();
  for (const g of t.games) if (g.status === "playing" && g.gameId) { busyGame.set(g.white, g.gameId); if (g.black !== null) busyGame.set(g.black, g.gameId); }
  return {
    ...summary(t),
    description: t.settings.description,
    roundBreakSeconds: t.settings.roundBreakSeconds,
    nextRoundAt: t.nextRoundAt,
    notice: t.notice,
    serverNow: Date.now(),
    tiebreakLabels: TIEBREAK_LABELS[t.format],
    tiebreakHelp: TIEBREAK_LABELS[t.format].map((label) => TIEBREAK_HELP[label]),
    players: t.players.map((p) => ({
      key: p.key,
      name: p.name,
      userId: p.userId,
      withdrawn: p.withdrawn,
      paused: p.paused,
      online: host?.isOnline(p.id) ?? false,
      gameId: busyGame.get(p.key) ?? null,
    })),
    standings,
    games: t.games
      .slice()
      .sort((a, b) => b.round - a.round || b.startedAt - a.startedAt)
      .slice(0, t.format === "arena" ? 200 : 2000)
      .map((g) => ({
        gameId: g.gameId,
        round: g.round,
        white: { key: g.white, name: nameOf(g.white) },
        black: g.black === null ? null : { key: g.black, name: nameOf(g.black) },
        result: g.result,
        status: g.status,
        termination: g.termination ?? null,
      })),
  };
}

function viewer(t: Tournament, identity: Identity) {
  const me = t.players.find((p) => p.id === identity.id);
  return {
    isOwner: t.creatorId === identity.id,
    isAdmin: Boolean(identity.isAdmin),
    key: me?.key ?? null,
    joined: Boolean(me && !me.withdrawn),
    withdrawn: Boolean(me?.withdrawn),
    paused: Boolean(me?.paused),
    canJoin: canJoin(t, identity) === null,
    joinBlockedReason: canJoin(t, identity),
  };
}

function canJoin(t: Tournament, identity: Identity): string | null {
  const me = t.players.find((p) => p.id === identity.id);
  if (me && !me.withdrawn) return "Bạn đã tham gia giải";
  if (t.status === "finished" || t.status === "cancelled") return "Giải đã kết thúc";
  if (t.status === "running" && t.format === "round_robin") return "Giải vòng tròn đã bắt đầu, không thể vào thêm";
  if (t.status === "running" && t.format === "swiss" && t.currentRound >= t.settings.rounds) return "Giải đã tới vòng cuối";
  if (!me && t.players.filter((p) => !p.withdrawn).length >= t.settings.maxPlayers) return "Giải đã đủ người";
  return null;
}

/* ------------------------------------------------------------------ */
/* Broadcasting                                                         */
/* ------------------------------------------------------------------ */

const pendingBroadcast = new Set<string>();
let listQueued = false;

function changed(t: Tournament) {
  persist(t);
  if (!pendingBroadcast.has(t.id)) {
    pendingBroadcast.add(t.id);
    setTimeout(() => {
      pendingBroadcast.delete(t.id);
      io?.to(`tour:${t.id}`).emit("tour:state", detail(t));
    }, 250);
  }
  if (!listQueued) {
    listQueued = true;
    setTimeout(() => { listQueued = false; io?.emit("tour:list-changed"); }, 1500);
  }
}

/* ------------------------------------------------------------------ */
/* Game flow                                                            */
/* ------------------------------------------------------------------ */

const playerByKey = (t: Tournament, key: number) => t.players.find((p) => p.key === key)!;
const identityOf = (p: TPlayer): Identity => ({ id: p.id, userId: p.userId, name: p.name });

function launchGame(t: Tournament, round: number, white: number, black: number): TGame {
  const now = Date.now();
  const w = playerByKey(t, white), b = playerByKey(t, black);
  const game: TGame = { gameId: null, round, white, black, result: "*", status: "playing", startedAt: now };
  // A withdrawn player forfeits; a player stuck in another game forfeits too.
  const forfeit = (loser: "w" | "b", why: string) => {
    game.status = "done";
    game.result = loser === "w" ? "0-1" : "1-0";
    game.termination = why;
    game.endedAt = now;
  };
  if (w.withdrawn && b.withdrawn) { game.status = "done"; game.result = "*"; game.termination = "Cả hai đã rút lui"; game.endedAt = now; }
  else if (w.withdrawn) forfeit("w", "Rút lui (xử thua)");
  else if (b.withdrawn) forfeit("b", "Rút lui (xử thua)");
  else if (host!.isBusy(w.id)) forfeit("w", "Đang bận ván khác (xử thua)");
  else if (host!.isBusy(b.id)) forfeit("b", "Đang bận ván khác (xử thua)");
  else game.gameId = host!.createGame(identityOf(w), identityOf(b), t.settings.timeControl, { id: t.id, name: t.name, round });
  t.games.push(game);
  return game;
}

function startRound(t: Tournament) {
  const round = t.currentRound + 1;
  let pairing: RoundPairing;
  if (t.format === "round_robin") pairing = t.schedule![round - 1];
  else pairing = pairSwissRound(t.players, t.games);
  t.currentRound = round;
  t.nextRoundAt = null;
  for (const [w, b] of pairing.pairs) launchGame(t, round, w, b);
  if (pairing.bye !== null) {
    t.games.push({ gameId: null, round, white: pairing.bye, black: null, result: "1-0", status: "done", termination: "Miễn đấu (bye)", startedAt: Date.now(), endedAt: Date.now() });
  }
  t.notice = null;
  changed(t);
}

function start(t: Tournament): string | null {
  if (t.status !== "registering") return "Giải đã bắt đầu";
  const active = t.players.filter((p) => !p.withdrawn);
  if (active.length < 2) return "Cần ít nhất 2 kỳ thủ để bắt đầu";
  t.players = t.players.filter((p) => !p.withdrawn || t.format !== "round_robin");
  t.status = "running";
  t.startedAt = Date.now();
  t.notice = null;
  if (t.format === "round_robin") {
    t.schedule = roundRobinSchedule(t.players.filter((p) => !p.withdrawn).map((p) => p.key), t.settings.rounds);
    startRound(t);
  } else if (t.format === "swiss") {
    t.settings.rounds = Math.max(1, t.settings.rounds);
    startRound(t);
  } else {
    t.endsAt = t.startedAt + t.settings.durationMinutes * 60_000;
    pairArenaNow(t);
  }
  changed(t);
  return null;
}

async function finish(t: Tournament) {
  if (t.status === "finished") return;
  t.status = "finished";
  t.finishedAt = Date.now();
  t.nextRoundAt = null;
  t.notice = null;
  changed(t);
  const standings = computeStandings(t.format, t.players, t.games, totalRounds(t));
  const podium = standings.filter((s) => s.rank <= 3 && s.userId && (s.played > 0 || s.score > 0));
  const playerCount = t.players.length;
  for (const s of podium) {
    try {
      await prisma.tournamentAward.upsert({
        where: { tournamentId_userId: { tournamentId: t.id, userId: s.userId! } },
        create: { userId: s.userId!, tournamentId: t.id, tournamentName: t.name, creatorName: t.creatorName, format: t.format, place: s.rank, score: s.score, playerCount },
        update: { place: s.rank, score: s.score, playerCount },
      });
    } catch (err) {
      console.error("Saving tournament award failed:", (err as Error).message);
    }
  }
}

function lastGameEnd(t: Tournament, key: number): number {
  let last = 0;
  for (const g of t.games) if ((g.white === key || g.black === key) && g.endedAt) last = Math.max(last, g.endedAt);
  return last;
}

function pairArenaNow(t: Tournament) {
  const now = Date.now();
  const playing = new Set<number>();
  for (const g of t.games) if (g.status === "playing") { playing.add(g.white); if (g.black !== null) playing.add(g.black); }
  const waiting = t.players
    .filter((p) => !p.withdrawn && !p.paused && !playing.has(p.key) && host!.isOnline(p.id) && !host!.isBusy(p.id) && now - lastGameEnd(t, p.key) >= ARENA_REST_MS)
    .map((p) => p.key);
  if (waiting.length < 2) return;
  const pairs = pairArena(waiting, t.players, t.games);
  for (const [w, b] of pairs) launchGame(t, 0, w, b);
  if (pairs.length) changed(t);
}

/** Called by the game server when a tournament game ends. */
export function onTournamentGameEnd(tournamentId: string, gameId: string, result: GameResult, termination: string) {
  const t = tournaments.get(tournamentId);
  if (!t) return;
  const game = t.games.find((g) => g.gameId === gameId);
  if (!game || game.status === "done") return;
  game.status = "done";
  game.result = result;
  game.termination = termination;
  game.endedAt = Date.now();
  changed(t);
  tick(t);
}

function tick(t: Tournament) {
  const now = Date.now();
  if (t.status === "registering") {
    if (t.settings.startsAt && now >= t.settings.startsAt) {
      const error = start(t);
      if (error) { t.settings.startsAt = null; t.notice = `Không tự bắt đầu được: ${error}. Chủ giải có thể đặt lại giờ hoặc bấm Bắt đầu.`; changed(t); }
    }
    return;
  }
  if (t.status !== "running") return;

  // Games lost by a server restart: replay the pairing (Swiss / RR) or drop it (arena).
  for (const g of [...t.games]) {
    if (g.status !== "playing" || g.black === null) continue;
    if (g.gameId && host!.hasLiveGame(g.gameId)) continue;
    if (now - g.startedAt < LIVE_GAME_GRACE_MS) continue;
    t.games.splice(t.games.indexOf(g), 1);
    if (t.format !== "arena") launchGame(t, g.round, g.white, g.black);
    changed(t);
  }

  if (t.format === "arena") {
    if (now < (t.endsAt ?? 0)) pairArenaNow(t);
    else if (!t.games.some((g) => g.status === "playing")) void finish(t);
    return;
  }

  const roundOpen = t.games.some((g) => g.round === t.currentRound && g.status === "playing");
  if (roundOpen) return;
  const lastRound = totalRounds(t);
  if (t.currentRound >= lastRound || t.players.filter((p) => !p.withdrawn).length < 2) { void finish(t); return; }
  if (t.nextRoundAt === null) {
    t.nextRoundAt = now + t.settings.roundBreakSeconds * 1000;
    changed(t);
  } else if (now >= t.nextRoundAt) {
    startRound(t);
  }
}

/* ------------------------------------------------------------------ */
/* Validation                                                           */
/* ------------------------------------------------------------------ */

function parseSettings(raw: any, format: Format, base?: Settings): Settings | string {
  const tc = raw?.timeControl ?? base?.timeControl;
  const initial = Math.round(Number(tc?.initial));
  const increment = Math.round(Number(tc?.increment));
  if (!Number.isFinite(initial) || initial < 30 || initial > 3 * 3600) return "Thời gian mỗi bên phải từ 30 giây đến 3 giờ";
  if (!Number.isFinite(increment) || increment < 0 || increment > 180) return "Thời gian cộng thêm phải từ 0 đến 180 giây";
  const rounds = Math.round(Number(raw?.rounds ?? base?.rounds ?? (format === "swiss" ? 5 : 1)));
  if (format === "swiss" && (!(rounds >= 1) || rounds > 15)) return "Số vòng Thụy Sĩ từ 1 đến 15";
  if (format === "round_robin" && (!(rounds >= 1) || rounds > 4)) return "Số lượt vòng tròn từ 1 đến 4";
  const durationMinutes = Math.round(Number(raw?.durationMinutes ?? base?.durationMinutes ?? 30));
  if (format === "arena" && (!(durationMinutes >= 5) || durationMinutes > 300)) return "Thời lượng Arena từ 5 đến 300 phút";
  const maxCap = format === "round_robin" ? 20 : 200;
  const maxPlayers = Math.round(Number(raw?.maxPlayers ?? base?.maxPlayers ?? (format === "round_robin" ? 10 : 64)));
  if (!(maxPlayers >= 2) || maxPlayers > maxCap) return `Số người tối đa từ 2 đến ${maxCap}`;
  const breakRaw = Math.round(Number(raw?.roundBreakSeconds ?? base?.roundBreakSeconds ?? 15));
  const roundBreakSeconds = Math.min(600, Math.max(5, Number.isFinite(breakRaw) ? breakRaw : 15));
  let startsAt: number | null = raw && "startsAt" in raw ? (raw.startsAt ? Number(new Date(raw.startsAt)) : null) : base?.startsAt ?? null;
  if (startsAt !== null) {
    if (!Number.isFinite(startsAt)) return "Giờ bắt đầu không hợp lệ";
    if (startsAt > Date.now() + 30 * 24 * 3600_000) return "Giờ bắt đầu tối đa sau 30 ngày";
    if (startsAt < Date.now() - 60_000) return "Giờ bắt đầu phải ở tương lai";
  }
  const description = String(raw?.description ?? base?.description ?? "").trim().slice(0, 500);
  return {
    timeControl: { initial, increment },
    rounds: format === "arena" ? 0 : rounds,
    durationMinutes: format === "arena" ? durationMinutes : 0,
    maxPlayers,
    startsAt,
    roundBreakSeconds,
    description,
  };
}

/* ------------------------------------------------------------------ */
/* Socket API                                                           */
/* ------------------------------------------------------------------ */

const reply = (ack: unknown, payload: Record<string, unknown>) => { if (typeof ack === "function") ack(payload); };

/** Name of a Swiss / round-robin tournament the player is currently playing (they cannot start casual games). */
export function tournamentBlocking(identityId: string): string | null {
  for (const t of tournaments.values()) {
    if (t.status !== "running" || t.format === "arena") continue;
    if (t.players.some((p) => p.id === identityId && !p.withdrawn)) return t.name;
  }
  return null;
}

export function attachTournamentSocket(socket: Socket, identity: Identity) {
  const find = (raw: any) => tournaments.get(String(raw?.id || ""));
  const isOwner = (t: Tournament) => t.creatorId === identity.id;
  const hasAccess = (t: Tournament) => !t.passwordHash || isOwner(t) || Boolean(identity.isAdmin) || t.unlocked.includes(identity.id) || t.players.some((p) => p.id === identity.id);

  socket.on("tour:list", (_raw, ack) => {
    const list = [...tournaments.values()]
      .filter((t) => t.status !== "cancelled")
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 150)
      .map((t) => ({ ...summary(t), isOwner: isOwner(t), joined: t.players.some((p) => p.id === identity.id && !p.withdrawn) }));
    reply(ack, { ok: true, tournaments: list, serverNow: Date.now(), canCreate: Boolean(identity.userId) || GUEST_CREATE, isAdmin: Boolean(identity.isAdmin) });
  });

  socket.on("tour:create", async (raw, ack) => {
    if (!identity.userId && !GUEST_CREATE) return reply(ack, { ok: false, error: "Hãy đăng nhập để tạo giải đấu" });
    const name = String(raw?.name || "").trim().replace(/\s+/g, " ");
    if (name.length < 3 || name.length > 60) return reply(ack, { ok: false, error: "Tên giải từ 3 đến 60 ký tự" });
    const format = String(raw?.format) as Format;
    if (!FORMATS.includes(format)) return reply(ack, { ok: false, error: "Thể thức không hợp lệ" });
    const settings = parseSettings(raw, format);
    if (typeof settings === "string") return reply(ack, { ok: false, error: settings });
    const active = [...tournaments.values()].filter((t) => t.creatorId === identity.id && (t.status === "registering" || t.status === "running"));
    if (active.length >= MAX_ACTIVE_PER_CREATOR) return reply(ack, { ok: false, error: `Bạn chỉ được có tối đa ${MAX_ACTIVE_PER_CREATOR} giải chưa kết thúc` });
    const password = String(raw?.password || "");
    if (password.length > 50) return reply(ack, { ok: false, error: "Mật khẩu tối đa 50 ký tự" });
    const t: Tournament = {
      id: crypto.randomUUID(),
      name,
      creatorId: identity.id,
      creatorName: identity.name,
      format,
      passwordHash: password ? await hashPassword(password) : null,
      status: "registering",
      settings,
      players: [],
      games: [],
      unlocked: [],
      currentRound: 0,
      nextRoundAt: null,
      schedule: null,
      startedAt: null,
      endsAt: null,
      finishedAt: null,
      createdAt: Date.now(),
      notice: null,
    };
    tournaments.set(t.id, t);
    if (raw?.joinAsPlayer) t.players.push({ key: 1, id: identity.id, userId: identity.userId, name: identity.name, joinedAt: Date.now(), withdrawn: false, paused: false });
    changed(t);
    reply(ack, { ok: true, id: t.id });
  });

  socket.on("tour:open", async (raw, ack) => {
    const t = find(raw);
    if (!t || t.status === "cancelled") return reply(ack, { ok: false, error: "Giải đấu không tồn tại hoặc đã bị hủy" });
    if (!hasAccess(t)) {
      const password = String(raw?.password || "");
      if (!password) return reply(ack, { ok: false, needPassword: true, name: t.name, creatorName: t.creatorName });
      if (!(await verifyPassword(password, t.passwordHash!))) return reply(ack, { ok: false, needPassword: true, name: t.name, creatorName: t.creatorName, error: "Sai mật khẩu" });
      t.unlocked.push(identity.id);
      persist(t);
    }
    socket.join(`tour:${t.id}`);
    reply(ack, { ok: true, tournament: detail(t), viewer: viewer(t, identity) });
  });

  socket.on("tour:close", (raw) => { socket.leave(`tour:${String(raw?.id || "")}`); });

  socket.on("tour:viewer", (raw, ack) => {
    const t = find(raw);
    if (!t || !hasAccess(t)) return reply(ack, { ok: false });
    reply(ack, { ok: true, viewer: viewer(t, identity) });
  });

  socket.on("tour:join", (raw, ack) => {
    const t = find(raw);
    if (!t || !hasAccess(t)) return reply(ack, { ok: false, error: "Bạn chưa vào được giải này" });
    const blocked = canJoin(t, identity);
    if (blocked) return reply(ack, { ok: false, error: blocked });
    const existing = t.players.find((p) => p.id === identity.id);
    if (existing) { existing.withdrawn = false; existing.paused = false; existing.name = identity.name; }
    else t.players.push({ key: t.players.length + 1, id: identity.id, userId: identity.userId, name: identity.name, joinedAt: Date.now(), withdrawn: false, paused: false });
    changed(t);
    reply(ack, { ok: true, viewer: viewer(t, identity) });
  });

  socket.on("tour:withdraw", (raw, ack) => {
    const t = find(raw);
    const me = t?.players.find((p) => p.id === identity.id);
    if (!t || !me) return reply(ack, { ok: false, error: "Bạn chưa tham gia giải" });
    if (t.status === "finished") return reply(ack, { ok: false, error: "Giải đã kết thúc" });
    if (t.status === "registering") t.players = t.players.filter((p) => p !== me).map((p, i) => ({ ...p, key: i + 1 }));
    else me.withdrawn = true;
    changed(t);
    reply(ack, { ok: true, viewer: viewer(t, identity) });
  });

  socket.on("tour:pause", (raw, ack) => {
    const t = find(raw);
    const me = t?.players.find((p) => p.id === identity.id);
    if (!t || !me || t.format !== "arena") return reply(ack, { ok: false, error: "Không thể tạm dừng" });
    me.paused = Boolean(raw?.paused);
    changed(t);
    if (!me.paused) tick(t);
    reply(ack, { ok: true, viewer: viewer(t, identity) });
  });

  const ownerAction = (event: string, handler: (t: Tournament, raw: any) => string | null | Promise<string | null>) => {
    socket.on(event, async (raw, ack) => {
      const t = find(raw);
      if (!t) return reply(ack, { ok: false, error: "Giải đấu không tồn tại" });
      if (!isOwner(t) && !identity.isAdmin) return reply(ack, { ok: false, error: "Chỉ chủ giải mới làm được việc này" });
      const error = await handler(t, raw);
      if (error) return reply(ack, { ok: false, error });
      changed(t);
      reply(ack, { ok: true, viewer: viewer(t, identity) });
    });
  };

  ownerAction("tour:start", (t) => start(t));

  ownerAction("tour:update", async (t, raw) => {
    if (t.status !== "registering") return "Chỉ chỉnh được trước khi giải bắt đầu";
    const settings = parseSettings(raw, t.format, t.settings);
    if (typeof settings === "string") return settings;
    if (settings.maxPlayers < t.players.length) return `Đã có ${t.players.length} người tham gia`;
    if (raw?.name !== undefined) {
      const name = String(raw.name).trim().replace(/\s+/g, " ");
      if (name.length < 3 || name.length > 60) return "Tên giải từ 3 đến 60 ký tự";
      t.name = name;
    }
    if (raw?.password !== undefined) {
      const password = String(raw.password || "");
      if (password.length > 50) return "Mật khẩu tối đa 50 ký tự";
      t.passwordHash = password ? await hashPassword(password) : null;
      t.unlocked = [];
    }
    t.settings = settings;
    t.notice = null;
    return null;
  });

  ownerAction("tour:next-round", (t) => {
    if (t.status !== "running" || t.format === "arena") return "Không có vòng tiếp theo";
    if (t.nextRoundAt === null) return "Vòng hiện tại chưa xong";
    t.nextRoundAt = Date.now();
    tick(t);
    return null;
  });

  ownerAction("tour:end", (t) => {
    if (t.status !== "running" || t.format !== "arena") return "Chỉ kết thúc sớm được giải Arena đang diễn ra";
    t.endsAt = Date.now();
    tick(t);
    return null;
  });

  ownerAction("tour:cancel", (t) => {
    if (t.status === "finished") return "Giải đã kết thúc";
    t.status = "cancelled";
    t.notice = "Chủ giải đã hủy giải đấu";
    return null;
  });

  // Admin only: remove a tournament completely (also from the database and profiles).
  socket.on("tour:delete", async (raw, ack) => {
    const t = find(raw);
    if (!t) return reply(ack, { ok: false, error: "Giải đấu không tồn tại" });
    if (!identity.isAdmin) return reply(ack, { ok: false, error: "Chỉ admin mới xóa được giải" });
    tournaments.delete(t.id);
    const timer = saveTimers.get(t.id);
    if (timer) clearTimeout(timer);
    saveTimers.delete(t.id);
    try {
      await prisma.tournamentAward.deleteMany({ where: { tournamentId: t.id } });
      await prisma.tournament.deleteMany({ where: { id: t.id } });
    } catch (err) {
      console.error("Deleting tournament failed:", (err as Error).message);
    }
    io?.to(`tour:${t.id}`).emit("tour:deleted", { id: t.id });
    io?.emit("tour:list-changed");
    reply(ack, { ok: true });
  });

  ownerAction("tour:kick", (t, raw) => {
    const key = Number(raw?.key);
    const player = t.players.find((p) => p.key === key);
    if (!player) return "Không tìm thấy kỳ thủ";
    if (t.status === "registering") t.players = t.players.filter((p) => p !== player).map((p, i) => ({ ...p, key: i + 1 }));
    else player.withdrawn = true;
    return null;
  });
}

/* ------------------------------------------------------------------ */
/* Awards / profile                                                     */
/* ------------------------------------------------------------------ */

export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, createdAt: true } });
  if (!user) return null;
  const [awards, games] = await Promise.all([
    prisma.tournamentAward.findMany({ where: { userId }, orderBy: [{ place: "asc" }, { createdAt: "desc" }], take: 100 }),
    prisma.onlineGame.findMany({ where: { OR: [{ whiteUserId: userId }, { blackUserId: userId }] }, select: { whiteUserId: true, result: true } }),
  ]);
  let wins = 0, draws = 0, losses = 0;
  for (const g of games) {
    if (g.result === "1/2-1/2") draws++;
    else if ((g.result === "1-0") === (g.whiteUserId === userId)) wins++;
    else losses++;
  }
  return {
    id: user.id,
    name: user.name,
    createdAt: user.createdAt,
    stats: { games: games.length, wins, draws, losses },
    awards: awards.map((a) => ({ id: a.id, tournamentId: a.tournamentId, tournamentName: a.tournamentName, creatorName: a.creatorName, format: a.format, place: a.place, score: a.score, playerCount: a.playerCount, createdAt: a.createdAt })),
  };
}

/* ------------------------------------------------------------------ */
/* Setup                                                                */
/* ------------------------------------------------------------------ */

export function initTournaments(server: Server, gameHost: GameHost) {
  io = server;
  host = gameHost;
  void loadFromDatabase();
  setInterval(() => {
    for (const t of tournaments.values()) {
      try { tick(t); } catch (err) { console.error("Tournament tick failed:", err); }
    }
  }, 1000).unref();
  // Presence changes (players coming online) matter for arena pairing and the player list.
  setInterval(() => {
    for (const t of tournaments.values()) if (t.status === "running" || t.status === "registering") io?.to(`tour:${t.id}`).emit("tour:presence", t.players.map((p) => ({ key: p.key, online: host?.isOnline(p.id) ?? false })));
  }, 10_000).unref();
}
