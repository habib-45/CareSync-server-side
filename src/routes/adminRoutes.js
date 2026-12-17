import { Router } from "express";
import {
  listAdminAppointments,
  listAdminDoctors,
  listAdminPayments,
  listUsers,
  setDoctorActive,
  setUserRole,
  setUserStatus,
  toggleDoctorBadge,
  verifyDoctor,
} from "../controllers/adminController.js";
import { authorize, protect } from "../middleware/auth.js";

const router = Router();

router.use(protect, authorize("admin"));

router.get("/doctors", listAdminDoctors);
router.patch("/doctors/:id/verify", verifyDoctor);
router.patch("/doctors/:id/badge", toggleDoctorBadge);
router.patch("/doctors/:id/status", setDoctorActive);

router.get("/users", listUsers);
router.patch("/users/:id/status", setUserStatus);
router.patch("/users/:id/role", setUserRole);

router.get("/appointments", listAdminAppointments);
router.get("/payments", listAdminPayments);

export default router;
