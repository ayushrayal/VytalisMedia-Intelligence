/**
 * Date Normalizer utility for Vytalis Intelligence analytics requests.
 * Ensures consistent, deterministic date range representations for Redis cache keys.
 *
 * Date-range contract (Phase 3 - P3.4):
 * - Every backend date calculation (today, yesterday, "this_month", comparison periods, cache-key anchors and daily
 *   buckets) uses ONE reporting timezone: process.env.REPORTING_TIMEZONE, default "Asia/Kolkata".
 * - Ranges are inclusive calendar dates "YYYY-MM-DD" (dateFrom <= dateTo), never timestamps.
 * - Provider rolling presets ("last_7d", ...) are sent to Windsor unchanged; Windsor presets cover N complete days
 *   ending yesterday (today is excluded unless the preset is suffixed with "T").
 * - "today", "yesterday" and "this_month" (1st of the month through today) are resolved to explicit dates here, so
 *   Meta, Shopify and Attribution use identical boundaries.
 * - Day arithmetic is done on calendar dates (UTC date maths on Y-M-D), so daylight-saving changes cannot shift a
 *   boundary by a day.
 */

const WINDSOR_CONSTANTS = require("../config/meta-constants.config");

const DEFAULT_REPORTING_TIMEZONE = "Asia/Kolkata";

const isValidTimeZone = (tz) => {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/**
 * The organisation reporting timezone used for all date boundaries (REPORTING_TIMEZONE, default Asia/Kolkata).
 * An invalid value falls back to the default instead of silently using the server clock.
 */
const getReportingTimezone = () => {
  const configured = (process.env.REPORTING_TIMEZONE || "").trim();
  return isValidTimeZone(configured) ? configured : DEFAULT_REPORTING_TIMEZONE;
};

/**
 * Adds a number of calendar days to a "YYYY-MM-DD" string (DST-safe: pure calendar arithmetic).
 */
const shiftDateString = (ymd, days) => {
  const [y, m, d] = String(ymd).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Number(days || 0));
  return dt.toISOString().slice(0, 10);
};

/**
 * Inclusive number of calendar days between two "YYYY-MM-DD" strings.
 */
const countDaysInclusive = (fromYmd, toYmd) => {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round(Math.abs(b - a) / 86400000) + 1;
};

/**
 * Formats a Date object to YYYY-MM-DD string in a specific target timezone.
 * Defaults to "Asia/Kolkata" for organization local time context.
 *
 * @param {Date} [dateObj=new Date()] - Date object to format
 * @param {string} [timeZone="Asia/Kolkata"] - IANA Timezone string
 * @returns {string} Formatted YYYY-MM-DD date string
 */
const getLocalDateString = (dateObj = new Date(), timeZone = getReportingTimezone()) => {
  try {
    const tz = timeZone || getReportingTimezone();
    const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    return formatter.format(dateObj);
  } catch (err) {
    return dateObj.toISOString().split("T")[0];
  }
};

/**
 * Formats an ISO string or date input to YYYY-MM-DD format strictly.
 *
 * @param {string} dateStr - Raw date string input
 * @param {string} [timeZone="Asia/Kolkata"] - Target timezone
 * @returns {string|null} Canonical YYYY-MM-DD date string or null if invalid
 */
const formatCanonicalDate = (dateStr, timeZone = getReportingTimezone()) => {
  if (!dateStr || typeof dateStr !== "string") {
    return null;
  }

  const trimmed = dateStr.trim();
  if (!trimmed) {
    return null;
  }

  // If already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) {
    return trimmed;
  }

  return getLocalDateString(parsed, timeZone);
};

/**
 * Normalizes date parameters to generate deterministic cache key components.
 *
 * @param {Object} params - Object containing optional datePreset, dateFrom, dateTo, timezone
 * @returns {Object} { dateRangeKey, datePreset, dateFrom, dateTo }
 */
const normalizeDateParams = ({ datePreset, dateFrom, dateTo, timezone } = {}) => {
  let normPreset = datePreset && typeof datePreset === "string" ? datePreset.trim() : null;
  const timeZone = isValidTimeZone(timezone) ? timezone : getReportingTimezone();
  let normFrom = formatCanonicalDate(dateFrom, timeZone);
  let normTo = formatCanonicalDate(dateTo, timeZone);

  // An explicit range always wins over a preset (contract: preset XOR range).
  if (normFrom && normTo) {
    normPreset = null;
    if (normFrom > normTo) [normFrom, normTo] = [normTo, normFrom];
  }

  // Resolve calendar presets to explicit YYYY-MM-DD bounds in the reporting timezone.
  const todayStr = getLocalDateString(new Date(), timeZone);
  if (normPreset === "today") {
    normFrom = todayStr;
    normTo = todayStr;
  } else if (normPreset === "yesterday") {
    const yestStr = shiftDateString(todayStr, -1);
    normFrom = yestStr;
    normTo = yestStr;
  } else if (normPreset === "this_month") {
    // Month to date, including today (same definition for Meta, Shopify and Attribution).
    normFrom = `${todayStr.slice(0, 7)}-01`;
    normTo = todayStr;
  }

  let dateRangeKey = "";

  if (normFrom && normTo) {
    dateRangeKey = `${normFrom}_${normTo}`;
  } else if (normPreset) {
    dateRangeKey = normPreset;
  } else {
    dateRangeKey = WINDSOR_CONSTANTS.DEFAULT_DATE_PRESET;
  }

  return {
    dateRangeKey,
    datePreset: normPreset || (normFrom && normTo ? null : WINDSOR_CONSTANTS.DEFAULT_DATE_PRESET),
    dateFrom: normFrom,
    dateTo: normTo,
    timezone: timeZone,
  };
};

module.exports = {
  DEFAULT_REPORTING_TIMEZONE,
  getReportingTimezone,
  isValidTimeZone,
  shiftDateString,
  countDaysInclusive,
  getLocalDateString,
  formatCanonicalDate,
  normalizeDateParams,
};
