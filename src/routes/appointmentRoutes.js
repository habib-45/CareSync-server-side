import { Router } from "express";
import {
  cancelAppointment,
  createAppointment,
  getAppointmentById,
  getMyAppointments,
  getOperatorQueue,
  issuePrescription,
  saveConsultationNotes,
  submitReview,
  updateAppointmentStatus,
  updateAttendance,
} from "../controllers/appointmentController.js";
import { authorize, protect } from "../middleware/auth.js";

const router = Router();

router.use(protect);

router.post("/", authorize("patient"), createAppointment);
router.get("/my", authorize("patient"), getMyAppointments);
router.get("/queue", authorize("operator"), getOperatorQueue);
router.get("/:id", getAppointmentById);
router.patch("/:id/cancel", authorize("patient"), cancelAppointment);
router.post("/:id/review", authorize("patient"), submitReview);

// Operator consultation workflow
router.patch("/:id/attendance", authorize("operator"), updateAttendance);
router.patch("/:id/status", authorize("operator"), updateAppointmentStatus);
router.put("/:id/prescription", authorize("operator"), issuePrescription);
router.put("/:id/notes", authorize("operator"), saveConsultationNotes);

export default router;
