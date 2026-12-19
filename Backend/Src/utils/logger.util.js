/**
 * Logger utility for Vytalis Intelligence (Phase 4 - P4.5: structured, correlated and redacted).
 *
 * API unchanged: logger.info / warn / error(...args). Additions:
 * - logger.event(level, message, fields): structured fields (e.g. access logs, Windsor timings).
 * - Every line carries the current request id (request-context.util) when there is one.
 * - Format: JSON lines in production (LOG_FORMAT=json default when NODE_ENV=production), readable text otherwise.
 *   Override with LOG_FORMAT=json|text.
 * - Redaction (always): Windsor api_key query values, bearer tokens, JWTs, values of secret-looking object keys
 *   (password, token, secret, authorization, cookie, api key) and e-mail addresses (masked as a***@domain).
 *   Secrets and customer e-mail addresses therefore never reach the log output, even if a caller passes them.
 */

const { getRequestId } = require("./request-context.util");

const SECRET_KEY = /pass(word)?|token|secret|authori[sz]ation|cookie|api[_-]?key|access[_-]?code/i;

const redactString = (input) =>
  String(input)
    .replace(/(api[_-]?key=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, "[JWT]")
    .replace(/([A-Za-z0-9])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g, "$1***@$2");

const redactValue = (value, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value !== "object") return value;
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message), statusCode: value.statusCode };
  }
  if (depth > 4) return "[Object]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redactValue(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SECRET_KEY.test(k) ? "[REDACTED]" : redactValue(v, depth + 1);
  }
  return out;
};

const toText = (arg) => {
  if (typeof arg === "string") return redactString(arg);
  if (arg instanceof Error) return redactString(arg.message);
  try {
    return JSON.stringify(redactValue(arg));
  } catch {
    return "[Unserializable]";
  }
};

const useJson = () => {
  const fmt = (process.env.LOG_FORMAT || "").toLowerCase();
  if (fmt === "json") return true;
  if (fmt === "text") return false;
  return process.env.NODE_ENV === "production";
};

const SINK = { info: console.log, warn: console.warn, error: console.error };

const write = (level, message, fields) => {
  const requestId = getRequestId();
  const safeFields = fields ? redactValue(fields) : null;
  if (useJson()) {
    const line = { ts: new Date().toISOString(), level, msg: message };
    if (requestId) line.requestId = requestId;
    if (safeFields) Object.assign(line, safeFields);
    SINK[level](JSON.stringify(line));
    return;
  }
  const parts = [`[${level.toUpperCase()}]`, new Date().toISOString()];
  if (requestId) parts.push(`[${requestId}]`);
  parts.push(message);
  if (safeFields && Object.keys(safeFields).length > 0) parts.push(JSON.stringify(safeFields));
  SINK[level](parts.join(" "));
};

const logger = {
  info: (...args) => write("info", args.map(toText).join(" ")),
  warn: (...args) => write("warn", args.map(toText).join(" ")),
  error: (...args) => write("error", args.map(toText).join(" ")),
  /** Structured log line: logger.event("info", "windsor request", { connector, durationMs }) */
  event: (level, message, fields = {}) => write(SINK[level] ? level : "info", redactString(message), fields),
};

module.exports = logger;
module.exports.redactString = redactString;
module.exports.redactValue = redactValue;
