import mongoose from "mongoose";
import app from "../src/app.js";
import { env } from "../src/config/env.js";

/**
 * Vercel serverless entry point for the CareSync Express API.
 *
 * Keeps a single cached Mongoose connection per warm lambda container so
 * MongoDB Atlas is not re-connected on every request.
 */
const globalCache = globalThis;

async function connectDb() {
  if (globalCache.__caresyncMongoose && mongoose.connection.readyState === 1) {
    return;
  }
  if (!globalCache.__caresyncMongoose) {
    globalCache.__caresyncMongoose = mongoose
      .connect(env.mongoUri, {
        serverSelectionTimeoutMS: 10000,
        maxPoolSize: 10,
      })
      .catch((error) => {
        globalCache.__caresyncMongoose = null;
        throw error;
      });
  }
  try {
    await globalCache.__caresyncMongoose;
  } catch (error) {
    globalCache.__caresyncMongoose = null;
    throw error;
  }
}

export default async function handler(req, res) {
  try {
    await connectDb();
  } catch (error) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        success: false,
        message: "Database unavailable. Please try again in a moment.",
        detail: process.env.NODE_ENV === "production" ? undefined : error.message,
      })
    );
    return;
  }
  return app(req, res);
}
