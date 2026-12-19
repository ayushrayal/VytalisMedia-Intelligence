/**
 * Safe reading of user-controlled query-string values (Phase 4 - P4.4).
 *
 * Express parses repeated keys (?search=a&search=b) into arrays and nested keys into objects; calling .trim() on those
 * threw a TypeError (HTTP 500). These helpers always return a bounded string.
 */

/** First value of a query parameter as a trimmed string of at most maxLength characters ("" when absent). */
const queryString = (value, maxLength = 200) => {
  const first = Array.isArray(value) ? value[0] : value;
  if (first === undefined || first === null || typeof first === "object") return "";
  return String(first).trim().slice(0, maxLength);
};

/** Escapes a string for literal use inside a regular expression. */
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True only for a real calendar date in YYYY-MM-DD format (rejects 2026-02-31). */
const isValidCalendarDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== "string") return false;
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;

  const [year, month, day] = trimmed.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));

  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
};

const DATE_QUERY_PARAMS = ["datePreset", "date_preset", "dateFrom", "date_from", "dateTo", "date_to"];

/**
 * Router middleware (Phase 5): a date parameter must be a single string. Repeated keys arrive as arrays and made
 * the analytics validators throw (HTTP 500); they are now a 400 with the standard error envelope.
 */
const rejectRepeatedDateParams = (req, res, next) => {
  const query = req.query || {};
  const bad = DATE_QUERY_PARAMS.find((name) => query[name] !== undefined && typeof query[name] !== "string");
  if (bad) {
    const { sendError } = require("./api-response.util");
    return sendError(res, 400, `Query parameter '${bad}' must be supplied exactly once.`);
  }
  return next();
};

module.exports = { queryString, escapeRegex, isValidCalendarDate, rejectRepeatedDateParams, DATE_QUERY_PARAMS };
