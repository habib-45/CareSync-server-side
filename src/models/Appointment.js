import mongoose from "mongoose";
import { APPOINTMENT_STATUSES, HOSPITAL, SLOT_MODES } from "../config/constants.js";

const medicationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    dosage: { type: String, default: "", trim: true },
    frequency: { type: String, default: "", trim: true },
    duration: { type: String, default: "", trim: true },
    instructions: { type: String, default: "", trim: true },
  },
  { _id: false }
);

const prescriptionSchema = new mongoose.Schema(
  {
    diagnosis: { type: String, default: "" },
    medications: { type: [medicationSchema], default: [] },
    advice: { type: String, default: "" },
    followUpDate: { type: String, default: "" },
    issuedAt: { type: Date },
  },
  { _id: false }
);

const appointmentSchema = new mongoose.Schema(
  {
    bookingRef: { type: String, required: true, unique: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    patientName: { type: String, required: true },
    patientEmail: { type: String, required: true },
    patientPhone: { type: String, required: true },
    patientAge: { type: Number, min: 0, max: 120 },
    patientGender: { type: String, enum: ["male", "female", "other", ""], default: "" },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    doctorName: { type: String, required: true },
    doctorProfile: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
    department: { type: String, required: true },
    clinicAffiliation: { type: String, default: HOSPITAL.affiliation },
    slot: { type: mongoose.Schema.Types.ObjectId, ref: "Slot", required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    mode: { type: String, enum: SLOT_MODES, required: true },
    fee: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: APPOINTMENT_STATUSES,
      default: "pending",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refunded"],
      default: "unpaid",
    },
    holdExpiresAt: { type: Date },
    checkedIn: { type: Boolean, default: false },
    checkedInAt: { type: Date },
    prescription: { type: prescriptionSchema, default: () => ({}) },
    consultationNotes: { type: String, default: "", maxlength: 6000 },
    notesAttachment: {
      name: { type: String, default: "" },
      url: { type: String, default: "" },
    },
    completedAt: { type: Date },
    cancelledBy: { type: String, enum: ["patient", "operator", "admin", ""], default: "" },
    cancellationReason: { type: String, default: "" },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

appointmentSchema.index({ doctor: 1, date: 1, startTime: 1 });
appointmentSchema.index({ patient: 1, createdAt: -1 });
appointmentSchema.index({ status: 1, date: 1 });

export const Appointment = mongoose.model("Appointment", appointmentSchema);
