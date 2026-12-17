import { DEPARTMENT_SLUGS, ROLES } from "../config/constants.js";
import { Appointment } from "../models/Appointment.js";
import { Doctor } from "../models/Doctor.js";
import { Payment } from "../models/Payment.js";
import { User } from "../models/User.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import { escapeRegex, paginationFromQuery } from "../utils/helpers.js";
import { isValidId } from "../utils/token.js";
import { shapeDoctor } from "./doctorController.js";
import { serializeUser } from "../utils/serialize.js";

const shape = (doc) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete plain.passwordHash;
  return { ...plain, id: String(plain._id) };
};

/* ─────────────────────────── Doctors / verification ─────────────────────── */

export const listAdminDoctors = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, 12, 48);
  const filter = {};
  const status = String(req.query.status || "all").toLowerCase();
  if (["pending", "approved", "rejected"].includes(status)) filter.verificationStatus = status;
  if (req.query.department && DEPARTMENT_SLUGS.includes(req.query.department)) {
    filter.department = req.query.department;
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ name: rx }, { registrationNumber: rx }, { designation: rx }];
  }

  const sort =
    status === "pending" || status === "all"
      ? { verificationStatus: 1, createdAt: -1 }
      : { updatedAt: -1 };

  const [docs, total, pending, approved, rejected] = await Promise.all([
    Doctor.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate("user", "name email avatar phone status createdAt")
      .lean(),
    Doctor.countDocuments(filter),
    Doctor.countDocuments({ verificationStatus: "pending" }),
    Doctor.countDocuments({ verificationStatus: "approved" }),
    Doctor.countDocuments({ verificationStatus: "rejected" }),
  ]);

  res.json({
    success: true,
    doctors: docs.map((d) => {
      const shaped = shapeDoctor(d);
      return {
        ...shaped,
        applicant: d.user && d.user._id ? serializeUser(d.user) : null,
      };
    }),
    counts: { all: pending + approved + rejected, pending, approved, rejected },
    pagination: {
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  });
});

export const verifyDoctor = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { action, reason = "", verificationBadge } = req.body || {};
  if (!isValidId(id)) throw new ApiError(404, "Specialist application not found.");
  if (!["approve", "reject"].includes(action)) {
    throw new ApiError(400, "Action must be either approve or reject.");
  }

  const doctor = await Doctor.findById(id);
  if (!doctor) throw new ApiError(404, "Specialist application not found.");

  if (action === "approve") {
    if (!doctor.registrationNumber) {
      throw new ApiError(400, "This applicant has not submitted a medical registration number yet. Request corrections before approval.");
    }
    if (typeof verificationBadge === "boolean") {
      doctor.verificationBadge = verificationBadge;
    } else {
      doctor.verificationBadge = true;
    }
    doctor.verificationStatus = "approved";
    doctor.verified = true;
    doctor.rejectionReason = "";
    doctor.isActive = true;
    await doctor.save();
    await User.updateOne({ _id: doctor.user, status: "suspended" }, { $set: { status: "active" } });
  } else {
    const cleanReason = String(reason || "").trim();
    if (cleanReason.length < 4) {
      throw new ApiError(400, "Please provide a short rejection reason for the applicant.");
    }
    doctor.verificationStatus = "rejected";
    doctor.verified = false;
    doctor.verificationBadge = false;
    doctor.rejectionReason = cleanReason.slice(0, 400);
    await doctor.save();
  }

  const updated = await Doctor.findById(doctor._id).populate("user", "name email avatar phone status createdAt").lean();
  res.json({
    success: true,
    message:
      action === "approve"
        ? `Dr. ${doctor.name} is now verified and visible in the specialist catalog.`
        : `Application for Dr. ${doctor.name} was rejected.`,
    doctor: shapeDoctor(updated),
  });
});

export const toggleDoctorBadge = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Specialist not found.");
  const doctor = await Doctor.findById(id);
  if (!doctor) throw new ApiError(404, "Specialist not found.");
  if (doctor.verificationStatus !== "approved") {
    throw new ApiError(409, "Only approved specialists can receive a verification badge.");
  }
  doctor.verificationBadge = Boolean(req.body?.verificationBadge);
  await doctor.save();

  const updated = await Doctor.findById(doctor._id).populate("user", "name email avatar phone status").lean();
  res.json({
    success: true,
    message: doctor.verificationBadge
      ? `Verification badge enabled for Dr. ${doctor.name}.`
      : `Verification badge hidden for Dr. ${doctor.name}.`,
    doctor: shapeDoctor(updated),
  });
});

export const setDoctorActive = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Specialist not found.");
  const doctor = await Doctor.findById(id);
  if (!doctor) throw new ApiError(404, "Specialist not found.");

  const isActive = Boolean(req.body?.isActive);
  if (!isActive && String(doctor.user) === String(req.user._id)) {
    throw new ApiError(400, "You cannot suspend your own account.");
  }
  doctor.isActive = isActive;
  await doctor.save();

  const user = await User.findById(doctor.user);
  if (user) {
    user.status = isActive ? "active" : "suspended";
    await user.save();
  }

  res.json({
    success: true,
    message: isActive
      ? `Dr. ${doctor.name}'s account has been reactivated.`
      : `Dr. ${doctor.name}'s account has been suspended and delisted.`,
    doctor: shapeDoctor(doctor.toObject()),
  });
});

/* ─────────────────────────────── Users ──────────────────────────────────── */

export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, 12, 50);
  const filter = {};
  if (req.query.role && ROLES.includes(req.query.role)) filter.role = req.query.role;
  if (req.query.status && ["active", "suspended"].includes(req.query.status)) {
    filter.status = req.query.status;
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  const [users, total, roleCounts] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
    User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
  ]);

  const operatorIds = users.filter((u) => u.role === "operator").map((u) => u._id);
  const doctorProfiles = await Doctor.find({ user: { $in: operatorIds } })
    .select("user department designation verificationStatus verified verificationBadge isActive registrationNumber consultationFee ratingAvg")
    .lean();
  const profileByUser = new Map(doctorProfiles.map((d) => [String(d.user), d]));

  res.json({
    success: true,
    users: users.map((u) => ({
      ...serializeUser(u),
      status: u.status,
      doctorProfile: u.role === "operator" ? profileByUser.get(String(u._id)) || null : null,
    })),
    roleCounts: Object.fromEntries(roleCounts.map((r) => [r._id, r.count])),
    pagination: {
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  });
});

export const setUserStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  if (!isValidId(id)) throw new ApiError(404, "User not found.");
  if (!["active", "suspended"].includes(status)) {
    throw new ApiError(400, "Status must be active or suspended.");
  }
  if (String(id) === String(req.user._id) && status === "suspended") {
    throw new ApiError(400, "You cannot suspend your own admin account.");
  }

  const user = await User.findById(id);
  if (!user) throw new ApiError(404, "User not found.");
  user.status = status;
  await user.save();

  if (user.role === "operator") {
    await Doctor.updateOne({ user: user._id }, { $set: { isActive: status === "active" } });
  }

  res.json({
    success: true,
    message: `${user.name} has been ${status === "active" ? "reactivated" : "suspended"}.`,
    user: { ...serializeUser(user), status: user.status },
  });
});

export const setUserRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { role } = req.body || {};
  if (!isValidId(id)) throw new ApiError(404, "User not found.");
  if (!ROLES.includes(role)) throw new ApiError(400, "Invalid role.");
  if (String(id) === String(req.user._id) && role !== "admin") {
    throw new ApiError(400, "You cannot remove your own admin role.");
  }

  const user = await User.findById(id);
  if (!user) throw new ApiError(404, "User not found.");
  const previousRole = user.role;
  if (previousRole === role) {
    return res.json({ success: true, message: "Role unchanged.", user: serializeUser(user) });
  }

  user.role = role;
  await user.save();

  if (role === "operator") {
    const existing = await Doctor.findOne({ user: user._id });
    if (!existing) {
      await Doctor.create({
        user: user._id,
        name: user.name,
        department: "general-medicine",
        designation: "Consultant Specialist",
        consultationFee: 800,
        verificationStatus: "pending",
        verified: false,
        isActive: user.status === "active",
      });
    } else {
      existing.isActive = user.status === "active";
      if (existing.verificationStatus === "rejected") existing.verificationStatus = "pending";
      await existing.save();
    }
  } else if (previousRole === "operator") {
    await Doctor.updateOne({ user: user._id }, { $set: { isActive: false, verificationBadge: false } });
  }

  res.json({
    success: true,
    message: `${user.name}'s role changed from ${previousRole} to ${role}.`,
    user: serializeUser(user),
  });
});

/* ───────────────────────── Appointments & payments ──────────────────────── */

export const listAdminAppointments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, 10, 50);
  const filter = {};
  if (
    req.query.status &&
    ["pending", "confirmed", "in-progress", "completed", "cancelled"].includes(req.query.status)
  ) {
    filter.status = req.query.status;
  }
  if (req.query.paymentStatus && ["paid", "unpaid", "refunded"].includes(req.query.paymentStatus)) {
    filter.paymentStatus = req.query.paymentStatus;
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [
      { bookingRef: rx },
      { patientName: rx },
      { doctorName: rx },
      { department: rx },
    ];
  }

  const [docs, total] = await Promise.all([
    Appointment.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("patient", "name email avatar")
      .populate("doctor", "name email avatar")
      .populate("doctorProfile", "registrationNumber department designation")
      .lean(),
    Appointment.countDocuments(filter),
  ]);

  res.json({
    success: true,
    appointments: docs.map((a) => ({
      ...a,
      id: String(a._id),
      patient: a.patient && a.patient._id ? { ...a.patient, id: String(a.patient._id) } : a.patient,
      doctor: a.doctor && a.doctor._id ? { ...a.doctor, id: String(a.doctor._id) } : a.doctor,
    })),
    pagination: {
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  });
});

export const listAdminPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, 12, 50);
  const filter = {};
  if (req.query.status && ["pending", "paid", "failed", "cancelled", "refunded"].includes(req.query.status)) {
    filter.status = req.query.status;
  }
  if (req.query.gateway && ["sslcommerz", "demo"].includes(req.query.gateway)) {
    filter.gateway = req.query.gateway;
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [
      { transactionId: rx },
      { bookingRef: rx },
      { patientName: rx },
      { doctorName: rx },
    ];
  }

  const [payments, total, summaryRows] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("appointment", "date startTime endTime mode status")
      .lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
    ]),
  ]);

  const summary = { paid: { count: 0, amount: 0 }, pending: { count: 0, amount: 0 }, failed: { count: 0, amount: 0 }, cancelled: { count: 0, amount: 0 }, refunded: { count: 0, amount: 0 } };
  for (const row of summaryRows) {
    if (row._id in summary) summary[row._id] = { count: row.count, amount: row.amount };
  }

  res.json({
    success: true,
    payments: payments.map(shape),
    summary,
    pagination: {
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  });
});
