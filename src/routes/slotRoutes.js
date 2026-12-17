import { Router } from "express";
import {
  createSlot,
  deleteSlot,
  listMySlots,
  listPublicSlots,
  updateSlot,
} from "../controllers/slotController.js";
import { authorize, protect } from "../middleware/auth.js";

const router = Router();

// Public availability lookup
router.get("/", listPublicSlots);

// Operator-only schedule management (JWT + role protected)
router.get("/mine", protect, authorize("operator"), listMySlots);
router.post("/", protect, authorize("operator"), createSlot);
router.put("/:id", protect, authorize("operator"), updateSlot);
router.patch("/:id", protect, authorize("operator"), updateSlot);
router.delete("/:id", protect, authorize("operator"), deleteSlot);

export default router;
