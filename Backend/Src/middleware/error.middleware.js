const { sendError } = require("../utils/api-response.util");
const logger = require("../utils/logger.util");

const GENERIC_SERVER_MESSAGE = "Something went wrong on our side. Please try again.";

/**
 * Global Express error handling middleware.
 * Ensures every unhandled exception or thrown service error strictly adheres
 * to the standardized Vytalis error API response contract.
 *
 * Phase 4 - P4.4:
 * - Client errors (4xx) keep their message (they are written for the user).
 * - Server errors (5xx) return a generic message unless the error is marked `expose` (messages written for users,
 *   e.g. "Sign-in service is temporarily unavailable"); the request id is returned so support can find the log line.
 *   Internal messages (database, provider, programming errors) are logged, never sent to the browser.
 * - Malformed ids (Mongoose CastError) and schema validation failures are 400s, not 500s.
 * - Logs are structured and redacted (logger.util); the stack trace is logged for 5xx only.
 */
const errorHandler = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  let statusCode = Number(err.statusCode || err.status) || 500;
  let message = err.message || "Internal Server Error";
  let errors = err.errors || null;

  if (err.name === "CastError") {
    statusCode = 400;
    message = "Invalid identifier.";
    errors = null;
  } else if (err.name === "ValidationError" && statusCode === 500) {
    statusCode = 400;
    message = "Invalid request data.";
    errors = null;
  } else if (err.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Malformed JSON request body.";
  } else if (err.type === "entity.too.large") {
    statusCode = 413;
    message = "Request body too large.";
  }

  const isServerError = statusCode >= 500;
  logger.event(isServerError ? "error" : "warn", "request failed", {
    status: statusCode,
    errorName: err.name,
    errorMessage: err.message,
    method: req.method,
    url: req.originalUrl ? req.originalUrl.split("?")[0] : undefined,
    userId: req.user ? String(req.user._id) : undefined,
    stack: isServerError ? err.stack : undefined,
  });

  if (isServerError && err.expose !== true) {
    message = GENERIC_SERVER_MESSAGE;
    errors = { requestId: req.id || null };
  }

  return sendError(res, statusCode, message, errors);
};

module.exports = errorHandler;
