import { Doctor } from "../models/Doctor.js";
import { publicUser } from "./token.js";

export function serializeUser(user) {
  const plain = publicUser(user);
  if (!plain) return null;
  return {
    id: String(plain._id),
    _id: String(plain._id),
    name: plain.name,
    email: plain.email,
    role: plain.role,
    status: plain.status,
    avatar: plain.avatar || "",
    phone: plain.phone || "",
    bio: plain.bio || "",
    address: plain.address || "",
    city: plain.city || "Cox's Bazar",
    provider: plain.provider || "local",
    savedDoctors: (plain.savedDoctors || []).map((id) =>
      typeof id === "object" && id?._id ? String(id._id) : String(id)
    ),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

export async function authPayload(user) {
  let doctorProfile = null;
  if (user.role === "operator") {
    doctorProfile = await Doctor.findOne({ user: user._id }).lean();
  }
  return { user: serializeUser(user), doctorProfile };
}
