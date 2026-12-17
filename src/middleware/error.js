import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export function notFound(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Something went wrong on the server.";
  let errors = err.errors;

  if (err.name === "CastError") {
    statusCode = 404;
    message = "The requested resource was not found.";
  }

  if (err.name === "ValidationError") {
    statusCode = 400;
    message = "Please check the submitted information.";
    errors = Object.values(err.errors || {}).map((e) => e.message);
  }

  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || "field";
    message = `A record with this ${field} already exists.`;
  }

  if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
    statusCode = 401;
    message = err.name === "TokenExpiredError" ? "Your session has expired. Please log in again." : "Invalid authentication token.";
  }

  if (statusCode >= 500) {
    console.error("[error]", err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errors ? { errors } : {}),
    ...(env.isProduction ? {} : { stack: statusCode >= 500 ? err.stack : undefined }),
  });
}
