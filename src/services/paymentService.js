import { env } from "../config/env.js";
import { Appointment } from "../models/Appointment.js";
import { Payment } from "../models/Payment.js";
import { Slot } from "../models/Slot.js";
import { releaseSlot } from "./appointmentService.js";

export function gatewayMode() {
  return env.payment.sslcommerzEnabled ? "sslcommerz" : "demo";
}

export async function markPaymentPaid(payment, details = {}) {
  if (!payment) return null;
  const fresh = await Payment.findById(payment._id);
  if (!fresh) return null;
  if (fresh.status === "paid") return fresh;

  fresh.status = "paid";
  fresh.paidAt = new Date();
  fresh.valId = details.valId || fresh.valId || "";
  fresh.bankTransactionId = details.bankTransactionId || fresh.bankTransactionId || "";
  fresh.cardType = details.cardType || fresh.cardType || "";
  fresh.rawResponse = details.rawResponse || fresh.rawResponse;
  await fresh.save();

  const appointment = await Appointment.findById(fresh.appointment);
  if (appointment) {
    if (appointment.status === "pending") {
      appointment.status = "confirmed";
      appointment.paymentStatus = "paid";
      await appointment.save();
      await Slot.updateOne(
        { _id: appointment.slot, appointment: appointment._id },
        { $set: { status: "booked" } }
      );
    } else if (appointment.status !== "cancelled") {
      appointment.paymentStatus = "paid";
      await appointment.save();
    }
  }
  return fresh;
}

export async function markPaymentFailed(payment, status = "failed", details = {}) {
  if (!payment) return null;
  const fresh = await Payment.findById(payment._id);
  if (!fresh || fresh.status === "paid") return fresh;

  fresh.status = status;
  fresh.rawResponse = details.rawResponse || fresh.rawResponse;
  await fresh.save();

  const appointment = await Appointment.findById(fresh.appointment);
  if (appointment && appointment.status === "pending" && appointment.paymentStatus === "unpaid") {
    appointment.status = "cancelled";
    appointment.cancelledBy = "patient";
    appointment.cancellationReason =
      status === "cancelled"
        ? "Payment cancelled by patient at checkout."
        : "Payment could not be completed at checkout.";
    appointment.cancelledAt = new Date();
    await appointment.save();
    await releaseSlot(appointment);
  }
  return fresh;
}

export async function validateSslcommerzPayment(valId) {
  if (!valId) return { valid: false, raw: null };
  const params = new URLSearchParams({
    val_id: String(valId),
    store_id: env.payment.storeId,
    store_passwd: env.payment.storePassword,
    format: "json",
  });
  const response = await fetch(`${env.payment.validateUrl}?${params.toString()}`, {
    method: "GET",
  });
  const raw = await response.json().catch(() => ({}));
  const status = String(raw.status || "").toUpperCase();
  return {
    valid: response.ok && ["VALID", "VALIDATED"].includes(status),
    raw,
  };
}
