import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  googleCallback,
  googleStart,
  login,
  me,
  register,
} from "../controllers/authController.js";
import { protect } from "../middleware/auth.js";

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 80,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many authentication attempts. Please try again shortly." },
});

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.get("/me", protect, me);
router.get("/google", googleStart);
router.get("/google/callback", googleCallback);

export default router;
