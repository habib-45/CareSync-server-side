import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  listContactTickets,
  submitContactTicket,
  updateContactTicket,
} from "../controllers/contactController.js";
import { authorize, protect } from "../middleware/auth.js";

const router = Router();

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many messages submitted. Please try again later." },
});

router.post("/", contactLimiter, submitContactTicket);

// Admin ticket desk
router.get("/", protect, authorize("admin"), listContactTickets);
router.patch("/:id", protect, authorize("admin"), updateContactTicket);

export default router;
