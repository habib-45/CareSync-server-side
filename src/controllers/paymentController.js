import crypto from "node:crypto";
import { env } from "../config/env.js";
import { HOSPITAL } from "../config/constants.js";
import { Appointment } from "../models/Appointment.js";
import { Payment } from "../models/Payment.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import { formatDatePretty, formatTime12, todayISO, toMinutes } from "../utils/helpers.js";
import { isValidId } from "../utils/token.js";
import {
  gatewayMode,
  markPaymentFailed,
  markPaymentPaid,
  validateSslcommerzPayment,
} from "../services/paymentService.js";
import { releaseExpiredHolds } from "../services/appointmentService.js";

const shape = (doc) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return { ...plain, id: String(plain._id) };
};

function clientRedirect(res, path, params = {}) {
  const query = new URLSearchParams(params).toString();
  return res.redirect(`${env.clientUrl}${path}${query ? `?${query}` : ""}`);
}

function formatTxnId() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `CS-TXN-${stamp}-${rand}`;
}

export const initPayment = asyncHandler(async (req, res) => {
  const { appointmentId } = req.body || {};
  if (!isValidId(appointmentId)) throw new ApiError(400, "A valid appointment id is required.");

  await releaseExpiredHolds();
  const appointment = await Appointment.findById(appointmentId).populate("doctor", "name email phone");
  if (!appointment) throw new ApiError(404, "Appointment not found.");
  if (String(appointment.patient) !== String(req.user._id)) {
    throw new ApiError(403, "You can only pay for your own appointments.");
  }
  if (appointment.paymentStatus === "paid") {
    throw new ApiError(409, "This appointment has already been paid and confirmed.");
  }
  if (appointment.status !== "pending") {
    throw new ApiError(409, "This appointment is no longer awaiting payment. Please book a new slot.");
  }

  const now = new Date();
  const today = todayISO();
  if (
    appointment.date < today ||
    (appointment.date === today &&
      toMinutes(appointment.startTime) <= now.getHours() * 60 + now.getMinutes())
  ) {
    throw new ApiError(400, "This consultation time has already passed. Please book a future slot.");
  }

  // Retire any older abandoned sessions for this appointment.
  await Payment.updateMany(
    { appointment: appointment._id, status: "pending" },
    { $set: { status: "cancelled" } }
  );

  const gateway = gatewayMode();
  const transactionId = formatTxnId();
  const payment = await Payment.create({
    appointment: appointment._id,
    bookingRef: appointment.bookingRef,
    patient: req.user._id,
    patientName: req.user.name,
    doctor: appointment.doctor?._id || appointment.doctor,
    doctorName: appointment.doctorName,
    department: appointment.department,
    amount: appointment.fee,
    currency: env.payment.currency,
    gateway,
    transactionId,
    status: "pending",
  });

  let gatewayUrl = "";

  if (gateway === "sslcommerz") {
    const productName = `Consultation — Dr. ${appointment.doctorName} (${appointment.department})`;
    const form = new URLSearchParams({
      store_id: env.payment.storeId,
      store_passwd: env.payment.storePassword,
      total_amount: String(appointment.fee),
      currency: env.payment.currency,
      tran_id: transactionId,
      success_url: `${env.apiUrl}/api/payments/sslcommerz/success`,
      fail_url: `${env.apiUrl}/api/payments/sslcommerz/fail`,
      cancel_url: `${env.apiUrl}/api/payments/sslcommerz/cancel`,
      ipn_url: `${env.apiUrl}/api/payments/sslcommerz/ipn`,
      cus_name: req.user.name,
      cus_email: req.user.email,
      cus_add1: req.user.address || "Cox's Bazar",
      cus_city: "Cox's Bazar",
      cus_state: "Chattogram",
      cus_postcode: "4700",
      cus_country: "Bangladesh",
      cus_phone: appointment.patientPhone || req.user.phone || "01700000000",
      ship_name: req.user.name,
      ship_add1: "Cox's Bazar",
      ship_city: "Cox's Bazar",
      ship_state: "Chattogram",
      ship_postcode: "4700",
      ship_country: "Bangladesh",
      shipping_method: "NO",
      product_name: productName,
      product_category: "Healthcare",
      product_profile: "general",
      value_a: appointment.bookingRef,
      value_b: String(appointment._id),
    });

    try {
      const response = await fetch(env.payment.initUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      const data = await response.json();
      if (!response.ok || data.status !== "SUCCESS" || !data.GatewayPageURL) {
        throw new Error(data.failedreason || data.status || "SSLCommerz session creation failed");
      }
      gatewayUrl = data.GatewayPageURL;
      payment.gatewayPageUrl = gatewayUrl;
      payment.rawResponse = { init: data };
      await payment.save();
    } catch (error) {
      payment.status = "failed";
      payment.rawResponse = { error: error.message };
      await payment.save();
      throw new ApiError(502, `Could not reach the payment gateway: ${error.message}`);
    }
  } else {
    gatewayUrl = `${env.apiUrl}/api/payments/demo-checkout?txn=${encodeURIComponent(transactionId)}`;
    payment.gatewayPageUrl = gatewayUrl;
    await payment.save();
  }

  res.status(201).json({
    success: true,
    message: "Secure payment session created.",
    gateway,
    gatewayUrl,
    transactionId,
    amount: appointment.fee,
    currency: env.payment.currency,
    appointment: shape(appointment.toObject()),
  });
});

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function demoCheckoutHtml(payment, appointment) {
  const action = `${env.apiUrl}/api/payments/demo-complete`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>CareSync Sandbox Checkout — ${escapeHtml(payment.transactionId)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background: #f3f6f2; color: #102a27; min-height: 100vh; display: grid; place-items: center; padding: 24px; }
  .wrap { width: 100%; max-width: 460px; }
  .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 16px; font-weight: 700; letter-spacing: -0.02em; }
  .mark { width: 34px; height: 34px; border-radius: 10px; background: #0f4c45; color: #d8f3e7; display: grid; place-items: center; font-size: 18px; }
  .card { background: #fff; border: 1px solid #dbe5e1; border-radius: 22px; padding: 26px; box-shadow: 0 20px 50px -30px rgba(15, 76, 69, .45); }
  .eyebrow { font-size: 11px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #0f766e; }
  h1 { font-size: 22px; margin: 6px 0 18px; letter-spacing: -0.03em; }
  .amount { background: #f3f7f4; border-radius: 16px; padding: 18px; margin-bottom: 18px; }
  .amount span { display: block; font-size: 12px; color: #5b6f6b; margin-bottom: 4px; }
  .amount strong { font-size: 32px; letter-spacing: -0.04em; }
  dl { margin: 0 0 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; font-size: 13px; }
  dt { color: #6b7f7b; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 2px; }
  dd { margin: 0; font-weight: 600; }
  .actions { display: grid; gap: 10px; }
  button { width: 100%; padding: 13px 16px; border-radius: 12px; border: 0; font-size: 14px; font-weight: 700; cursor: pointer; font-family: inherit; }
  .pay { background: #0f4c45; color: #fff; }
  .pay:hover { background: #0b3d37; }
  .fail { background: #fff1ee; color: #b42318; }
  .cancel { background: transparent; color: #5b6f6b; border: 1px solid #dbe5e1; }
  .note { font-size: 11.5px; color: #728682; line-height: 1.55; margin: 16px 0 0; }
  .secure { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #0f766e; font-weight: 600; margin-bottom: 14px; }
  .back { display:block; text-align:center; font-size: 12px; color: #5b6f6b; margin-top: 16px; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="brand"><div class="mark">✚</div> CareSync · ${escapeHtml(HOSPITAL.name)}</div>
    <div class="card">
      <div class="secure">🔒 Sandbox checkout — no real card is charged</div>
      <div class="eyebrow">CareSync Payment Sandbox</div>
      <h1>Confirm your consultation</h1>
      <div class="amount"><span>Total payable</span><strong>৳ ${Number(payment.amount).toLocaleString("en-BD")}</strong></div>
      <dl>
        <div><dt>Specialist</dt><dd>Dr. ${escapeHtml(payment.doctorName)}</dd></div>
        <div><dt>Department</dt><dd>${escapeHtml(payment.department)}</dd></div>
        <div><dt>Schedule</dt><dd>${escapeHtml(formatDatePretty(appointment.date))}</dd></div>
        <div><dt>Time</dt><dd>${escapeHtml(formatTime12(appointment.startTime))} – ${escapeHtml(formatTime12(appointment.endTime))}</dd></div>
        <div><dt>Mode</dt><dd>${escapeHtml(appointment.mode)}</dd></div>
        <div><dt>Booking ref</dt><dd>${escapeHtml(appointment.bookingRef)}</dd></div>
      </dl>
      <form method="POST" action="${escapeHtml(action)}" class="actions">
        <input type="hidden" name="txn" value="${escapeHtml(payment.transactionId)}" />
        <button class="pay" type="submit" name="outcome" value="success">Pay ৳${Number(payment.amount).toLocaleString("en-BD")} &amp; confirm booking</button>
        <button class="fail" type="submit" name="outcome" value="fail">Simulate a failed payment</button>
        <button class="cancel" type="submit" name="outcome" value="cancel">Cancel &amp; release slot</button>
      </form>
      <p class="note">This sandbox gateway mirrors the production SSLCommerz flow: a transaction is recorded, the slot is confirmed only after payment verification, and failed or cancelled payments release the slot automatically. Production mode connects to SSLCommerz hosted checkout.</p>
    </div>
    <a class="back" href="${escapeHtml(env.clientUrl)}/doctors">← Back to CareSync specialists</a>
  </div>
</body>
</html>`;
}

export const demoCheckout = asyncHandler(async (req, res) => {
  const txn = String(req.query.txn || "");
  const payment = await Payment.findOne({ transactionId: txn });
  if (!payment) {
    return res.status(404).send("<!doctype html><html><body style='font-family:sans-serif;padding:40px'><h1>Payment session not found</h1><p>This checkout link is invalid or has expired.</p></body></html>");
  }
  const appointment = await Appointment.findById(payment.appointment);
  if (!appointment) {
    return res.status(404).send("<!doctype html><html><body style='font-family:sans-serif;padding:40px'><h1>Appointment not found</h1></body></html>");
  }
  if (payment.status !== "pending") {
    const target = payment.status === "paid" ? "success" : "cancel";
    return clientRedirect(res, `/payment/${target}`, {
      booking: payment.bookingRef,
      txn: payment.transactionId,
    });
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(demoCheckoutHtml(payment, appointment));
});

export const demoComplete = asyncHandler(async (req, res) => {
  const txn = String(req.body?.txn || "");
  const outcome = String(req.body?.outcome || "cancel");
  const payment = await Payment.findOne({ transactionId: txn });
  if (!payment) return clientRedirect(res, "/payment/fail", { reason: "session_not_found" });

  if (outcome === "success") {
    await markPaymentPaid(payment, {
      valId: `DEMO-VAL-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      bankTransactionId: `DEMO-BANK-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      cardType: "SANDBOX",
      rawResponse: { gateway: "demo", outcome: "success" },
    });
    return clientRedirect(res, "/payment/success", {
      booking: payment.bookingRef,
      txn: payment.transactionId,
    });
  }

  if (outcome === "fail") {
    await markPaymentFailed(payment, "failed", { rawResponse: { gateway: "demo", outcome: "fail" } });
    return clientRedirect(res, "/payment/fail", {
      booking: payment.bookingRef,
      txn: payment.transactionId,
    });
  }

  await markPaymentFailed(payment, "cancelled", { rawResponse: { gateway: "demo", outcome: "cancel" } });
  return clientRedirect(res, "/payment/cancel", {
    booking: payment.bookingRef,
    txn: payment.transactionId,
  });
});

async function finishSslcommerz(payload, outcome) {
  const tranId = String(payload.tran_id || "");
  const payment = await Payment.findOne({ transactionId: tranId });
  if (!payment) return { payment: null, reason: "transaction_not_found" };

  if (outcome === "success") {
    const validation = await validateSslcommerzPayment(payload.val_id);
    const amountOk =
      validation.valid && Number(validation.raw.amount || payment.amount) >= Number(payment.amount) - 0.01;
    if (!validation.valid || !amountOk) {
      await markPaymentFailed(payment, "failed", { rawResponse: { callback: payload, validation: validation.raw } });
      return { payment, reason: "validation_failed" };
    }
    await markPaymentPaid(payment, {
      valId: payload.val_id,
      bankTransactionId: payload.bank_tran_id || validation.raw.bank_tran_id || "",
      cardType: payload.card_type || validation.raw.card_type || "",
      rawResponse: { callback: payload, validation: validation.raw },
    });
    return { payment };
  }

  await markPaymentFailed(payment, outcome === "cancel" ? "cancelled" : "failed", {
    rawResponse: { callback: payload },
  });
  return { payment };
}

function gatewayPayload(req) {
  return { ...(req.query || {}), ...(req.body || {}) };
}

export const sslSuccess = asyncHandler(async (req, res) => {
  const payload = gatewayPayload(req);
  const { payment, reason } = await finishSslcommerz(payload, "success");
  if (!payment) return clientRedirect(res, "/payment/fail", { txn: payload.tran_id || "", reason });
  if (payment.status !== "paid") {
    return clientRedirect(res, "/payment/fail", {
      booking: payment.bookingRef,
      txn: payment.transactionId,
      reason: reason || "payment_failed",
    });
  }
  return clientRedirect(res, "/payment/success", {
    booking: payment.bookingRef,
    txn: payment.transactionId,
  });
});

export const sslFail = asyncHandler(async (req, res) => {
  const { payment, reason } = await finishSslcommerz(gatewayPayload(req), "fail");
  return clientRedirect(res, "/payment/fail", {
    booking: payment?.bookingRef || "",
    txn: payment?.transactionId || req.body?.tran_id || "",
    reason: reason || "gateway_declined",
  });
});

export const sslCancel = asyncHandler(async (req, res) => {
  const { payment } = await finishSslcommerz(gatewayPayload(req), "cancel");
  return clientRedirect(res, "/payment/cancel", {
    booking: payment?.bookingRef || "",
    txn: payment?.transactionId || req.body?.tran_id || "",
  });
});

export const sslIpn = asyncHandler(async (req, res) => {
  const payload = gatewayPayload(req);
  const { payment } = await finishSslcommerz(payload, "success");
  res.status(200).json({ success: Boolean(payment), status: payment?.status || "unknown" });
});

export const getPaymentStatus = asyncHandler(async (req, res) => {
  const { appointmentId } = req.params;
  if (!isValidId(appointmentId)) throw new ApiError(400, "Invalid appointment id.");
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw new ApiError(404, "Appointment not found.");

  const allowed =
    req.user.role === "admin" ||
    String(appointment.patient) === String(req.user._id) ||
    String(appointment.doctor) === String(req.user._id);
  if (!allowed) throw new ApiError(403, "You do not have access to this payment record.");

  const payment = await Payment.findOne({ appointment: appointment._id }).sort({ createdAt: -1 }).lean();
  res.json({
    success: true,
    appointmentStatus: appointment.status,
    paymentStatus: appointment.paymentStatus,
    bookingRef: appointment.bookingRef,
    payment: shape(payment),
  });
});

export const getMyPayments = asyncHandler(async (req, res) => {
  const filter = req.user.role === "patient" ? { patient: req.user._id } : { doctor: req.user._id };
  const payments = await Payment.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ success: true, count: payments.length, payments: payments.map(shape) });
});
