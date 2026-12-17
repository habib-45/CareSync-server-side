import { Appointment } from "../models/Appointment.js";
import { Payment } from "../models/Payment.js";
import { Slot } from "../models/Slot.js";

const HOLD_MINUTES = 30;

export const PAYMENT_HOLD_MINUTES = 30;

/** Cancels unpaid pending bookings whose payment hold elapsed and frees their slots. */
export async function releaseExpiredHolds() {
  const now = new Date();
  const expired = await Appointment.find({
    status: "pending",
    paymentStatus: "unpaid",
    $or: [
      { holdExpiresAt: { $lt: now } },
      {
        holdExpiresAt: { $exists: false },
        createdAt: { $lt: new Date(now.getTime() - HOLD_MINUTES * 60 * 1000) },
      },
    ],
  }).select("_id slot");

  if (!expired.length) return 0;

  const ids = expired.map((a) => a._id);
  const slotIds = expired.map((a) => a.slot).filter(Boolean);

  await Appointment.updateMany(
    { _id: { $in: ids }, status: "pending", paymentStatus: "unpaid" },
    {
      $set: {
        status: "cancelled",
        cancelledBy: "patient",
        cancellationReason: "Payment window expired before confirmation.",
        cancelledAt: new Date(),
      },
    }
  );
  await Slot.updateMany(
    { _id: { $in: slotIds }, status: "reserved", appointment: { $in: ids } },
    { $set: { status: "available", appointment: null } }
  );
  return expired.length;
}

/** Frees a slot linked to an appointment (only if the link still matches). */
export async function releaseSlot(appointment) {
  if (!appointment?.slot) return;
  await Slot.updateOne(
    { _id: appointment.slot, appointment: appointment._id },
    { $set: { status: "available", appointment: null } }
  );
}

/** Attach the most recent payment attempt to one or more appointment docs. */
export async function attachLatestPayments(appointments) {
  const list = Array.isArray(appointments) ? appointments : [appointments];
  const ids = list.map((a) => a._id).filter(Boolean);
  if (!ids.length) return list;
  const payments = await Payment.find({ appointment: { $in: ids } })
    .sort({ createdAt: -1 })
    .lean();
  const latest = new Map();
  for (const payment of payments) {
    const key = String(payment.appointment);
    if (!latest.has(key)) latest.set(key, payment);
  }
  return list.map((a) => ({
    ...a,
    latestPayment: latest.get(String(a._id)) || null,
  }));
}
