import { Router } from "express";
import { adminAnalytics, operatorAnalytics } from "../controllers/analyticsController.js";
import { authorize, protect } from "../middleware/auth.js";

const router = Router();

router.get("/operator", protect, authorize("operator"), operatorAnalytics);
router.get("/admin", protect, authorize("admin"), adminAnalytics);

export default router;
