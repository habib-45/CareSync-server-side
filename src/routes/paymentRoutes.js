import { Router } from "express";
import {
  demoCheckout,
  demoComplete,
  getMyPayments,
  getPaymentStatus,
  initPayment,
  sslCancel,
  sslFail,
  sslIpn,
  sslSuccess,
} from "../controllers/paymentController.js";
import { authorize, protect } from "../middleware/auth.js";

const router = Router();

// Patient-initiated checkout session
router.post("/init", protect, authorize("patient"), initPayment);
router.get("/status/:appointmentId", protect, getPaymentStatus);
router.get("/my", protect, getMyPayments);

// Built-in sandbox gateway (used when SSLCommerz sandbox credentials are absent)
router.get("/demo-checkout", demoCheckout);
router.post("/demo-complete", demoComplete);

// SSLCommerz hosted checkout callbacks (browser POST + GET/IPN support)
for (const [path, handler] of [
  ["/sslcommerz/success", sslSuccess],
  ["/sslcommerz/fail", sslFail],
  ["/sslcommerz/cancel", sslCancel],
  ["/sslcommerz/ipn", sslIpn],
]) {
  router.post(path, handler);
  router.get(path, handler);
}

export default router;
