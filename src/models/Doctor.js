import mongoose from "mongoose";
import { DEPARTMENT_SLUGS, HOSPITAL } from "../config/constants.js";

const doctorSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    name: { type: String, required: true, trim: true },
    department: { type: String, required: true, enum: DEPARTMENT_SLUGS },
    designation: { type: String, default: "Consultant Specialist", trim: true },
    qualifications: { type: [String], default: [] },
    experienceYears: { type: Number, default: 1, min: 0, max: 70 },
    consultationFee: { type: Number, required: true, min: 0, max: 100000 },
    followUpFee: { type: Number, default: 0, min: 0, max: 100000 },
    bio: { type: String, default: "", maxlength: 1500 },
    languages: { type: [String], default: ["Bangla", "English"] },
    conditionsTreated: { type: [String], default: [] },
    registrationNumber: { type: String, default: "", trim: true, maxlength: 60 },
    licenseDocument: { type: String, default: "" },
    licenseIssuedBy: { type: String, default: "Bangladesh Medical & Dental Council" },
    clinicAffiliation: { type: String, default: HOSPITAL.affiliation },
    location: { type: String, default: HOSPITAL.city },
    address: { type: String, default: HOSPITAL.address },
    room: { type: String, default: "Outpatient Block" },
    onlineAvailable: { type: Boolean, default: true },
    inPersonAvailable: { type: Boolean, default: true },
    verificationStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    verified: { type: Boolean, default: false },
    verificationBadge: { type: Boolean, default: false },
    rejectionReason: { type: String, default: "" },
    featured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    ratingAvg: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    responseTime: { type: String, default: "Within 2 hours" },
    availabilityNote: {
      type: String,
      default: "Consultations at Fouad Al-Khateeb Hospital, Cox's Bazar — in-person and secure video.",
    },
  },
  { timestamps: true }
);

doctorSchema.index({ department: 1, consultationFee: 1, ratingAvg: -1 });
doctorSchema.index({ location: 1, department: 1 });
doctorSchema.index({ verificationStatus: 1, isActive: 1 });
doctorSchema.index({ name: "text", bio: "text", conditionsTreated: "text" });

export const Doctor = mongoose.model("Doctor", doctorSchema);
