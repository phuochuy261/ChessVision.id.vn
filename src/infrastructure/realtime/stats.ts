import { Router } from "express";
import { prisma } from "../database/prisma";

/**
 * Public site counters: people connected right now (signed in or guest, counted once per
 * person across tabs) and accounts registered. The realtime server supplies the live count.
 */
let countOnline: () => number = () => 0;
export function setOnlineCounter(counter: () => number) {
  countOnline = counter;
}

let registered = { at: 0, value: 0 };
export const statsRoutes = Router();
statsRoutes.get("/", async (_req, res, next) => {
  try {
    if (Date.now() - registered.at > 60_000) registered = { at: Date.now(), value: await prisma.user.count() };
    res.set("Cache-Control", "no-store");
    res.json({ success: true, data: { online: countOnline(), registered: registered.value } });
  } catch (err) {
    next(err);
  }
});
