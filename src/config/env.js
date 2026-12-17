import dotenv from "dotenv";

dotenv.config();

const stripTrailingSlash = (value) => String(value || "").replace(/\/+$/, "");

const port = Number(process.env.PORT || 5000);
const apiUrl = stripTrailingSlash(process.env.API_URL || `http://localhost:${port}`);
const clientUrl = stripTrailingSlash(process.env.CLIENT_URL || "http://localhost:3000");

const paymentMode = (process.env.PAYMENT_MODE || "demo").toLowerCase();
const sslStoreId = process.env.SSLCOMMERZ_STORE_ID || "";
const sslStorePassword = process.env.SSLCOMMERZ_STORE_PASSWORD || "";
const nodeEnv = process.env.NODE_ENV || "development";
const demoAccountsFlag = String(process.env.DEMO_ACCOUNTS_ENABLED || "").toLowerCase();

export const env = {
  nodeEnv,
  isProduction: nodeEnv === "production",
  // Seeded demo accounts (@caresync.com) are blocked in production unless
  // DEMO_ACCOUNTS_ENABLED=true is set explicitly. Enabled by default in dev.
  demoAccountsEnabled: demoAccountsFlag ? demoAccountsFlag === "true" : nodeEnv !== "production",
  port,
  apiUrl,
  clientUrl,
  extraOrigins: (process.env.EXTRA_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/caresync_hospital",
  jwtSecret: process.env.JWT_SECRET || "caresync-dev-secret-change-me-in-production-2026",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    redirectUri: `${apiUrl}/api/auth/google/callback`,
  },
  payment: {
    mode: paymentMode,
    sslcommerzEnabled: paymentMode === "sslcommerz" && Boolean(sslStoreId && sslStorePassword),
    storeId: sslStoreId,
    storePassword: sslStorePassword,
    isLive: process.env.SSLCOMMERZ_IS_LIVE === "true",
    initUrl:
      process.env.SSLCOMMERZ_INIT_URL ||
      "https://sandbox.sslcommerz.com/gwprocess/v4/api.php",
    validateUrl:
      process.env.SSLCOMMERZ_VALIDATE_URL ||
      "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php",
    currency: "BDT",
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || "",
    model: process.env.GEMINI_MODEL || "gemini-2.0-flash",
  },
  imgbbApiKey: process.env.IMGBB_API_KEY || "",
};

if (env.isProduction && !process.env.JWT_SECRET) {
  console.warn("[config] JWT_SECRET is not set in production — using an insecure fallback.");
}
