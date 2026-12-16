import type { Server, Socket } from "socket.io";
import { prisma } from "../database/prisma";

/**
 * Friends (registered users only), over Socket.IO.
 *
 * A request is a Friendship row "pending" from requester to addressee; accepting
 * flips it to "accepted". Every socket of a logged-in user joins `user:<id>`, so
 * changes and game invitations reach all of that user's tabs.
 * Head-to-head scores come from saved online games between the two accounts.
 */

interface Identity { id: string; userId: string | null; name: string }

interface FriendsHost {
  isOnline(userId: string): boolean;
  activeGameId(userId: string): string | null;
}

let io: Server | null = null;
let host: FriendsHost | null = null;

export function initFriends(server: Server, h: FriendsHost) {
  io = server;
  host = h;
}

const reply = (ack: unknown, payload: Record<string, unknown>) => {
  if (typeof ack === "function") ack(payload);
};
const isUuid = (value: unknown) => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
export const notifyUser = (userId: string, event: string, payload: unknown = {}) => io?.to(`user:${userId}`).emit(event, payload);

async function linkBetween(a: string, b: string) {
  return prisma.friendship.findFirst({
    where: { OR: [{ requesterId: a, addresseeId: b }, { requesterId: b, addresseeId: a }] },
  });
}

export async function areFriends(a: string, b: string): Promise<boolean> {
  const link = await linkBetween(a, b);
  return link?.status === "accepted";
}

/** My results against each of the given users: wins / draws / losses from my side. */
async function headToHead(me: string, others: string[]) {
  const record = new Map<string, { wins: number; draws: number; losses: number }>();
  for (const id of others) record.set(id, { wins: 0, draws: 0, losses: 0 });
  if (!others.length) return record;
  const games = await prisma.onlineGame.findMany({
    where: {
      OR: [
        { whiteUserId: me, blackUserId: { in: others } },
        { blackUserId: me, whiteUserId: { in: others } },
      ],
    },
    select: { whiteUserId: true, blackUserId: true, result: true },
  });
  for (const game of games) {
    const meWhite = game.whiteUserId === me;
    const other = (meWhite ? game.blackUserId : game.whiteUserId) as string;
    const r = record.get(other);
    if (!r) continue;
    if (game.result === "1/2-1/2") r.draws++;
    else if ((game.result === "1-0") === meWhite) r.wins++;
    else if (game.result === "1-0" || game.result === "0-1") r.losses++;
  }
  return record;
}

async function friendsList(userId: string) {
  const links = await prisma.friendship.findMany({
    where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const otherOf = (l: { requesterId: string; addresseeId: string }) => (l.requesterId === userId ? l.addresseeId : l.requesterId);
  const ids = [...new Set(links.map(otherOf))];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, avatarUrl: true } });
  const byId = new Map(users.map((u) => [u.id, u]));
  const accepted = links.filter((l) => l.status === "accepted").map(otherOf);
  const record = await headToHead(userId, accepted);
  const person = (id: string) => {
    const u = byId.get(id);
    return u ? { id, name: u.name, avatarUrl: u.avatarUrl, online: host?.isOnline(id) ?? false, playingGameId: host?.activeGameId(id) ?? null } : null;
  };
  return {
    friends: accepted.map((id) => {
      const p = person(id);
      return p && { ...p, record: record.get(id) ?? { wins: 0, draws: 0, losses: 0 } };
    }).filter(Boolean)
      .sort((a, b) => Number(b!.online) - Number(a!.online) || a!.name.localeCompare(b!.name, "vi")),
    incoming: links.filter((l) => l.status === "pending" && l.addresseeId === userId).map((l) => person(l.requesterId)).filter(Boolean),
    outgoing: links.filter((l) => l.status === "pending" && l.requesterId === userId).map((l) => person(l.addresseeId)).filter(Boolean),
  };
}

export function attachFriendsSocket(socket: Socket, identity: Identity) {
  const userId = identity.userId;
  const needAccount = (ack: unknown) => {
    if (userId) return false;
    reply(ack, { ok: false, error: "Hãy đăng nhập để dùng tính năng bạn bè" });
    return true;
  };

  socket.on("friends:list", async (ack) => {
    if (needAccount(ack)) return;
    try {
      reply(ack, { ok: true, ...(await friendsList(userId!)) });
    } catch {
      reply(ack, { ok: false, error: "Không tải được danh sách bạn bè" });
    }
  });

  // Find people by name (or exact email) to send a request.
  socket.on("friends:search", async (raw, ack) => {
    if (needAccount(ack)) return;
    const q = String(raw?.q || "").trim();
    if (q.length < 2) return reply(ack, { ok: true, users: [] });
    try {
      const users = await prisma.user.findMany({
        where: {
          id: { not: userId! },
          OR: [{ name: { contains: q, mode: "insensitive" } }, { username: { startsWith: q.toLowerCase() } }, { email: q.toLowerCase() }],
        },
        select: { id: true, name: true, avatarUrl: true },
        take: 10,
      });
      const links = await prisma.friendship.findMany({
        where: { OR: [{ requesterId: userId!, addresseeId: { in: users.map((u) => u.id) } }, { addresseeId: userId!, requesterId: { in: users.map((u) => u.id) } }] },
      });
      reply(ack, {
        ok: true,
        users: users.map((u) => {
          const link = links.find((l) => l.requesterId === u.id || l.addresseeId === u.id);
          const relation = !link ? "none" : link.status === "accepted" ? "friend" : link.requesterId === userId ? "outgoing" : "incoming";
          return { ...u, relation, online: host?.isOnline(u.id) ?? false };
        }),
      });
    } catch {
      reply(ack, { ok: false, error: "Không tìm được" });
    }
  });

  socket.on("friends:request", async (raw, ack) => {
    if (needAccount(ack)) return;
    const other = String(raw?.userId || "");
    if (!isUuid(other) || other === userId) return reply(ack, { ok: false, error: "Người dùng không hợp lệ" });
    try {
      const target = await prisma.user.findUnique({ where: { id: other }, select: { id: true } });
      if (!target) return reply(ack, { ok: false, error: "Không tìm thấy người chơi" });
      const link = await linkBetween(userId!, other);
      if (link?.status === "accepted") return reply(ack, { ok: false, error: "Hai bạn đã là bạn bè" });
      if (link && link.requesterId === other) {
        // They already asked me: accept instead of creating a second request.
        await prisma.friendship.update({ where: { id: link.id }, data: { status: "accepted" } });
      } else if (!link) {
        const pending = await prisma.friendship.count({ where: { requesterId: userId!, status: "pending" } });
        if (pending >= 50) return reply(ack, { ok: false, error: "Bạn có quá nhiều lời mời đang chờ" });
        await prisma.friendship.create({ data: { requesterId: userId!, addresseeId: other } });
      }
      notifyUser(other, "friends:changed", { from: identity.name });
      notifyUser(userId!, "friends:changed");
      reply(ack, { ok: true });
    } catch {
      reply(ack, { ok: false, error: "Không gửi được lời mời" });
    }
  });

  socket.on("friends:respond", async (raw, ack) => {
    if (needAccount(ack)) return;
    const other = String(raw?.userId || "");
    try {
      const link = await prisma.friendship.findUnique({ where: { requesterId_addresseeId: { requesterId: other, addresseeId: userId! } } });
      if (!link || link.status !== "pending") return reply(ack, { ok: false, error: "Không có lời mời này" });
      if (raw?.accept) await prisma.friendship.update({ where: { id: link.id }, data: { status: "accepted" } });
      else await prisma.friendship.delete({ where: { id: link.id } });
      notifyUser(other, "friends:changed");
      notifyUser(userId!, "friends:changed");
      reply(ack, { ok: true });
    } catch {
      reply(ack, { ok: false, error: "Thao tác thất bại" });
    }
  });

  // Unfriend, cancel my request, or decline theirs.
  socket.on("friends:remove", async (raw, ack) => {
    if (needAccount(ack)) return;
    const other = String(raw?.userId || "");
    try {
      const link = await linkBetween(userId!, other);
      if (link) await prisma.friendship.delete({ where: { id: link.id } });
      notifyUser(other, "friends:changed");
      notifyUser(userId!, "friends:changed");
      reply(ack, { ok: true });
    } catch {
      reply(ack, { ok: false, error: "Thao tác thất bại" });
    }
  });

  /* ------------------------------ chat ------------------------------ */

  const message = (m: { id: string; senderId: string; recipientId: string; body: string; createdAt: Date; readAt: Date | null }) =>
    ({ id: m.id, from: m.senderId, to: m.recipientId, body: m.body, createdAt: m.createdAt, read: Boolean(m.readAt) });
  const sentAt: number[] = [];

  // Latest messages with one friend (older pages with `before`); marks theirs as read.
  socket.on("chat:history", async (raw, ack) => {
    if (needAccount(ack)) return;
    const other = String(raw?.userId || "");
    if (!isUuid(other)) return reply(ack, { ok: false, error: "Người dùng không hợp lệ" });
    try {
      const before = raw?.before ? new Date(String(raw.before)) : null;
      const rows = await prisma.directMessage.findMany({
        where: {
          OR: [{ senderId: userId!, recipientId: other }, { senderId: other, recipientId: userId! }],
          ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      });
      const marked = await prisma.directMessage.updateMany({ where: { senderId: other, recipientId: userId!, readAt: null }, data: { readAt: new Date() } });
      if (marked.count) notifyUser(other, "chat:read", { by: userId });
      reply(ack, { ok: true, messages: rows.reverse().map(message), more: rows.length === 50 });
    } catch {
      reply(ack, { ok: false, error: "Không tải được tin nhắn" });
    }
  });

  socket.on("chat:send", async (raw, ack) => {
    if (needAccount(ack)) return;
    const other = String(raw?.userId || "");
    const body = String(raw?.body || "").replace(/\s+$/g, "").slice(0, 1000);
    if (!isUuid(other) || !body.trim()) return reply(ack, { ok: false, error: "Tin nhắn trống" });
    const now = Date.now();
    while (sentAt.length && now - sentAt[0] > 10_000) sentAt.shift();
    if (sentAt.length >= 8) return reply(ack, { ok: false, error: "Bạn gửi nhanh quá, chờ vài giây nhé" });
    try {
      if (!(await areFriends(userId!, other))) return reply(ack, { ok: false, error: "Chỉ nhắn tin được với bạn bè" });
      sentAt.push(now);
      const row = await prisma.directMessage.create({ data: { senderId: userId!, recipientId: other, body } });
      const payload = { ...message(row), fromName: identity.name };
      notifyUser(other, "chat:message", payload);
      notifyUser(userId!, "chat:message", payload);
      reply(ack, { ok: true, message: payload });
    } catch {
      reply(ack, { ok: false, error: "Không gửi được tin nhắn" });
    }
  });

  socket.on("chat:read", async (raw, ack) => {
    if (needAccount(ack)) return;
    const other = String(raw?.userId || "");
    if (!isUuid(other)) return reply(ack, { ok: false });
    try {
      const marked = await prisma.directMessage.updateMany({ where: { senderId: other, recipientId: userId!, readAt: null }, data: { readAt: new Date() } });
      if (marked.count) notifyUser(other, "chat:read", { by: userId });
      reply(ack, { ok: true });
    } catch {
      reply(ack, { ok: false });
    }
  });

  // Unread counts per friend (for badges).
  socket.on("chat:unread", async (ack) => {
    if (needAccount(ack)) return;
    try {
      const rows = await prisma.directMessage.groupBy({ by: ["senderId"], where: { recipientId: userId!, readAt: null }, _count: true });
      reply(ack, { ok: true, unread: Object.fromEntries(rows.map((r) => [r.senderId, r._count])) });
    } catch {
      reply(ack, { ok: false, unread: {} });
    }
  });

  socket.on("friends:h2h", async (raw, ack) => {
    if (needAccount(ack)) return;
    const other = String(raw?.userId || "");
    if (!isUuid(other)) return reply(ack, { ok: false, error: "Người dùng không hợp lệ" });
    try {
      const games = await prisma.onlineGame.findMany({
        where: { OR: [{ whiteUserId: userId!, blackUserId: other }, { whiteUserId: other, blackUserId: userId! }] },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: { id: true, whiteUserId: true, whiteName: true, blackName: true, result: true, timeControl: true, termination: true, createdAt: true },
      });
      const record = (await headToHead(userId!, [other])).get(other);
      reply(ack, { ok: true, record, games: games.map((g) => ({ ...g, meWhite: g.whiteUserId === userId })) });
    } catch {
      reply(ack, { ok: false, error: "Không tải được lịch sử đối đầu" });
    }
  });
}
