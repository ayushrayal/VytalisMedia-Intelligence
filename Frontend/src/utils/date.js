/**
 * Date Filter utility for Vytalis Intelligence analytics requests.
 * Normalizes date parameters according to the backend contract.
 * 
 * CRITICAL RULE:
 * Never send datePreset together with dateFrom/dateTo.
 * The output must strictly be { datePreset } OR { dateFrom, dateTo }.
 */

/**
 * Formats a Date object as YYYY-MM-DD strictly.
 */
export const formatDateISO = (date) => {
  if (!date) return "";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

// Reporting timezone (Phase 3 - P3.4): "today" and "yesterday" are the calendar days of the organisation's reporting
// timezone, the same one the backend uses for every date boundary (REPORTING_TIMEZONE, default Asia/Kolkata), not the
// browser's clock. `import.meta.env` is undefined when this module runs under Node (unit tests).
const ENV = import.meta.env || {};
export const REPORTING_TIMEZONE = ENV.VITE_REPORTING_TIMEZONE || "Asia/Kolkata";

/**
 * Calendar date (YYYY-MM-DD) of an instant in the reporting timezone.
 */
export const getReportingDateISO = (date = new Date(), timeZone = REPORTING_TIMEZONE) => {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  } catch {
    return formatDateISO(date);
  }
};

/**
 * Adds calendar days to a YYYY-MM-DD string (DST-safe).
 */
export const shiftDateISO = (ymd, days) => {
  const [y, m, d] = String(ymd).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Number(days || 0));
  return dt.toISOString().slice(0, 10);
};

/**
 * Returns today's date in YYYY-MM-DD format (reporting timezone).
 */
export const getTodayISO = (now = new Date()) => {
  return getReportingDateISO(now);
};

/**
 * Returns yesterday's date in YYYY-MM-DD format (reporting timezone).
 */
export const getYesterdayISO = (now = new Date()) => {
  return shiftDateISO(getReportingDateISO(now), -1);
};

/**
 * Builds normalized date parameter object for Meta Analytics backend API.
 * 
 * @param {Object} dateFilter - Date filter selection object
 * @param {string} [dateFilter.type] - "preset" or "custom"
 * @param {string} [dateFilter.value] - Preset identifier (e.g. "last_7d", "last_30d", "this_month", "today", "yesterday")
 * @param {string} [dateFilter.dateFrom] - Start date YYYY-MM-DD
 * @param {string} [dateFilter.dateTo] - End date YYYY-MM-DD
 * @returns {Object} { datePreset } OR { dateFrom, dateTo }
 */
export const buildDateParams = (dateFilter) => {
  if (!dateFilter) {
    return { datePreset: "last_7d" };
  }

  // Handle explicit Preset mode
  if (dateFilter.type === "preset" || (dateFilter.value && !dateFilter.dateFrom && !dateFilter.dateTo)) {
    const val = dateFilter.value || dateFilter.preset;
    
    // Convert 'today' selection to custom YYYY-MM-DD range per backend contract
    if (val === "today") {
      const today = getTodayISO();
      return { dateFrom: today, dateTo: today };
    }

    // Convert 'yesterday' selection to custom YYYY-MM-DD range per backend contract
    if (val === "yesterday") {
      const yesterday = getYesterdayISO();
      return { dateFrom: yesterday, dateTo: yesterday };
    }

    return { datePreset: val || "last_7d" };
  }

  // Handle Custom Date Range mode
  if (dateFilter.type === "custom" || (dateFilter.dateFrom && dateFilter.dateTo)) {
    const fromStr = formatDateISO(dateFilter.dateFrom) || dateFilter.dateFrom;
    const toStr = formatDateISO(dateFilter.dateTo) || dateFilter.dateTo;
    
    return {
      dateFrom: fromStr,
      dateTo: toStr,
    };
  }

  // Default fallback
  return { datePreset: "last_7d" };
};
