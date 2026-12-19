/**
 * Request context, access logging and HTTP metrics (Phase 4 - P4.5).
 *
 * - Request id: reuses a well-formed incoming X-Request-ID (the frontend sends one), otherwise generates a UUID.
 *   Returned in the X-Request-ID response header and attached to every log line of the request.
 * - On completion: route-pattern duration (p50/p95 via metrics.util), status-class counters, 429 and 5xx counters,
 *   aborted requests, and one structured access-log line for API requests (no query strings, bodies or cookies).
 */

const crypto = require("node:crypto");
const logger = require("../utils/logger.util");
const metrics = require("../utils/metrics.util");
const { runWithRequestContext } = require("../utils/request-context.util");

const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{8,100}$/;
const SLOW_REQUEST_MS = Number(process.env.SLOW_REQUEST_MS) || 3000;

/** Route pattern (e.g. "/api/meta/campaigns/:campaignId/details"): never contains ids or query values. */
const routeLabel = (req) => {
  if (req.route && req.route.path) {
    const routePath = Array.isArray(req.route.path) ? req.route.path[0] : req.route.path;
    return `${req.baseUrl || ""}${routePath === "/" ? "" : routePath}` || "/";
  }
  return req.originalUrl && req.originalUrl.startsWith("/api/") ? "unmatched" : "static";
};

const requestContext = (req, res, next) => {
  const incoming = req.get("x-request-id");
  const requestId = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();
  req.id = requestId;
  res.setHeader("X-Request-ID", requestId);

  const start = process.hrtime.bigint();
  let finished = false;

  res.on("finish", () => {
    finished = true;
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const route = routeLabel(req);
    const status = res.statusCode;
    const isApi = req.originalUrl.startsWith("/api/");

    metrics.increment(`http.status.${Math.floor(status / 100)}xx`);
    if (status === 429) metrics.increment("http.429");
    if (status >= 500) metrics.increment("http.5xx");
    if (!isApi) return;

    metrics.increment("http.requests");
    metrics.observe(`http ${req.method} ${route}`, durationMs);
    metrics.observe("http.all", durationMs);
    if (route === "/api/health" || route === "/api/health/ready") return;

    const level = status >= 500 ? "error" : status === 429 || durationMs > SLOW_REQUEST_MS ? "warn" : "info";
    logger.event(level, "request completed", {
      method: req.method,
      route,
      status,
      durationMs: Math.round(durationMs * 10) / 10,
      userId: req.user && req.user._id ? String(req.user._id) : undefined,
    });
  });

  res.on("close", () => {
    if (!finished) metrics.increment("http.aborted");
  });

  runWithRequestContext({ requestId }, next);
};

module.exports = { requestContext, routeLabel };
