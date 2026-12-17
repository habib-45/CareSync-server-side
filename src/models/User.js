import mongoose from "mongoose";
import { ROLES } from "../config/constants.js";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Name is required"], trim: true, maxlength: 80 },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please provide a valid email address"],
    },
    passwordHash: { type: String, select: false },
    role: { type: String, enum: ROLES, default: "patient" },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    avatar: { type: String, default: "" },
    phone: { type: String, default: "", trim: true, maxlength: 24 },
    bio: { type: String, default: "", maxlength: 600 },
    address: { type: String, default: "", maxlength: 200 },
    city: { type: String, default: "Cox's Bazar", maxlength: 80 },
    provider: { type: String, enum: ["local", "google"], default: "local" },
    googleId: { type: String, default: undefined },
    savedDoctors: [{ type: mongoose.Schema.Types.ObjectId, ref: "Doctor" }],
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ role: 1, status: 1 });

export const User = mongoose.model("User", userSchema);
