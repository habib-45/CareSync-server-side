import { Appointment } from "../models/Appointment.js";
import { Doctor } from "../models/Doctor.js";
import { Review } from "../models/Review.js";
import { Slot } from "../models/Slot.js";
import {
  DEPARTMENTS,
  DEPARTMENT_SLUGS,
  HOSPITAL,
  PARTNER_CENTERS,
} from "../config/constants.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import { escapeRegex, paginationFromQuery, todayISO } from "../utils/helpers.js";
import { isValidId } from "../utils/token.js";

export function shapeDoctor(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  const user = plain.user && plain.user._id ? plain.user : null;
  return {
    ...plain,
    id: String(plain._id),
    user: user
      ? {
          id: String(user._id),
          _id: String(user._id),
          name: user.name,
          email: user.email,
          avatar: user.avatar || "",
          status: user.status,
        }
      : plain.user,
    avatar: user?.avatar || "",
    email: user?.email || "",
  };
}

function buildDoctorFilter(query = {}) {
  const filter = { verificationStatus: "approved", isActive: true };

  if (query.department) {
    const dept = String(query.department).toLowerCase().trim();
    if (DEPARTMENT_SLUGS.includes(dept)) filter.department = dept;
  }

  if (query.location) {
    const rx = new RegExp(escapeRegex(String(query.location).trim()), "i");
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ location: rx }, { clinicAffiliation: rx }, { address: rx }] },
    ];
  }

  if (query.clinic) {
    filter.clinicAffiliation = new RegExp(escapeRegex(String(query.clinic).trim()), "i");
  }

  if (query.mode) {
    const mode = String(query.mode).toLowerCase();
    if (mode === "online") filter.onlineAvailable = true;
    if (mode === "in-person") filter.inPersonAvailable = true;
  }

  const minFee = Number(query.minFee);
  const maxFee = Number(query.maxFee);
  if (query.minFee !== undefined && query.minFee !== "" && Number.isFinite(minFee)) {
    filter.consultationFee = { ...(filter.consultationFee || {}), $gte: minFee };
  }
  if (query.maxFee !== undefined && query.maxFee !== "" && Number.isFinite(maxFee)) {
    filter.consultationFee = { ...(filter.consultationFee || {}), $lte: maxFee };
  }

  const minRating = Number(query.minRating);
  if (query.minRating !== undefined && query.minRating !== "" && Number.isFinite(minRating)) {
    filter.ratingAvg = { $gte: minRating };
  }

  if (query.verified === "true") {
    filter.verificationBadge = true;
  }

  const rawSearch = (query.search || query.q || "").trim();
  if (rawSearch) {
    const rx = new RegExp(escapeRegex(rawSearch), "i");
    const matchedDept = DEPARTMENTS.find(
      (d) => d.slug === rawSearch.toLowerCase() || d.name.toLowerCase() === rawSearch.toLowerCase()
    );
    const or = [
      { name: rx },
      { designation: rx },
      { bio: rx },
      { conditionsTreated: rx },
      { clinicAffiliation: rx },
      { location: rx },
      { address: rx },
    ];
    if (matchedDept) or.push({ department: matchedDept.slug });
    filter.$and = [...(filter.$and || []), { $or: or }];
  }

  return filter;
}

function buildSort(sort) {
  switch (String(sort || "").toLowerCase()) {
    case "fee_asc":
    case "fee-low":
      return { consultationFee: 1, ratingAvg: -1 };
    case "fee_desc":
    case "fee-high":
      return { consultationFee: -1, ratingAvg: -1 };
    case "experience":
      return { experienceYears: -1, ratingAvg: -1 };
    case "name":
    case "name_asc":
      return { name: 1 };
    case "rating":
      return { ratingAvg: -1, ratingCount: -1 };
    default:
      return { featured: -1, ratingAvg: -1, ratingCount: -1 };
  }
}

export const listDoctors = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, 9, 36);
  const filter = buildDoctorFilter(req.query);
  const sort = buildSort(req.query.sort);

  const [docs, total, feeStats] = await Promise.all([
    Doctor.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate("user", "name email avatar status")
      .lean(),
    Doctor.countDocuments(filter),
    Doctor.aggregate([
      { $match: { verificationStatus: "approved", isActive: true } },
      {
        $group: {
          _id: null,
          minFee: { $min: "$consultationFee" },
          maxFee: { $max: "$consultationFee" },
        },
      },
    ]),
  ]);

  res.json({
    success: true,
    doctors: docs.map(shapeDoctor),
    pagination: {
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
    feeRange: feeStats[0]
      ? { min: feeStats[0].minFee, max: feeStats[0].maxFee }
      : { min: 0, max: 0 },
  });
});

export const featuredDoctors = asyncHandler(async (req, res) => {
  const limit = Math.min(12, Math.max(1, Number(req.query.limit) || 6));
  const docs = await Doctor.find({
    verificationStatus: "approved",
    isActive: true,
    ...(req.query.department ? { department: String(req.query.department).toLowerCase() } : {}),
  })
    .sort({ featured: -1, ratingAvg: -1, ratingCount: -1 })
    .limit(limit)
    .populate("user", "name email avatar status")
    .lean();

  res.json({ success: true, count: docs.length, doctors: docs.map(shapeDoctor) });
});

export const getDepartments = asyncHandler(async (req, res) => {
  const stats = await Doctor.aggregate([
    { $match: { verificationStatus: "approved", isActive: true } },
    {
      $group: {
        _id: "$department",
        doctors: { $sum: 1 },
        avgFee: { $avg: "$consultationFee" },
        avgRating: { $avg: "$ratingAvg" },
        totalReviews: { $sum: "$ratingCount" },
      },
    },
    {
      $project: {
        _id: 0,
        department: "$_id",
        doctors: 1,
        avgFee: { $round: ["$avgFee", 0] },
        avgRating: { $round: ["$avgRating", 1] },
        totalReviews: 1,
      },
    },
  ]);
  const bySlug = Object.fromEntries(stats.map((s) => [s.department, s]));
  const departments = DEPARTMENTS.map((dept) => ({
    ...dept,
    doctors: bySlug[dept.slug]?.doctors || 0,
    avgFee: bySlug[dept.slug]?.avgFee || 0,
    avgRating: bySlug[dept.slug]?.avgRating || 0,
    totalReviews: bySlug[dept.slug]?.totalReviews || 0,
  }));
  res.json({ success: true, departments });
});

export const getClinics = asyncHandler(async (req, res) => {
  const stats = await Doctor.aggregate([
    { $match: { verificationStatus: "approved", isActive: true } },
    { $group: { _id: "$department", count: { $sum: 1 }, avgFee: { $avg: "$consultationFee" } } },
  ]);
  res.json({
    success: true,
    hospital: HOSPITAL,
    departments: DEPARTMENTS.map((d) => ({
      slug: d.slug,
      name: d.name,
      doctors: stats.find((s) => s._id === d.slug)?.count || 0,
      avgFee: Math.round(stats.find((s) => s._id === d.slug)?.avgFee || 0),
    })),
    centers: PARTNER_CENTERS,
  });
});

export const getDoctorById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Specialist not found.");

  const doctor = await Doctor.findOne({
    _id: id,
    verificationStatus: "approved",
    isActive: true,
  })
    .populate("user", "name email avatar status")
    .lean();
  if (!doctor) throw new ApiError(404, "Specialist not found or is not yet verified.");

  const [slots, reviews, completedCount] = await Promise.all([
    Slot.find({
      doctor: doctor.user?._id || doctor.user,
      status: "available",
      date: { $gte: todayISO() },
    })
      .sort({ date: 1, startTime: 1 })
      .limit(40)
      .lean(),
    Review.find({ doctorProfile: doctor._id })
      .sort({ createdAt: -1 })
      .limit(12)
      .populate("patient", "name avatar")
      .lean(),
    Appointment.countDocuments({
      doctorProfile: doctor._id,
      status: "completed",
    }),
  ]);

  res.json({
    success: true,
    doctor: {
      ...shapeDoctor(doctor),
      completedConsultations: completedCount,
    },
    slots: slots.map((s) => ({ ...s, id: String(s._id) })),
    reviews: reviews.map((r) => ({
      ...r,
      id: String(r._id),
      patientName: r.patient?.name || r.patientName,
      patientAvatar: r.patient?.avatar || "",
    })),
  });
});

export const listDoctorReviews = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Specialist not found.");
  const reviews = await Review.find({ doctorProfile: id })
    .sort({ createdAt: -1 })
    .limit(30)
    .populate("patient", "name avatar")
    .lean();
  res.json({
    success: true,
    reviews: reviews.map((r) => ({
      ...r,
      id: String(r._id),
      patientName: r.patient?.name || r.patientName,
      patientAvatar: r.patient?.avatar || "",
    })),
  });
});
