import { Doctor } from "../models/Doctor.js";
import { Appointment } from "../models/Appointment.js";
import { Payment } from "../models/Payment.js";
import { Review } from "../models/Review.js";
import { Slot } from "../models/Slot.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import {
  formatDatePretty,
  formatTime12,
  isValidDate,
  paginationFromQuery,
  randomCode,
  todayISO,
  toMinutes,
} from "../utils/helpers.js";
import { isValidId } from "../utils/token.js";
import {
  PAYMENT_HOLD_MINUTES,
  attachLatestPayments,
  releaseExpiredHolds,
  releaseSlot,
} from "../services/appointmentService.js";

const shape = (doc) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return { ...plain, id: String(plain._id) };
};

function appointmentIsUpcoming(appointment) {
  const now = new Date();
  const today = todayISO();
  if (appointment.date > today) return true;
  if (appointment.date < today) return false;
  const [h, m] = [now.getHours(), now.getMinutes()];
  return toMinutes(appointment.startTime) > h * 60 + m;
}

export const createAppointment = asyncHandler(async (req, res) => {
  await releaseExpiredHolds();

  const { slotId, patientPhone, patientAge, patientGender = "", reason } = req.body || {};
  if (!isValidId(slotId)) throw new ApiError(400, "Please choose a valid consultation slot.");
  const cleanPhone = String(patientPhone || "").trim();
  if (!/^[+\d][\d\s-]{7,18}$/.test(cleanPhone)) {
    throw new ApiError(400, "Please enter a valid contact phone number.");
  }
  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 5) {
    throw new ApiError(400, "Please briefly describe your symptoms or reason for consultation (at least 5 characters).");
  }
  if (cleanReason.length > 1000) throw new ApiError(400, "Reason must be under 1000 characters.");

  const slot = await Slot.findById(slotId);
  if (!slot) throw new ApiError(404, "The selected consultation slot no longer exists.");
  if (slot.date < todayISO()) throw new ApiError(400, "This slot is in the past. Please choose an upcoming slot.");

  const doctor = await Doctor.findOne({
    _id: slot.doctorProfile,
    verificationStatus: "approved",
    isActive: true,
  });
  if (!doctor) throw new ApiError(409, "This specialist is not currently accepting appointments.");

  // Challenge 2 — explicit double-booking check against confirmed/active bookings for this doctor, date & time.
  const collision = await Appointment.findOne({
    doctor: slot.doctor,
    date: slot.date,
    startTime: slot.startTime,
    status: { $in: ["pending", "confirmed", "in-progress", "completed"] },
  }).lean();
  if (collision) {
    throw new ApiError(
      409,
      `This time slot is already booked for Dr. ${slot.doctorName} on ${formatDatePretty(slot.date)} at ${formatTime12(slot.startTime)}. Please choose another slot.`
    );
  }

  // Atomic reservation prevents two concurrent patients from locking the same slot.
  const locked = await Slot.findOneAndUpdate(
    { _id: slot._id, status: "available" },
    { $set: { status: "reserved" } },
    { new: true }
  );
  if (!locked) {
    throw new ApiError(
      409,
      "Sorry, this slot was just reserved by another patient. Please pick a different available time."
    );
  }

  let appointment;
  try {
    let bookingRef = randomCode("CS", 6);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const exists = await Appointment.exists({ bookingRef });
      if (!exists) break;
      bookingRef = randomCode("CS", 6);
    }

    const age = patientAge === "" || patientAge === undefined || patientAge === null ? undefined : Number(patientAge);
    if (age !== undefined && (!Number.isFinite(age) || age < 0 || age > 120)) {
      throw new ApiError(400, "Please enter a valid age between 0 and 120.");
    }

    appointment = await Appointment.create({
      bookingRef,
      patient: req.user._id,
      patientName: req.user.name,
      patientEmail: req.user.email,
      patientPhone: cleanPhone,
      patientAge: age,
      patientGender: ["male", "female", "other", ""].includes(patientGender) ? patientGender : "",
      reason: cleanReason,
      doctor: slot.doctor,
      doctorName: slot.doctorName,
      doctorProfile: doctor._id,
      department: doctor.department,
      clinicAffiliation: doctor.clinicAffiliation,
      slot: slot._id,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      mode: slot.mode,
      fee: slot.fee,
      status: "pending",
      paymentStatus: "unpaid",
      holdExpiresAt: new Date(Date.now() + PAYMENT_HOLD_MINUTES * 60 * 1000),
    });

    await Slot.updateOne(
      { _id: slot._id, status: "reserved" },
      { $set: { appointment: appointment._id } }
    );
  } catch (error) {
    await Slot.updateOne({ _id: slot._id, status: "reserved" }, { $set: { status: "available", appointment: null } });
    throw error;
  }

  const populated = await Appointment.findById(appointment._id)
    .populate("doctorProfile", "designation registrationNumber room qualifications")
    .lean();

  res.status(201).json({
    success: true,
    message: "Slot reserved for 30 minutes. Complete payment to confirm your consultation.",
    appointment: shape(populated),
  });
});

export const getMyAppointments = asyncHandler(async (req, res) => {
  await releaseExpiredHolds();

  const query = { patient: req.user._id };
  if (req.query.status && ["pending", "confirmed", "in-progress", "completed", "cancelled"].includes(req.query.status)) {
    query.status = req.query.status;
  }

  const appointments = await Appointment.find(query)
    .sort({ date: -1, startTime: -1, createdAt: -1 })
    .populate("doctor", "name email avatar phone")
    .populate("doctorProfile", "designation department registrationNumber qualifications room clinicAffiliation location address")
    .lean();

  const withPayments = await attachLatestPayments(appointments);
  const payments = await Payment.find({ patient: req.user._id }).sort({ createdAt: -1 }).lean();

  res.json({
    success: true,
    count: withPayments.length,
    appointments: withPayments.map(shape),
    payments: payments.map(shape),
  });
});

export const getAppointmentById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Appointment not found.");

  const appointment = await Appointment.findById(id)
    .populate("doctor", "name email avatar phone")
    .populate("patient", "name email avatar phone city address")
    .populate("doctorProfile", "designation department registrationNumber qualifications room clinicAffiliation location address consultationFee")
    .lean();
  if (!appointment) throw new ApiError(404, "Appointment not found.");

  const userId = String(req.user._id);
  const allowed =
    req.user.role === "admin" ||
    String(appointment.patient?._id || appointment.patient) === userId ||
    String(appointment.doctor?._id || appointment.doctor) === userId;
  if (!allowed) throw new ApiError(403, "You do not have access to this appointment.");

  const [withPayment] = await attachLatestPayments([appointment]);
  const paymentHistory = await Payment.find({ appointment: appointment._id }).sort({ createdAt: -1 }).lean();
  const review = await Review.findOne({ appointment: appointment._id }).lean();

  res.json({
    success: true,
    appointment: shape(withPayment),
    paymentHistory: paymentHistory.map(shape),
    review: review ? shape(review) : null,
  });
});

export const cancelAppointment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Appointment not found.");

  const appointment = await Appointment.findById(id);
  if (!appointment) throw new ApiError(404, "Appointment not found.");
  if (String(appointment.patient) !== String(req.user._id)) {
    throw new ApiError(403, "You can only cancel your own appointments.");
  }
  if (appointment.status !== "pending") {
    throw new ApiError(
      409,
      appointment.status === "cancelled"
        ? "This appointment is already cancelled."
        : "Only pending (unpaid) appointments can be cancelled online. Please contact support for confirmed bookings."
    );
  }
  if (!appointmentIsUpcoming(appointment)) {
    throw new ApiError(400, "Past or ongoing appointments cannot be cancelled online.");
  }

  appointment.status = "cancelled";
  appointment.cancelledBy = "patient";
  appointment.cancellationReason = String(req.body?.reason || "Cancelled by patient before payment.").slice(0, 300);
  appointment.cancelledAt = new Date();
  await appointment.save();

  await releaseSlot(appointment);
  await Payment.updateMany(
    { appointment: appointment._id, status: "pending" },
    { $set: { status: "cancelled" } }
  );

  res.json({
    success: true,
    message: "Appointment cancelled and the slot has been released.",
    appointment: shape(appointment.toObject()),
  });
});

export const getOperatorQueue = asyncHandler(async (req, res) => {
  await releaseExpiredHolds();

  const query = { doctor: req.user._id };
  if (req.query.status && ["pending", "confirmed", "in-progress", "completed", "cancelled"].includes(req.query.status)) {
    query.status = req.query.status;
  }
  if (req.query.date && isValidDate(req.query.date)) query.date = req.query.date;

  const appointments = await Appointment.find(query)
    .sort({ date: 1, startTime: 1 })
    .populate("patient", "name email avatar phone city address")
    .populate("doctorProfile", "designation registrationNumber room")
    .lean();

  const patientIds = [...new Set(appointments.map((a) => String(a.patient?._id || a.patient)))];
  const historyDocs = await Appointment.find({
    patient: { $in: patientIds },
    status: "completed",
  })
    .select("patient patientName date doctorName department reason consultationNotes prescription.diagnosis prescription.medications diagnosis notesAttachment createdAt")
    .sort({ date: -1 })
    .limit(300)
    .lean();

  const historyByPatient = new Map();
  for (const item of historyDocs) {
    const key = String(item.patient);
    if (!historyByPatient.has(key)) historyByPatient.set(key, []);
    historyByPatient.get(key).push(item);
  }

  const withPayments = await attachLatestPayments(appointments);

  res.json({
    success: true,
    today: todayISO(),
    count: withPayments.length,
    appointments: withPayments.map((a) => {
      const plain = shape(a);
      const patientKey = String(plain.patient?._id || plain.patient);
      const history = historyByPatient.get(patientKey) || [];
      return {
        ...plain,
        patientHistory: history.filter((h) => String(h._id) !== String(plain._id)),
      };
    }),
  });
});

export const updateAttendance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Appointment not found.");
  const appointment = await Appointment.findById(id);
  if (!appointment) throw new ApiError(404, "Appointment not found.");
  if (String(appointment.doctor) !== String(req.user._id)) {
    throw new ApiError(403, "You can only manage appointments assigned to you.");
  }
  if (!["confirmed", "in-progress"].includes(appointment.status)) {
    throw new ApiError(409, "Attendance can only be marked for confirmed or in-progress consultations.");
  }

  appointment.checkedIn = Boolean(req.body?.checkedIn);
  appointment.checkedInAt = appointment.checkedIn ? new Date() : undefined;
  await appointment.save();

  res.json({
    success: true,
    message: appointment.checkedIn ? "Patient marked as present." : "Attendance mark cleared.",
    appointment: shape(appointment.toObject()),
  });
});

export const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  if (!isValidId(id)) throw new ApiError(404, "Appointment not found.");
  if (!["in-progress", "completed"].includes(status)) {
    throw new ApiError(400, "Status can only be updated to in-progress or completed.");
  }

  const appointment = await Appointment.findById(id);
  if (!appointment) throw new ApiError(404, "Appointment not found.");
  if (String(appointment.doctor) !== String(req.user._id)) {
    throw new ApiError(403, "You can only manage appointments assigned to you.");
  }

  const allowedFrom = status === "in-progress" ? ["confirmed"] : ["confirmed", "in-progress"];
  if (!allowedFrom.includes(appointment.status)) {
    throw new ApiError(
      409,
      `Cannot move this consultation from "${appointment.status}" to "${status}". Only paid, confirmed appointments can progress.`
    );
  }

  appointment.status = status;
  if (status === "in-progress") {
    appointment.checkedIn = true;
    appointment.checkedInAt = appointment.checkedInAt || new Date();
  }
  if (status === "completed") {
    appointment.completedAt = new Date();
  }
  await appointment.save();

  res.json({
    success: true,
    message:
      status === "in-progress"
        ? "Consultation started. The patient queue now shows it as in progress."
        : "Consultation marked as completed.",
    appointment: shape(appointment.toObject()),
  });
});

export const issuePrescription = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Appointment not found.");
  const appointment = await Appointment.findById(id);
  if (!appointment) throw new ApiError(404, "Appointment not found.");
  if (String(appointment.doctor) !== String(req.user._id)) {
    throw new ApiError(403, "You can only prescribe for your own patients.");
  }
  if (!["confirmed", "in-progress", "completed"].includes(appointment.status)) {
    throw new ApiError(409, "A prescription can only be issued once the appointment is confirmed.");
  }

  const { diagnosis, medications, advice, followUpDate } = req.body || {};
  const cleanDiagnosis = String(diagnosis || "").trim();
  if (cleanDiagnosis.length < 2) throw new ApiError(400, "Please enter a clinical diagnosis or impression.");

  const cleanMeds = (Array.isArray(medications) ? medications : [])
    .filter((m) => String(m?.name || "").trim())
    .slice(0, 15)
    .map((m) => ({
      name: String(m.name).trim().slice(0, 120),
      dosage: String(m.dosage || "").trim().slice(0, 80),
      frequency: String(m.frequency || "").trim().slice(0, 80),
      duration: String(m.duration || "").trim().slice(0, 80),
      instructions: String(m.instructions || "").trim().slice(0, 160),
    }));
  if (!cleanMeds.length) throw new ApiError(400, "Add at least one medication to the prescription.");

  if (followUpDate && !isValidDate(String(followUpDate))) {
    throw new ApiError(400, "Follow-up date must use YYYY-MM-DD format.");
  }

  appointment.prescription = {
    diagnosis: cleanDiagnosis.slice(0, 500),
    medications: cleanMeds,
    advice: String(advice || "").trim().slice(0, 1000),
    followUpDate: followUpDate ? String(followUpDate) : "",
    issuedAt: new Date(),
  };
  await appointment.save();

  res.json({
    success: true,
    message: "Digital prescription issued to the patient.",
    appointment: shape(appointment.toObject()),
  });
});

export const saveConsultationNotes = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Appointment not found.");
  const appointment = await Appointment.findById(id);
  if (!appointment) throw new ApiError(404, "Appointment not found.");
  if (String(appointment.doctor) !== String(req.user._id)) {
    throw new ApiError(403, "You can only add notes to your own consultations.");
  }
  if (!["confirmed", "in-progress", "completed"].includes(appointment.status)) {
    throw new ApiError(409, "Consultation notes can only be saved once the appointment is confirmed.");
  }

  const notes = String(req.body?.consultationNotes || "").trim();
  if (notes.length > 6000) throw new ApiError(400, "Consultation notes must be under 6000 characters.");

  const attachmentName = String(req.body?.notesAttachment?.name || "").trim().slice(0, 120);
  const attachmentUrl = String(req.body?.notesAttachment?.url || "").trim().slice(0, 600);
  if (attachmentUrl && !/^https?:\/\//i.test(attachmentUrl)) {
    throw new ApiError(400, "Attachment link must start with http:// or https://");
  }

  appointment.consultationNotes = notes;
  appointment.notesAttachment = { name: attachmentName, url: attachmentUrl };
  await appointment.save();

  res.json({
    success: true,
    message: "Consultation notes saved.",
    appointment: shape(appointment.toObject()),
  });
});

export const submitReview = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Appointment not found.");
  const rating = Number(req.body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ApiError(400, "Rating must be a whole number between 1 and 5.");
  }

  const appointment = await Appointment.findById(id);
  if (!appointment) throw new ApiError(404, "Appointment not found.");
  if (String(appointment.patient) !== String(req.user._id)) {
    throw new ApiError(403, "You can only review your own consultations.");
  }
  if (appointment.status !== "completed") {
    throw new ApiError(409, "You can review a specialist after the consultation is completed.");
  }
  const existing = await Review.findOne({ appointment: appointment._id });
  if (existing) throw new ApiError(409, "You have already reviewed this consultation.");

  const review = await Review.create({
    appointment: appointment._id,
    patient: req.user._id,
    patientName: req.user.name,
    doctor: appointment.doctor,
    doctorProfile: appointment.doctorProfile,
    rating,
    comment: String(req.body?.comment || "").trim().slice(0, 600),
  });

  const stats = await Review.aggregate([
    { $match: { doctorProfile: appointment.doctorProfile } },
    {
      $group: {
        _id: "$doctorProfile",
        ratingAvg: { $avg: "$rating" },
        ratingCount: { $sum: 1 },
      },
    },
  ]);
  await Doctor.updateOne(
    { _id: appointment.doctorProfile },
    {
      $set: {
        ratingAvg: Math.round((stats[0]?.ratingAvg || rating) * 10) / 10,
        ratingCount: stats[0]?.ratingCount || 1,
      },
    }
  );

  res.status(201).json({
    success: true,
    message: "Thank you! Your feedback helps other patients choose the right specialist.",
    review: shape(review.toObject()),
  });
});
