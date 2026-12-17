import { Router } from "express";
import rateLimit from "express-rate-limit";
import { chatWithAssistant } from "../controllers/aiController.js";

const router = Router();

const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "AI assistant is receiving many requests. Please wait a moment and try again." },
});

router.post("/chat", aiLimiter, chatWithAssistant);

export default router;
