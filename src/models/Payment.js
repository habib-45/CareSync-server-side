import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    appointment: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment", required: true },
    bookingRef: { type: String, required: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    patientName: { type: String, required: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    doctorName: { type: String, required: true },
    department: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    gateway: { type: String, enum: ["sslcommerz", "demo"], required: true },
    transactionId: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ["pending", "paid", "failed", "cancelled", "refunded"],
      default: "pending",
    },
    valId: { type: String, default: "" },
    bankTransactionId: { type: String, default: "" },
    cardType: { type: String, default: "" },
    gatewayPageUrl: { type: String, default: "" },
    paidAt: { type: Date },
    rawResponse: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

paymentSchema.index({ appointment: 1, createdAt: -1 });
paymentSchema.index({ status: 1, paidAt: -1 });
paymentSchema.index({ patient: 1, createdAt: -1 });

export const Payment = mongoose.model("Payment", paymentSchema);
