import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/ApiError.js";
import { verifyToken } from "../utils/token.js";

function extractToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) return header.slice(7).trim();
  if (req.cookies?.caresync_token) return req.cookies.caresync_token;
  return null;
}

async function resolveUser(req) {
  const token = extractToken(req);
  if (!token) return null;
  const payload = verifyToken(token);
  const user = await User.findById(payload.sub);
  if (!user) return null;
  return user;
}

export const protect = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw new ApiError(401, "Authentication required. Please log in to continue.");
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new ApiError(401, "Your session has expired. Please log in again.");
    }
    throw new ApiError(401, "Invalid authentication token.");
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw new ApiError(401, "This account no longer exists.");
  }
  if (user.status === "suspended") {
    throw new ApiError(403, "Your account has been suspended. Please contact CareSync support.");
  }

  req.user = user;
  next();
});

export const optionalAuth = asyncHandler(async (req, res, next) => {
  try {
    const user = await resolveUser(req);
    if (user && user.status === "active") req.user = user;
  } catch {
    req.user = undefined;
  }
  next();
});

export const authorize = (...roles) => (req, res, next) => {
  if (!req.user) {
    return next(new ApiError(401, "Authentication required."));
  }
  if (!roles.includes(req.user.role)) {
    return next(
      new ApiError(403, `Access denied. This resource is restricted to ${roles.join(" / ")} accounts.`)
    );
  }
  return next();
};
