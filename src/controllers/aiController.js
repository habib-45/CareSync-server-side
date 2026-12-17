import { Doctor } from "../models/Doctor.js";
import { env } from "../config/env.js";
import { asyncHandler } from "../utils/ApiError.js";
import { ApiError } from "../utils/ApiError.js";
import { generateTriage } from "../services/aiService.js";
import { shapeDoctor } from "./doctorController.js";

const doctorSelect =
  "name department designation consultationFee ratingAvg ratingCount experienceYears verificationBadge user clinicAffiliation location bio conditionsTreated qualifications";

export const chatWithAssistant = asyncHandler(async (req, res) => {
  const { message, history = [] } = req.body || {};
  const cleanMessage = String(message || "").trim();
  if (cleanMessage.length < 2) {
    throw new ApiError(400, "Please describe your symptoms or question in a little more detail.");
  }
  if (cleanMessage.length > 1200) {
    throw new ApiError(400, "Please keep each message under 1200 characters.");
  }

  const cleanHistory = (Array.isArray(history) ? history : [])
    .filter((h) => h && ["user", "assistant"].includes(h.role) && String(h.content || "").trim())
    .slice(-8)
    .map((h) => ({ role: h.role, content: String(h.content).slice(0, 1200) }));

  const doctors = await Doctor.find({ verificationStatus: "approved", isActive: true })
    .sort({ featured: -1, ratingAvg: -1 })
    .limit(30)
    .populate("user", "name email avatar status")
    .lean();

  const result = await generateTriage({
    message: cleanMessage,
    history: cleanHistory,
    doctors,
  });

  const preferredIds = (result.suggestedDoctorIds || []).filter(Boolean);
  const deptSlug = result.recommendedDepartment?.slug;

  let suggested = preferredIds.length
    ? doctors.filter((d) => preferredIds.includes(String(d._id)))
    : [];
  if (!suggested.length && deptSlug) {
    suggested = doctors.filter((d) => d.department === deptSlug);
  }
  if (!suggested.length) suggested = doctors;
  suggested = suggested.slice(0, 3);

  res.json({
    success: true,
    message: result.reply,
    recommendedDepartment: result.recommendedDepartment,
    urgency: result.urgency,
    redFlags: result.redFlags || [],
    suggestedDoctors: suggested.map(shapeDoctor),
    disclaimers: result.disclaimers,
    source: result.source,
    engine: {
      provider: result.source === "gemini" ? "Google Gemini" : "CareSync Clinical Triage",
      model: result.source === "gemini" ? env.gemini.model : "rule-based-v1",
      geminiConfigured: Boolean(env.gemini.apiKey),
    },
  }, 200);
});
