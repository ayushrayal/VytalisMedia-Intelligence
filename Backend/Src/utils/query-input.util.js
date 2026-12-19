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

module.exports = { queryString, escapeRegex };
