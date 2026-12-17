import mongoose from "mongoose";
import { Appointment } from "../models/Appointment.js";
import { Doctor } from "../models/Doctor.js";
import { Payment } from "../models/Payment.js";
import { Review } from "../models/Review.js";
import { User } from "../models/User.js";
import { asyncHandler } from "../utils/ApiError.js";

function lastMonths(count = 6) {
  const months = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return months;
}

/**
 * Challenge 1 — Operator analytics built on MongoDB aggregation:
 * $match (only this doctor) → $lookup (review feedback) → $group (monthly volume,
 * revenue, rating) → $group (doctor totals) → $project (final shape).
 */
export const operatorAnalytics = asyncHandler(async (req, res) => {
  const doctorId = new mongoose.Types.ObjectId(req.user._id);

  const pipeline = [
    { $match: { doctor: doctorId } },
    {
      $lookup: {
        from: "reviews",
        let: { profileId: "$doctorProfile" },
        pipeline: [
          { $match: { $expr: { $eq: ["$doctorProfile", "$$profileId"] } } },
          { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
        ],
        as: "reviewStats",
      },
    },
    {
      $addFields: {
        month: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
        revenue: {
          $cond: [
            {
              $and: [
                { $eq: ["$paymentStatus", "paid"] },
                { $ne: ["$status", "cancelled"] },
                { $ne: ["$status", "pending"] },
              ],
            },
            "$fee",
            0,
          ],
        },
      },
    },
    {
      $group: {
        _id: { doctor: "$doctor", month: "$month" },
        monthlyAppointments: { $sum: 1 },
        monthlyCompleted: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
        monthlyCancelled: { $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] } },
        monthlyRevenue: { $sum: "$revenue" },
        avgRating: { $first: { $ifNull: [{ $arrayElemAt: ["$reviewStats.avg", 0] }, 0] } },
        reviewCount: { $first: { $ifNull: [{ $arrayElemAt: ["$reviewStats.count", 0] }, 0] } },
      },
    },
    {
      $group: {
        _id: "$_id.doctor",
        totalAppointments: { $sum: "$monthlyAppointments" },
        totalCompleted: { $sum: "$monthlyCompleted" },
        totalCancelled: { $sum: "$monthlyCancelled" },
        totalRevenue: { $sum: "$monthlyRevenue" },
        averageRating: { $first: "$avgRating" },
        totalReviews: { $first: "$reviewCount" },
        monthlyVolume: {
          $push: {
            month: "$_id.month",
            appointments: "$monthlyAppointments",
            completed: "$monthlyCompleted",
            cancelled: "$monthlyCancelled",
            revenue: "$monthlyRevenue",
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        doctorId: { $toString: "$_id" },
        totalAppointments: 1,
        totalCompleted: 1,
        totalCancelled: 1,
        totalRevenue: 1,
        averageRating: { $round: ["$averageRating", 1] },
        totalReviews: 1,
        monthlyVolume: { $sortArray: { input: "$monthlyVolume", sortBy: { month: 1 } } },
      },
    },
  ];

  const [rows, uniquePatientRows, upcomingCount, pendingPaymentCount, recent] = await Promise.all([
    Appointment.aggregate(pipeline),
    Appointment.aggregate([
      { $match: { doctor: doctorId, status: { $ne: "cancelled" } } },
      { $group: { _id: "$patient" } },
      { $count: "patients" },
    ]),
    Appointment.countDocuments({
      doctor: doctorId,
      status: { $in: ["confirmed", "in-progress"] },
    }),
    Appointment.countDocuments({ doctor: doctorId, status: "pending", paymentStatus: "unpaid" }),
    Appointment.find({ doctor: doctorId })
      .sort({ createdAt: -1 })
      .limit(6)
      .select("bookingRef patientName date startTime endTime mode status paymentStatus fee department")
      .lean(),
  ]);

  const base = rows[0] || {
    doctorId: String(doctorId),
    totalAppointments: 0,
    totalCompleted: 0,
    totalCancelled: 0,
    totalRevenue: 0,
    averageRating: 0,
    totalReviews: 0,
    monthlyVolume: [],
  };

  const byMonth = Object.fromEntries((base.monthlyVolume || []).map((m) => [m.month, m]));
  const trend = lastMonths(6).map((month) => ({
    month,
    appointments: byMonth[month]?.appointments || 0,
    completed: byMonth[month]?.completed || 0,
    cancelled: byMonth[month]?.cancelled || 0,
    revenue: byMonth[month]?.revenue || 0,
  }));

  const completionRate =
    base.totalAppointments > 0
      ? Math.round((base.totalCompleted / base.totalAppointments) * 100)
      : 0;

  res.json({
    success: true,
    analytics: {
      ...base,
      uniquePatients: uniquePatientRows[0]?.patients || 0,
      upcomingCount,
      pendingPaymentCount,
      completionRate,
      trend,
      recentAppointments: recent.map((a) => ({ ...a, id: String(a._id) })),
    },
  });
});

/** Admin platform-wide analytics using faceted aggregation pipelines. */
export const adminAnalytics = asyncHandler(async (req, res) => {
  const paidExpr = {
    $and: [
      { $eq: ["$paymentStatus", "paid"] },
      { $ne: ["$status", "cancelled"] },
      { $ne: ["$status", "pending"] },
    ],
  };

  const [appointmentFacets, userFacets, paymentFacets, doctorFacets, statusRows, reviewStats] =
    await Promise.all([
      Appointment.aggregate([
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  totalAppointments: { $sum: 1 },
                  completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
                  cancelled: { $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] } },
                  pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                  confirmed: { $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, 1, 0] } },
                  inProgress: { $sum: { $cond: [{ $eq: ["$status", "in-progress"] }, 1, 0] } },
                  paidBookings: { $sum: { $cond: [paidExpr, 1, 0] } },
                  totalRevenue: { $sum: { $cond: [paidExpr, "$fee", 0] } },
                },
              },
              {
                $project: {
                  _id: 0,
                  totalAppointments: 1,
                  completed: 1,
                  cancelled: 1,
                  pending: 1,
                  confirmed: 1,
                  inProgress: 1,
                  paidBookings: 1,
                  totalRevenue: 1,
                  completionRate: {
                    $cond: [
                      { $gt: ["$totalAppointments", 0] },
                      { $round: [{ $multiply: [{ $divide: ["$completed", "$totalAppointments"] }, 100] }, 1] },
                      0,
                    ],
                  },
                  cancellationRate: {
                    $cond: [
                      { $gt: ["$totalAppointments", 0] },
                      { $round: [{ $multiply: [{ $divide: ["$cancelled", "$totalAppointments"] }, 100] }, 1] },
                      0,
                    ],
                  },
                },
              },
            ],
            monthly: [
              {
                $group: {
                  _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
                  appointments: { $sum: 1 },
                  completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
                  revenue: { $sum: { $cond: [paidExpr, "$fee", 0] } },
                },
              },
              { $sort: { _id: 1 } },
              {
                $project: {
                  _id: 0,
                  month: "$_id",
                  appointments: 1,
                  completed: 1,
                  revenue: 1,
                },
              },
            ],
            byDepartment: [
              {
                $group: {
                  _id: "$department",
                  appointments: { $sum: 1 },
                  completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
                  revenue: { $sum: { $cond: [paidExpr, "$fee", 0] } },
                },
              },
              { $sort: { appointments: -1, revenue: -1 } },
              {
                $project: {
                  _id: 0,
                  department: "$_id",
                  appointments: 1,
                  completed: 1,
                  revenue: 1,
                },
              },
            ],
            recent: [
              { $sort: { createdAt: -1 } },
              { $limit: 7 },
              {
                $project: {
                  bookingRef: 1,
                  patientName: 1,
                  doctorName: 1,
                  department: 1,
                  date: 1,
                  startTime: 1,
                  mode: 1,
                  status: 1,
                  paymentStatus: 1,
                  fee: 1,
                  createdAt: 1,
                },
              },
            ],
            topDoctorsByRevenue: [
              { $match: { paymentStatus: "paid", status: { $ne: "cancelled" } } },
              {
                $group: {
                  _id: "$doctor",
                  doctorName: { $first: "$doctorName" },
                  department: { $first: "$department" },
                  revenue: { $sum: "$fee" },
                  paidAppointments: { $sum: 1 },
                },
              },
              { $sort: { revenue: -1 } },
              { $limit: 5 },
              {
                $lookup: {
                  from: "doctors",
                  localField: "_id",
                  foreignField: "user",
                  as: "profile",
                },
              },
              {
                $project: {
                  _id: 0,
                  doctorId: { $toString: "$_id" },
                  doctorName: 1,
                  department: 1,
                  revenue: 1,
                  paidAppointments: 1,
                  ratingAvg: { $ifNull: [{ $arrayElemAt: ["$profile.ratingAvg", 0] }, 0] },
                  avatar: { $ifNull: [{ $arrayElemAt: ["$profile.user.avatar", 0] }, ""] },
                },
              },
            ],
          },
        },
      ]),
      User.aggregate([
        {
          $facet: {
            byRole: [
              {
                $group: {
                  _id: { role: "$role", status: "$status" },
                  count: { $sum: 1 },
                },
              },
              { $group: { _id: "$_id.role", count: { $sum: "$count" }, suspended: { $sum: { $cond: [{ $eq: ["$_id.status", "suspended"] }, "$count", 0] } } } },
              { $project: { _id: 0, role: "$_id", count: 1, suspended: 1 } },
            ],
            total: [{ $count: "count" }],
          },
        },
      ]),
      Payment.aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            amount: { $sum: "$amount" },
          },
        },
        { $project: { _id: 0, status: "$_id", count: 1, amount: 1 } },
      ]),
      Doctor.aggregate([
        {
          $facet: {
            counts: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  approved: { $sum: { $cond: [{ $eq: ["$verificationStatus", "approved"] }, 1, 0] } },
                  pending: { $sum: { $cond: [{ $eq: ["$verificationStatus", "pending"] }, 1, 0] } },
                  rejected: { $sum: { $cond: [{ $eq: ["$verificationStatus", "rejected"] }, 1, 0] } },
                  suspended: { $sum: { $cond: [{ $eq: ["$isActive", false] }, 1, 0] } },
                },
              },
              { $project: { _id: 0 } },
            ],
            topSpecialties: [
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
              { $sort: { doctors: -1, avgRating: -1 } },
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
            ],
          },
        },
      ]),
      Appointment.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $project: { _id: 0, status: "$_id", count: 1 } },
      ]),
      Review.aggregate([
        {
          $group: {
            _id: null,
            totalReviews: { $sum: 1 },
            avgRating: { $avg: "$rating" },
            positive: { $sum: { $cond: [{ $gte: ["$rating", 4] }, 1, 0] } },
          },
        },
        {
          $project: {
            _id: 0,
            totalReviews: 1,
            avgRating: { $round: ["$avgRating", 2] },
            satisfactionRate: {
              $cond: [
                { $gt: ["$totalReviews", 0] },
                { $round: [{ $multiply: [{ $divide: ["$positive", "$totalReviews"] }, 100] }, 1] },
                0,
              ],
            },
          },
        },
      ]),
    ]);

  const a = appointmentFacets[0];
  const totals = a.totals[0] || {
    totalAppointments: 0,
    completed: 0,
    cancelled: 0,
    pending: 0,
    confirmed: 0,
    inProgress: 0,
    paidBookings: 0,
    totalRevenue: 0,
    completionRate: 0,
    cancellationRate: 0,
  };
  const u = userFacets[0];
  const d = doctorFacets[0];
  const monthMap = Object.fromEntries((a.monthly || []).map((m) => [m.month, m]));
  const monthly = lastMonths(6).map((month) => ({
    month,
    appointments: monthMap[month]?.appointments || 0,
    completed: monthMap[month]?.completed || 0,
    revenue: monthMap[month]?.revenue || 0,
  }));

  const paymentSummary = { paid: 0, pending: 0, failed: 0, cancelled: 0, refunded: 0 };
  for (const row of paymentFacets) {
    if (row.status in paymentSummary) paymentSummary[row.status] = row.count;
  }

  const usersByRole = { patient: 0, operator: 0, admin: 0 };
  let suspendedUsers = 0;
  for (const row of u.byRole || []) {
    usersByRole[row.role] = row.count;
    suspendedUsers += row.suspended || 0;
  }

  res.json({
    success: true,
    analytics: {
      totals,
      users: {
        total: u.total[0]?.count || 0,
        byRole: usersByRole,
        suspended: suspendedUsers,
      },
      doctors: {
        ...(d.counts[0] || { total: 0, approved: 0, pending: 0, rejected: 0, suspended: 0 }),
        topSpecialties: d.topSpecialties || [],
      },
      payments: paymentSummary,
      statusBreakdown: statusRows.map((s) => ({ status: s.status, count: s.count })),
      reviews: reviewStats[0] || { totalReviews: 0, avgRating: 0, satisfactionRate: 0 },
      monthly,
      byDepartment: a.byDepartment || [],
      recentAppointments: (a.recent || []).map((r) => ({ ...r, id: String(r._id), _id: undefined })),
      topDoctorsByRevenue: a.topDoctorsByRevenue || [],
    },
  });
});

/** Public, privacy-safe counters for the landing page. */
export const publicStats = asyncHandler(async (req, res) => {
  const [verifiedSpecialists, completedConsultations, departments, ratingRow] = await Promise.all([
    Doctor.countDocuments({ verificationStatus: "approved", isActive: true }),
    Appointment.countDocuments({ status: "completed" }),
    Doctor.distinct("department", { verificationStatus: "approved", isActive: true }),
    Review.aggregate([
      { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]),
  ]);

  const avgRating = ratingRow[0]?.avg || 0;
  const ratingCount = ratingRow[0]?.count || 0;
  const satisfactionRate = avgRating ? Math.round((avgRating / 5) * 1000) / 10 : 0;

  res.json({
    success: true,
    stats: {
      verifiedSpecialists,
      completedConsultations,
      departments: departments.length,
      averageRating: Math.round(avgRating * 10) / 10,
      ratingCount,
      satisfactionRate,
    },
  });
});
