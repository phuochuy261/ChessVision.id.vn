import { Router } from "express";
import { getUserProfile } from "../../realtime/tournaments";

const router = Router();

/** Public profile: name, online record and tournament podium places. */
router.get("/:id/profile", async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return void res.status(404).json({ success: false, message: "Không tìm thấy người chơi" });
    const profile = await getUserProfile(id);
    if (!profile) return void res.status(404).json({ success: false, message: "Không tìm thấy người chơi" });
    res.json({ success: true, data: profile });
  } catch (err) {
    next(err);
  }
});

export default router;
