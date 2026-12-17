import { Router } from "express";
import {
  featuredDoctors,
  getClinics,
  getDepartments,
  getDoctorById,
  listDoctorReviews,
  listDoctors,
} from "../controllers/doctorController.js";

const router = Router();

router.get("/", listDoctors);
router.get("/featured", featuredDoctors);
router.get("/departments", getDepartments);
router.get("/clinics", getClinics);
router.get("/:id", getDoctorById);
router.get("/:id/reviews", listDoctorReviews);

export default router;
