import { SLOT_MODES } from "../config/constants.js";
import { Doctor } from "../models/Doctor.js";
import { Slot } from "../models/Slot.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import {
  formatTime12,
  isValidDate,
  isValidTime,
  toMinutes,
  todayISO,
} from "../utils/helpers.js";
import { isValidId } from "../utils/token.js";

const shapeSlot = (slot) => {
  const plain = typeof slot.toObject === "function" ? slot.toObject() : slot;
  return { ...plain, id: String(plain._id) };
};

function validateSlotPayload(body) {
  const { date, startTime, endTime, fee, mode } = body || {};
  if (!date || !isValidDate(date)) throw new ApiError(400, "Please select a valid date (YYYY-MM-DD).");
  if (date < todayISO()) throw new ApiError(400, "Slots cannot be created for a past date.");
  if (!isValidTime(startTime) || !isValidTime(endTime)) {
    throw new ApiError(400, "Start and end times must use 24-hour HH:mm format.");
  }
  if (toMinutes(endTime) <= toMinutes(startTime)) {
    throw new ApiError(400, "End time must be later than the start time.");
  }
  const duration = toMinutes(endTime) - toMinutes(startTime);
  if (duration < 10) throw new ApiError(400, "A consultation slot must be at least 10 minutes long.");
  if (duration > 240) throw new ApiError(400, "A single slot cannot be longer than 4 hours.");

  const numericFee = Number(fee);
  if (fee === "" || fee === undefined || fee === null || !Number.isFinite(numericFee) || numericFee < 0) {
    throw new ApiError(400, "Please enter a valid consultation fee.");
  }
  if (numericFee > 100000) throw new ApiError(400, "Consultation fee seems too high.");

  if (!SLOT_MODES.includes(mode)) {
    throw new ApiError(400, "Consultation mode must be In-Person or Online.");
  }

  return { date, startTime, endTime, fee: Math.round(numericFee), mode };
}

async function findDoctorProfile(userId) {
  const doctor = await Doctor.findOne({ user: userId });
  if (!doctor) throw new ApiError(404, "Specialist profile not found.");
  if (doctor.verificationStatus !== "approved" || !doctor.isActive) {
    throw new ApiError(
      403,
      "Your specialist profile must be approved and active before you can publish consultation slots."
    );
  }
  return doctor;
}

async function assertNoOverlap({ doctorId, date, startTime, endTime, excludeId = null }) {
  const query = {
    doctor: doctorId,
    date,
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  };
  if (excludeId) query._id = { $ne: excludeId };
  const collision = await Slot.findOne(query).lean();
  if (collision) {
    throw new ApiError(
      409,
      `Slot collision: you already have a consultation on ${date} from ${formatTime12(
        collision.startTime
      )} to ${formatTime12(collision.endTime)}. Please choose a different time.`
    );
  }
}

export const createSlot = asyncHandler(async (req, res) => {
  const payload = validateSlotPayload(req.body);
  const doctor = await findDoctorProfile(req.user._id);

  await assertNoOverlap({
    doctorId: req.user._id,
    date: payload.date,
    startTime: payload.startTime,
    endTime: payload.endTime,
  });

  try {
    // Identity fields are injected from the verified session token — never trusted from the client.
    const slot = await Slot.create({
      doctor: req.user._id,
      doctorProfile: doctor._id,
      doctorName: req.user.name,
      department: doctor.department,
      clinicAffiliation: doctor.clinicAffiliation,
      ...payload,
      status: "available",
    });
    res.status(201).json({
      success: true,
      message: "Consultation slot published successfully.",
      slot: shapeSlot(slot),
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "You already have a slot starting at this exact time on this date.");
    }
    throw error;
  }
});

export const listMySlots = asyncHandler(async (req, res) => {
  const query = { doctor: req.user._id };
  if (req.query.date && isValidDate(req.query.date)) query.date = req.query.date;
  if (req.query.status && ["available", "reserved", "booked"].includes(req.query.status)) {
    query.status = req.query.status;
  }

  const slots = await Slot.find(query)
    .sort({ date: 1, startTime: 1 })
    .populate({
      path: "appointment",
      select: "bookingRef patientName patientPhone status paymentStatus mode reason",
    })
    .lean();

  res.json({
    success: true,
    today: todayISO(),
    count: slots.length,
    slots: slots.map((s) => ({
      ...s,
      id: String(s._id),
      appointment: s.appointment && s.appointment._id ? { ...s.appointment, id: String(s.appointment._id) } : s.appointment,
    })),
  });
});

export const updateSlot = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Slot not found.");

  const slot = await Slot.findById(id);
  if (!slot) throw new ApiError(404, "Slot not found.");
  if (String(slot.doctor) !== String(req.user._id)) {
    throw new ApiError(403, "You can only edit your own consultation slots.");
  }
  if (slot.status !== "available") {
    throw new ApiError(
      409,
      "This slot is reserved or booked. It cannot be edited until the linked appointment is cancelled."
    );
  }

  const payload = validateSlotPayload(req.body);
  await assertNoOverlap({
    doctorId: req.user._id,
    date: payload.date,
    startTime: payload.startTime,
    endTime: payload.endTime,
    excludeId: slot._id,
  });

  Object.assign(slot, payload);
  try {
    await slot.save();
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "You already have a slot starting at this exact time on this date.");
    }
    throw error;
  }

  res.json({ success: true, message: "Slot updated successfully.", slot: shapeSlot(slot) });
});

export const deleteSlot = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Slot not found.");

  const slot = await Slot.findById(id);
  if (!slot) throw new ApiError(404, "Slot not found.");
  if (String(slot.doctor) !== String(req.user._id)) {
    throw new ApiError(403, "You can only remove your own consultation slots.");
  }
  if (slot.status !== "available") {
    throw new ApiError(
      409,
      "This slot is reserved or booked by a patient. Cancel the appointment first to free the slot."
    );
  }

  await slot.deleteOne();
  res.json({ success: true, message: "Slot removed successfully.", id });
});

export const listPublicSlots = asyncHandler(async (req, res) => {
  const { doctor, date } = req.query;
  if (!doctor || !isValidId(doctor)) {
    throw new ApiError(400, "A valid doctor id is required.");
  }

  const query = {
    $or: [{ doctor }, { doctorProfile: doctor }],
    status: "available",
    date: { $gte: todayISO() },
  };
  if (date && isValidDate(date)) query.date = date;
  else if (date) throw new ApiError(400, "Invalid date filter.");

  const slots = await Slot.find(query).sort({ date: 1, startTime: 1 }).limit(60).lean();
  res.json({ success: true, count: slots.length, slots: slots.map((s) => ({ ...s, id: String(s._id) })) });
});
