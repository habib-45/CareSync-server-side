import mongoose from "mongoose";
import { HOSPITAL, SLOT_MODES } from "../config/constants.js";

const slotSchema = new mongoose.Schema(
  {
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    doctorProfile: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
    doctorName: { type: String, required: true },
    department: { type: String, required: true },
    clinicAffiliation: { type: String, default: HOSPITAL.affiliation },
    date: { type: String, required: true }, // YYYY-MM-DD
    startTime: { type: String, required: true }, // HH:mm (24h)
    endTime: { type: String, required: true }, // HH:mm (24h)
    fee: { type: Number, required: true, min: 0 },
    mode: { type: String, enum: SLOT_MODES, default: "In-Person" },
    status: { type: String, enum: ["available", "reserved", "booked"], default: "available" },
    appointment: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment", default: null },
  },
  { timestamps: true }
);

slotSchema.index({ doctor: 1, date: 1, startTime: 1 }, { unique: true });
slotSchema.index({ doctor: 1, date: 1, status: 1 });
slotSchema.index({ date: 1, status: 1 });

export const Slot = mongoose.model("Slot", slotSchema);
