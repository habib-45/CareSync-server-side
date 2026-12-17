import { env } from "../config/env.js";
import { DEPARTMENT_SLUGS, HOSPITAL } from "../config/constants.js";
import { Doctor } from "../models/Doctor.js";
import { User } from "../models/User.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import { authPayload, serializeUser } from "../utils/serialize.js";
import { isValidId } from "../utils/token.js";

function parseList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean).slice(0, 20);
  if (typeof value === "string") {
    return value
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean)
      .slice(0, 20);
  }
  return [];
}

export const updateMe = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const user = req.user;

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2) throw new ApiError(400, "Name must be at least 2 characters long.");
    user.name = name;
  }
  if (body.phone !== undefined) user.phone = String(body.phone).trim().slice(0, 24);
  if (body.address !== undefined) user.address = String(body.address).trim().slice(0, 200);
  if (body.city !== undefined) user.city = String(body.city).trim().slice(0, 80) || HOSPITAL.city;
  if (body.avatar !== undefined) user.avatar = String(body.avatar).trim().slice(0, 2000);
  if (body.bio !== undefined) user.bio = String(body.bio).trim().slice(0, 600);

  await user.save();

  let doctorProfile = null;
  if (user.role === "operator") {
    const doctor = await Doctor.findOne({ user: user._id });
    if (!doctor) throw new ApiError(404, "Specialist profile not found for this account.");

    const previousLicense = `${doctor.registrationNumber}|${doctor.licenseDocument}`;
    if (body.name !== undefined) doctor.name = user.name;
    if (body.bio !== undefined) doctor.bio = String(body.bio).trim().slice(0, 1500);
    if (body.designation !== undefined) doctor.designation = String(body.designation).trim().slice(0, 120);
    if (body.department !== undefined && DEPARTMENT_SLUGS.includes(body.department)) {
      doctor.department = body.department;
    }
    if (body.room !== undefined) doctor.room = String(body.room).trim().slice(0, 80);
    if (body.registrationNumber !== undefined) {
      doctor.registrationNumber = String(body.registrationNumber).trim().slice(0, 60);
    }
    if (body.licenseDocument !== undefined) {
      doctor.licenseDocument = String(body.licenseDocument).trim().slice(0, 600);
    }
    if (body.licenseIssuedBy !== undefined) {
      doctor.licenseIssuedBy = String(body.licenseIssuedBy).trim().slice(0, 160);
    }
    if (body.qualifications !== undefined) doctor.qualifications = parseList(body.qualifications);
    if (body.languages !== undefined) doctor.languages = parseList(body.languages);
    if (body.conditionsTreated !== undefined) {
      doctor.conditionsTreated = parseList(body.conditionsTreated);
    }
    if (body.experienceYears !== undefined) {
      doctor.experienceYears = Math.min(70, Math.max(0, Number(body.experienceYears) || 0));
    }
    if (body.consultationFee !== undefined) {
      doctor.consultationFee = Math.min(100000, Math.max(0, Number(body.consultationFee) || 0));
    }
    if (body.followUpFee !== undefined) {
      doctor.followUpFee = Math.min(100000, Math.max(0, Number(body.followUpFee) || 0));
    }
    if (body.onlineAvailable !== undefined) doctor.onlineAvailable = Boolean(body.onlineAvailable);
    if (body.inPersonAvailable !== undefined) doctor.inPersonAvailable = Boolean(body.inPersonAvailable);
    if (body.availabilityNote !== undefined) {
      doctor.availabilityNote = String(body.availabilityNote).trim().slice(0, 300);
    }
    if (body.registrationNumber !== undefined || body.licenseDocument !== undefined) {
      const nextLicense = `${doctor.registrationNumber}|${doctor.licenseDocument}`;
      if (nextLicense !== previousLicense && doctor.verificationStatus === "approved") {
        doctor.verificationStatus = "pending";
        doctor.verified = false;
        doctor.verificationBadge = false;
        doctor.rejectionReason = "";
      }
    }

    await doctor.save();
    doctorProfile = doctor.toObject();
  }

  const payload = await authPayload(user);
  res.json({
    success: true,
    message: "Profile updated successfully.",
    ...payload,
    doctorProfile: doctorProfile || payload.doctorProfile,
  });
});

export const uploadAvatar = asyncHandler(async (req, res) => {
  const { image } = req.body || {};
  if (!image || typeof image !== "string" || !image.startsWith("data:image/")) {
    throw new ApiError(400, "Please choose a valid image file (JPG, PNG or WebP).");
  }
  const match = image.match(/^data:(image\/(?:png|jpe?g|webp));base64,(.+)$/);
  if (!match) {
    throw new ApiError(400, "Unsupported image format. Use JPG, PNG or WebP.");
  }
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length > 4 * 1024 * 1024) {
    throw new ApiError(413, "Image is too large. Please use an image under 4 MB.");
  }

  let avatarUrl = image;

  if (env.imgbbApiKey) {
    try {
      const form = new FormData();
      form.append("key", env.imgbbApiKey);
      form.append("image", match[2]);
      form.append("name", `caresync-avatar-${req.user._id}`);
      const response = await fetch("https://api.imgbb.com/1/upload", {
        method: "POST",
        body: form,
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data?.error?.message || "ImgBB upload failed");
      }
      avatarUrl = data.data.display_url || data.data.url;
    } catch (error) {
      console.error("[imgbb] upload error:", error.message);
      throw new ApiError(502, "Avatar hosting is temporarily unavailable. Please try again or paste an image URL.");
    }
  }

  req.user.avatar = avatarUrl;
  await req.user.save();

  res.json({
    success: true,
    message: env.imgbbApiKey
      ? "Avatar uploaded to ImgBB and saved to your profile."
      : "Avatar saved to your profile (local storage mode — configure IMGBB_API_KEY for CDN uploads).",
    avatar: avatarUrl,
    user: serializeUser(req.user),
  });
});

export const getWishlist = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate({
    path: "savedDoctors",
    match: { verificationStatus: "approved", isActive: true },
  });
  const doctors = (user.savedDoctors || []).filter(Boolean).map((d) => d.toObject());
  res.json({ success: true, count: doctors.length, doctors });
});

export const addToWishlist = asyncHandler(async (req, res) => {
  const { doctorId } = req.params;
  if (!isValidId(doctorId)) throw new ApiError(400, "Invalid specialist id.");
  const doctor = await Doctor.findOne({ _id: doctorId, verificationStatus: "approved", isActive: true });
  if (!doctor) throw new ApiError(404, "Specialist not found.");

  const user = await User.findById(req.user._id);
  const exists = user.savedDoctors.some((id) => String(id) === String(doctor._id));
  if (!exists) {
    user.savedDoctors.push(doctor._id);
    await user.save();
  }
  res.status(201).json({
    success: true,
    message: exists ? "Specialist is already in your saved list." : "Specialist saved to your list.",
    savedDoctors: user.savedDoctors.map(String),
  });
});

export const removeFromWishlist = asyncHandler(async (req, res) => {
  const { doctorId } = req.params;
  if (!isValidId(doctorId)) throw new ApiError(400, "Invalid specialist id.");
  const user = await User.findById(req.user._id);
  user.savedDoctors = user.savedDoctors.filter((id) => String(id) !== String(doctorId));
  await user.save();
  res.json({
    success: true,
    message: "Specialist removed from your saved list.",
    savedDoctors: user.savedDoctors.map(String),
  });
});
