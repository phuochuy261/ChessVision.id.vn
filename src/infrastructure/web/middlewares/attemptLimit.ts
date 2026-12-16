import { Request, Response, NextFunction } from "express";
import { AppError } from "../../../domain/errors/AppError";

/**
 * In-memory limiter for sensitive auth endpoints (password guessing, reset-email spam).
 * Each rule counts attempts per key (IP, IP + account, ...) inside a sliding window.
 * With `failuresOnly`, only responses with status >= 400 count, so normal users who
 * type the right password are never blocked.
 *
 * Kept in memory on purpose: the API runs as a single Render instance. Behind several
 * instances this would move to Redis or the database.
 */
interface Rule {
  /** Builds the key for this request; return null to skip the rule. */
  key: (req: Request) => string | null;
  max: number;
  windowMs: number;
}

interface Options {
  name: string;
  rules: Rule[];
  failuresOnly?: boolean;
}

const MAX_KEYS = 20_000;

export function attemptLimit({ name, rules, failuresOnly = false }: Options) {
  const stores = rules.map(() => new Map<string, number[]>());

  const prune = (store: Map<string, number[]>, windowMs: number, now: number) => {
    if (store.size <= MAX_KEYS) return;
    for (const [key, times] of store) if (!times.some((t) => now - t < windowMs)) store.delete(key);
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const keys = rules.map((rule) => rule.key(req));

    for (let i = 0; i < rules.length; i += 1) {
      const key = keys[i];
      if (!key) continue;
      const { max, windowMs } = rules[i];
      const recent = (stores[i].get(key) || []).filter((t) => now - t < windowMs);
      stores[i].set(key, recent);
      if (recent.length >= max) {
        const waitSeconds = Math.ceil((windowMs - (now - recent[0])) / 1000);
        res.setHeader("Retry-After", String(waitSeconds));
        const wait = waitSeconds >= 60 ? `${Math.ceil(waitSeconds / 60)} phút` : `${waitSeconds} giây`;
        next(new AppError(`Bạn đã thử ${name} quá nhiều lần. Vui lòng thử lại sau ${wait}.`, 429));
        return;
      }
    }

    const record = () => {
      const at = Date.now();
      rules.forEach((rule, i) => {
        const key = keys[i];
        if (!key) return;
        const list = stores[i].get(key) || [];
        list.push(at);
        stores[i].set(key, list);
        prune(stores[i], rule.windowMs, at);
      });
    };

    if (failuresOnly) res.on("finish", () => { if (res.statusCode >= 400 && res.statusCode !== 429) record(); });
    else record();
    next();
  };
}

const ip = (req: Request) => req.ip || "unknown";
/** The login field holds an email or a username. */
const account = (req: Request) => {
  const value = req.body?.email;
  return typeof value === "string" && value.trim() ? value.trim().toLowerCase() : null;
};

const MIN = 60_000;

/** Wrong passwords: 10 per account per IP, 30 per IP (many accounts), 50 per account (many IPs) — per 15 min. */
export const loginLimit = attemptLimit({
  name: "đăng nhập",
  failuresOnly: true,
  rules: [
    { key: (req) => { const a = account(req); return a ? `${ip(req)}|${a}` : null; }, max: 10, windowMs: 15 * MIN },
    { key: ip, max: 30, windowMs: 15 * MIN },
    { key: account, max: 50, windowMs: 15 * MIN },
  ],
});

/** New accounts: 10 per IP per hour. */
export const registerLimit = attemptLimit({
  name: "đăng ký",
  rules: [{ key: ip, max: 10, windowMs: 60 * MIN }],
});

/** Reset emails: 3 per address and 6 per IP per hour. */
export const forgotPasswordLimit = attemptLimit({
  name: "gửi email đặt lại mật khẩu",
  rules: [
    { key: account, max: 3, windowMs: 60 * MIN },
    { key: ip, max: 6, windowMs: 60 * MIN },
  ],
});

/** Guessing reset tokens: 10 failures per IP per 15 min. */
export const resetPasswordLimit = attemptLimit({
  name: "đặt lại mật khẩu",
  failuresOnly: true,
  rules: [{ key: ip, max: 10, windowMs: 15 * MIN }],
});

/** Wrong current password while logged in: 10 failures per IP per 15 min. */
export const changePasswordLimit = attemptLimit({
  name: "đổi mật khẩu",
  failuresOnly: true,
  rules: [{ key: ip, max: 10, windowMs: 15 * MIN }],
});
