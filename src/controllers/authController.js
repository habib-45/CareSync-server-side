import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import { DEPARTMENT_SLUGS, HOSPITAL } from "../config/constants.js";
import { Doctor } from "../models/Doctor.js";
import { User } from "../models/User.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import { validatePassword } from "../utils/helpers.js";
import { authPayload } from "../utils/serialize.js";
import { signToken } from "../utils/token.js";

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();
const DEMO_EMAIL_DOMAIN = "@caresync.com";

function isDemoAccountEmail(email) {
  return normalizeEmail(email).endsWith(DEMO_EMAIL_DOMAIN);
}

function assertDemoAccountsAllowed(email, message) {
  if (!env.demoAccountsEnabled && isDemoAccountEmail(email)) {
    throw new ApiError(403, message);
  }
}

export const register = asyncHandler(async (req, res) => {
  const {
    name,
    email,
    password,
    role = "patient",
    avatar = "",
    phone = "",
    // Optional operator onboarding fields
    department = "general-medicine",
    designation = "Consultant Specialist",
    registrationNumber = "",
    licenseDocument = "",
    consultationFee = 800,
    experienceYears = 2,
  } = req.body || {};

  if (!name || String(name).trim().length < 2) {
    throw new ApiError(400, "Please enter your full name.");
  }
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new ApiError(400, "Please enter a valid email address.");
  }
  assertDemoAccountsAllowed(
    cleanEmail,
    "Demo account emails (@caresync.com) are disabled. Please register with your own email address."
  );
  const passwordError = validatePassword(password);
  if (passwordError) throw new ApiError(400, passwordError);

  if (!["patient", "operator"].includes(role)) {
    throw new ApiError(400, "Please choose either Patient or Doctor / Operator as your account type.");
  }

  const existing = await User.findOne({ email: cleanEmail });
  if (existing) {
    throw new ApiError(409, "An account with this email already exists. Try logging in instead.");
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name: String(name).trim(),
    email: cleanEmail,
    passwordHash,
    role,
    avatar: String(avatar || "").trim(),
    phone: String(phone || "").trim(),
    city: HOSPITAL.city,
    provider: "local",
  });

  let doctorProfile = null;
  if (role === "operator") {
    const dept = DEPARTMENT_SLUGS.includes(department) ? department : "general-medicine";
    doctorProfile = await Doctor.create({
      user: user._id,
      name: user.name,
      department: dept,
      designation: String(designation || "Consultant Specialist").trim(),
      registrationNumber: String(registrationNumber || "").trim(),
      licenseDocument: String(licenseDocument || "").trim(),
      consultationFee: Math.max(0, Number(consultationFee) || 800),
      experienceYears: Math.max(0, Number(experienceYears) || 0),
      verificationStatus: "pending",
      verified: false,
      verificationBadge: false,
      clinicAffiliation: HOSPITAL.affiliation,
      location: HOSPITAL.city,
    });
  }

  const token = signToken(user);
  const payload = await authPayload(user);

  res.status(201).json({
    success: true,
    message:
      role === "operator"
        ? "Application received. Your specialist profile is pending admin verification."
        : "Your CareSync account is ready.",
    token,
    ...payload,
    doctorProfile: doctorProfile ? doctorProfile.toObject() : null,
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !password) {
    throw new ApiError(400, "Email and password are required.");
  }
  assertDemoAccountsAllowed(
    cleanEmail,
    "Demo accounts are disabled. Please register or sign in with your own email address."
  );

  const user = await User.findOne({ email: cleanEmail }).select("+passwordHash");
  if (!user) {
    throw new ApiError(401, "Incorrect email or password.");
  }
  if (!user.passwordHash) {
    throw new ApiError(
      401,
      "This account was created with Google. Please continue with Google to sign in."
    );
  }

  const matches = await bcrypt.compare(String(password), user.passwordHash);
  if (!matches) {
    throw new ApiError(401, "Incorrect email or password.");
  }
  if (user.status === "suspended") {
    throw new ApiError(403, "Your account has been suspended. Please contact CareSync support.");
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = signToken(user);
  const payload = await authPayload(user);

  res.json({
    success: true,
    message: `Welcome back, ${user.name.split(" ")[0]}.`,
    token,
    ...payload,
  });
});

export const me = asyncHandler(async (req, res) => {
  const payload = await authPayload(req.user);
  res.json({ success: true, ...payload });
});

export const googleStart = asyncHandler(async (req, res) => {
  if (!env.google.clientId || !env.google.clientSecret) {
    const fallback = `${env.clientUrl}/login?error=google_not_configured`;
    return res.redirect(fallback);
  }

  const state = crypto.randomBytes(24).toString("hex");
  res.cookie("caresync_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction,
    maxAge: 10 * 60 * 1000,
    path: "/",
  });

  const params = new URLSearchParams({
    client_id: env.google.clientId,
    redirect_uri: env.google.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "select_account",
    state,
  });

  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

export const googleCallback = asyncHandler(async (req, res) => {
  const fail = (reason) =>
    res.redirect(`${env.clientUrl}/login?error=${encodeURIComponent(reason)}`);

  const { code, state, error } = req.query || {};
  const expectedState = req.cookies?.caresync_oauth_state;
  res.clearCookie("caresync_oauth_state", { path: "/" });

  if (error) return fail("google_cancelled");
  if (!code || !state || !expectedState || state !== expectedState) {
    return fail("google_state_mismatch");
  }
  if (!env.google.clientId || !env.google.clientSecret) {
    return fail("google_not_configured");
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(code),
        client_id: env.google.clientId,
        client_secret: env.google.clientSecret,
        redirect_uri: env.google.redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      console.error("[google-oauth] token exchange failed:", tokenData);
      return fail("google_exchange_failed");
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileRes.json();
    if (!profileRes.ok || !profile.email) {
      return fail("google_profile_failed");
    }

    const email = normalizeEmail(profile.email);
    let user = await User.findOne({ $or: [{ googleId: profile.sub }, { email }] });
    let isNew = false;

    if (user) {
      if (user.status === "suspended") return fail("account_suspended");
      if (!user.googleId) {
        user.googleId = profile.sub;
        user.provider = user.provider || "google";
      }
      if (!user.avatar && profile.picture) user.avatar = profile.picture;
      user.lastLoginAt = new Date();
      await user.save();
    } else {
      isNew = true;
      user = await User.create({
        name: profile.name || email.split("@")[0],
        email,
        role: "patient",
        provider: "google",
        googleId: profile.sub,
        avatar: profile.picture || "",
        city: HOSPITAL.city,
        lastLoginAt: new Date(),
      });
      if (env.nodeEnv !== "production") {
        console.log(`[google-oauth] Created patient account for ${email}`);
      }
    }

    const token = signToken(user);
    res.redirect(
      `${env.clientUrl}/auth/callback?token=${encodeURIComponent(token)}&new=${isNew ? "1" : "0"}`
    );
  } catch (error) {
    console.error("[google-oauth] callback error:", error);
    return fail("google_unavailable");
  }
});
