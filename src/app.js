import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import { env } from "./config/env.js";
import { HOSPITAL } from "./config/constants.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { publicStats } from "./controllers/analyticsController.js";
import { gatewayMode } from "./services/paymentService.js";

import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import doctorRoutes from "./routes/doctorRoutes.js";
import slotRoutes from "./routes/slotRoutes.js";
import appointmentRoutes from "./routes/appointmentRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);

const allowedOrigins = new Set(
  [
    env.clientUrl,
    env.apiUrl,
    ...env.extraOrigins,
    ...(env.isProduction
      ? []
      : ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:3001"]),
  ].filter(Boolean)
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "6mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(cookieParser());

if (env.nodeEnv !== "test") {
  app.use(morgan(env.isProduction ? "combined" : "dev"));
}

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  next();
});

// Serve sample credential documents (used by seeded specialist applications)
app.use("/credentials", express.static(path.join(__dirname, "..", "public", "credentials")));

app.get("/", (req, res) => {
  res.json({
    success: true,
    name: "CareSync API",
    hospital: `${HOSPITAL.name}, ${HOSPITAL.city}`,
    version: "1.0.0",
    docs: "/api/health",
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    status: "ok",
    service: "caresync-api",
    hospital: HOSPITAL.name,
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/config", (req, res) => {
  res.json({
    success: true,
    config: {
      hospital: HOSPITAL,
      apiUrl: env.apiUrl,
      clientUrl: env.clientUrl,
      paymentGateway: gatewayMode(),
      paymentGatewayLabel:
        gatewayMode() === "sslcommerz" ? "SSLCommerz Sandbox" : "CareSync Sandbox (Demo)",
      googleOAuthEnabled: Boolean(env.google.clientId && env.google.clientSecret),
      ai: {
        geminiConfigured: Boolean(env.gemini.apiKey),
        provider: env.gemini.apiKey ? "Google Gemini" : "CareSync Clinical Triage",
      },
      imgbbConfigured: Boolean(env.imgbbApiKey),
    },
  });
});

app.get("/api/stats/public", publicStats);

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/slots", slotRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/contact", contactRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
