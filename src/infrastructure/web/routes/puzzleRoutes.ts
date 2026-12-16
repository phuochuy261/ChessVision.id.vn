import { Router, type Response, type NextFunction } from "express";
import { Chess } from "chess.js";
import { prisma } from "../../database/prisma";
import { withSharedEngine } from "../../chess/stockfishEngine";
import { isAdminEmail } from "../../auth/admin";
import { authMiddleware, optionalAuthMiddleware, type AuthenticatedRequest } from "../middlewares/authMiddleware";
import { guestRateLimit } from "../middlewares/guestRateLimit";
import { SEED_PUZZLES } from "../../puzzles/seedPuzzles";
import { LICHESS_PUZZLES } from "../../puzzles/lichessPuzzles";

/**
 * Mate puzzles. The solver plays the attacking side; after each move the server
 * checks the mate is still forced within the puzzle's move count and answers with
 * the defender's best reply (the known solution when it matches, else Stockfish).
 * Users' uploads wait for an admin; admins' own uploads are approved at once.
 */
const router = Router();
const MAX_MATE = 8;

const isAdmin = (req: AuthenticatedRequest) => isAdminEmail(req.user?.email);
const fail = (res: Response, status: number, message: string) => void res.status(status).json({ success: false, message });
const toUci = (m: { from: string; to: string; promotion?: string }) => `${m.from}${m.to}${m.promotion || ""}`;

function normalizeFen(raw: unknown): { fen: string } | { error: string } {
  const text = String(raw || "").trim().replace(/\s+/g, " ");
  const parts = text.split(" ");
  if (parts.length === 1) parts.push("w");
  while (parts.length < 6) parts.push(["w", "-", "-", "0", "1"][parts.length - 1]);
  const fen = parts.slice(0, 6).join(" ");
  try {
    const chess = new Chess(fen);
    if (chess.isGameOver()) return { error: "Thế cờ đã kết thúc (chiếu hết / hòa), không thể làm câu đố" };
    return { fen: chess.fen() };
  } catch (err) {
    return { error: `FEN không hợp lệ: ${(err as Error).message}` };
  }
}

/** Evaluates with Stockfish; a negative mate score means the side to move is being mated. */
async function evaluate(fen: string, depth: number, moveTimeMs: number) {
  return withSharedEngine((engine) => engine.evaluate(fen, depth, 1, 20, moveTimeMs));
}

const summary = (p: { id: string; fen: string; title: string; description: string | null; mateIn: number | null; rating: number | null; authorName: string; status: string; source: string; attempts: number; solves: number; createdAt: Date }) => ({
  id: p.id, fen: p.fen, title: p.title, description: p.description, mateIn: p.mateIn, rating: p.rating, authorName: p.authorName,
  status: p.status, source: p.source, attempts: p.attempts, solves: p.solves, createdAt: p.createdAt,
});

/* ----------------------------- seed ----------------------------- */

let seeding: Promise<void> | null = null;
/** Adds the bundled puzzles that are not in the database yet (new ones arrive with updates). */
export function ensureSeedPuzzles() {
  seeding ??= (async () => {
    try {
      const existing = new Set((await prisma.puzzle.findMany({ where: { source: "seed" }, select: { fen: true } })).map((p) => p.fen));
      const missing = [...SEED_PUZZLES, ...LICHESS_PUZZLES].filter((p, i, all) => !existing.has(p.fen) && all.findIndex((q) => q.fen === p.fen) === i);
      if (!missing.length) return;
      await prisma.puzzle.createMany({
        data: missing.map((p) => ({
          fen: p.fen,
          title: `Chiếu hết sau ${p.mateIn} nước`,
          description: p.description,
          mateIn: p.mateIn,
          solution: p.solution.join(" "),
          rating: p.rating,
          authorName: "Lichess (CC0)",
          status: "approved",
          source: "seed",
          reviewedAt: new Date(),
        })),
      });
      console.log(`Seeded ${missing.length} mate puzzles`);
    } catch (err) {
      seeding = null;
      console.error("Seeding puzzles failed:", (err as Error).message);
    }
  })();
  return seeding;
}

/* ----------------------------- read ----------------------------- */

router.get("/", optionalAuthMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    await ensureSeedPuzzles();
    const status = String(req.query.status || "approved");
    const mine = req.query.mine === "1";
    if (mine && !req.user) return fail(res, 401, "Hãy đăng nhập");
    if (!mine && status !== "approved" && !isAdmin(req)) return fail(res, 403, "Chỉ admin mới xem được");
    const mateIn = Number(req.query.mateIn) || undefined;
    const where = mine ? { authorId: req.user!.id } : { status, ...(mateIn ? { mateIn } : {}) };
    const puzzles = await prisma.puzzle.findMany({
      where,
      orderBy: status === "approved" && !mine ? [{ mateIn: "asc" }, { rating: "asc" }, { createdAt: "asc" }] : [{ createdAt: "desc" }],
      take: 2000,
    });
    const counts = await prisma.puzzle.groupBy({ by: ["status"], _count: true });
    res.json({
      success: true,
      data: {
        puzzles: puzzles.map(summary),
        isAdmin: isAdmin(req),
        counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      },
    });
  } catch (err) { next(err); }
});

router.get("/:id", optionalAuthMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const p = await prisma.puzzle.findUnique({ where: { id: String(req.params.id) } });
    if (!p || (p.status !== "approved" && !isAdmin(req) && p.authorId !== req.user?.id)) return fail(res, 404, "Không tìm thấy câu đố");
    res.json({ success: true, data: { ...summary(p), solution: isAdmin(req) ? p.solution : undefined } });
  } catch (err) { next(err); }
});

/* ----------------------------- solve ----------------------------- */

/**
 * Body: { fen: position before the solver's move, move: uci, movesMade: solver moves already played }.
 * Answers solved / wrong / the defender's reply.
 */
router.post("/:id/move", optionalAuthMiddleware, guestRateLimit("câu đố", 400, 10 * 60_000), async (req: AuthenticatedRequest, res, next) => {
  try {
    const p = await prisma.puzzle.findUnique({ where: { id: String(req.params.id) } });
    if (!p) return fail(res, 404, "Không tìm thấy câu đố");
    const mateIn = p.mateIn || MAX_MATE;
    const movesMade = Math.max(0, Math.floor(Number(req.body?.movesMade) || 0));
    const chess = new Chess(String(req.body?.fen || ""));
    const attacker = new Chess(p.fen).turn();
    if (chess.turn() !== attacker) return fail(res, 400, "Không phải lượt của bạn");
    const uci = String(req.body?.move || "");
    let played;
    try { played = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined }); } catch { return fail(res, 400, "Nước đi không hợp lệ"); }
    const san = played.san;
    if (chess.isCheckmate()) return void res.json({ success: true, data: { result: "solved", san, fen: chess.fen() } });
    if (chess.isGameOver()) return void res.json({ success: true, data: { result: "wrong", san, reason: "Nước này dẫn tới hòa cờ" } });
    const remaining = mateIn - movesMade - 1;
    if (remaining <= 0) return void res.json({ success: true, data: { result: "wrong", san, reason: `Phải chiếu hết trong ${mateIn} nước` } });

    // Fast path: the stored solution line.
    const solution = (p.solution || "").split(" ").filter(Boolean);
    const ply = movesMade * 2;
    const history = new Chess(p.fen);
    let onLine = solution.length > ply + 1;
    if (onLine) {
      for (let i = 0; i < ply; i++) history.move({ from: solution[i].slice(0, 2), to: solution[i].slice(2, 4), promotion: solution[i][4] || undefined });
      onLine = history.fen().split(" ").slice(0, 4).join(" ") === String(req.body?.fen || "").split(" ").slice(0, 4).join(" ") && solution[ply] === toUci(played);
    }
    let reply = onLine ? solution[ply + 1] : "";

    if (!reply) {
      const result = await evaluate(chess.fen(), 20, 2500);
      const mateFound = result.score.type === "mate" && result.score.value < 0 && -result.score.value <= remaining;
      if (!mateFound) {
        return void res.json({ success: true, data: { result: "wrong", san, reason: result.score.type === "mate" && result.score.value < 0 ? `Vẫn thắng, nhưng không chiếu hết trong ${mateIn} nước` : "Nước này để đối phương thoát chiếu hết" } });
      }
      reply = result.bestMoveUci;
    }
    const answered = chess.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] || undefined });
    res.json({ success: true, data: { result: "continue", san, reply: toUci(answered), replySan: answered.san, fen: chess.fen() } });
  } catch (err) { next(err); }
});

/** The next solver move (from the stored line, else Stockfish). */
router.post("/:id/hint", optionalAuthMiddleware, guestRateLimit("câu đố", 400, 10 * 60_000), async (req: AuthenticatedRequest, res, next) => {
  try {
    const p = await prisma.puzzle.findUnique({ where: { id: String(req.params.id) } });
    if (!p) return fail(res, 404, "Không tìm thấy câu đố");
    const fen = String(req.body?.fen || "");
    const chess = new Chess(fen);
    const solution = (p.solution || "").split(" ").filter(Boolean);
    const movesMade = Math.max(0, Math.floor(Number(req.body?.movesMade) || 0));
    const replay = new Chess(p.fen);
    try { for (let i = 0; i < movesMade * 2; i++) replay.move({ from: solution[i].slice(0, 2), to: solution[i].slice(2, 4), promotion: solution[i][4] || undefined }); } catch { /* off the line */ }
    let move = replay.fen() === chess.fen() ? solution[movesMade * 2] : "";
    if (!move) move = (await evaluate(chess.fen(), 20, 2500)).bestMoveUci;
    res.json({ success: true, data: { move } });
  } catch (err) { next(err); }
});

router.post("/:id/result", optionalAuthMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    await prisma.puzzle.update({
      where: { id: String(req.params.id) },
      data: { attempts: { increment: 1 }, ...(req.body?.solved ? { solves: { increment: 1 } } : {}) },
    }).catch(() => null);
    res.json({ success: true });
  } catch (err) { next(err); }
});

/* ----------------------------- upload / moderation ----------------------------- */

router.post("/", authMiddleware, guestRateLimit("tải câu đố", 30, 60 * 60_000), async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = normalizeFen(req.body?.fen);
    if ("error" in parsed) return fail(res, 400, parsed.error);
    const title = String(req.body?.title || "").trim().slice(0, 80);
    const description = String(req.body?.description || "").trim().slice(0, 300) || null;
    const exists = await prisma.puzzle.findFirst({ where: { fen: parsed.fen, status: { not: "rejected" } }, select: { id: true } });
    if (exists) return fail(res, 409, "Thế cờ này đã có trong kho câu đố");
    const result = await evaluate(parsed.fen, 24, 6000);
    if (result.score.type !== "mate" || result.score.value <= 0) {
      return fail(res, 400, `Stockfish không tìm thấy chiếu hết bắt buộc cho bên ${parsed.fen.split(" ")[1] === "w" ? "Trắng" : "Đen"} trong thế này. Kiểm tra lại bên đi trước hoặc vị trí quân.`);
    }
    const mateIn = result.score.value;
    if (mateIn > MAX_MATE) return fail(res, 400, `Chiếu hết sau ${mateIn} nước — quá dài (tối đa ${MAX_MATE})`);
    const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { name: true } });
    const admin = isAdmin(req);
    const puzzle = await prisma.puzzle.create({
      data: {
        fen: parsed.fen,
        title: title || `Chiếu hết sau ${mateIn} nước`,
        description,
        mateIn,
        solution: result.pv.slice(0, mateIn * 2 - 1).join(" "),
        authorId: req.user!.id,
        authorName: user?.name || "Người chơi",
        status: admin ? "approved" : "pending",
        reviewedAt: admin ? new Date() : null,
      },
    });
    res.status(201).json({ success: true, data: summary(puzzle) });
  } catch (err) { next(err); }
});

router.patch("/:id", authMiddleware, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "Chỉ admin mới duyệt được");
    const status = String(req.body?.status || "");
    const data: Record<string, unknown> = {};
    if (["approved", "rejected", "pending"].includes(status)) { data.status = status; data.reviewedAt = new Date(); }
    if (typeof req.body?.title === "string" && req.body.title.trim()) data.title = req.body.title.trim().slice(0, 80);
    const puzzle = await prisma.puzzle.update({ where: { id: String(req.params.id) }, data });
    res.json({ success: true, data: summary(puzzle) });
  } catch (err) { next(err); }
});

router.delete("/:id", authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const p = await prisma.puzzle.findUnique({ where: { id: String(req.params.id) } });
    if (!p) return fail(res, 404, "Không tìm thấy câu đố");
    if (!isAdmin(req) && !(p.authorId === req.user!.id && p.status !== "approved")) return fail(res, 403, "Bạn không thể xóa câu đố này");
    await prisma.puzzle.delete({ where: { id: p.id } });
    res.json({ success: true });
  } catch (err) { next(err); }
});

export default router;
