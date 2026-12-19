const net = require("node:net");
const cacheUtil = require("../utils/cache.util");
const { sendError } = require("../utils/api-response.util");
const logger = require("../utils/logger.util");
const { isCloudflareTrusted, isCloudflareAddress } = require("../config/proxy.config");

/**
 * Normalizes client IP address string to ensure loopback IPv4/IPv6 variants
 * (::1, ::ffff:127.0.0.1) map to a consistent rate-limiting key.
 *
 * @param {string} ip - Raw IP string
 * @returns {string} Cleaned IP address
 */
const normalizeIp = (ip) => {
  if (!ip) return "127.0.0.1";
  let cleaned = String(ip).trim();
  if (cleaned.startsWith("::ffff:")) {
    cleaned = cleaned.substring(7);
  }
  if (cleaned === "::1") {
    cleaned = "127.0.0.1";
  }
  return cleaned;
};

/**
 * Resolves the client IP used as the rate-limit key (Phase 1 - P0.3).
 *
 * Only proxy information that Express has validated against the configured `trust proxy`
 * setting (app.js) is used: `req.ip` is the address reported by the last trusted hop, so a
 * client cannot choose its own key by forging X-Forwarded-For entries.
 *
 * `CF-Connecting-IP` is honoured only when TRUST_CLOUDFLARE=true AND the trusted hop that
 * delivered the request is inside Cloudflare's published address ranges. Requests sent
 * directly to the origin with a forged CF header are keyed by their real address.
 *
 * @param {Object} req - Express request object
 * @returns {string} Cleaned client IP address
 */
const getClientIp = (req) => {
  const trustedPeerIp = req.ip || req.socket?.remoteAddress || null;

  if (isCloudflareTrusted()) {
    const cfIp = req.headers?.["cf-connecting-ip"];
    if (cfIp && trustedPeerIp && isCloudflareAddress(normalizeIp(trustedPeerIp))) {
      const candidate = String(cfIp).split(",")[0].trim();
      if (net.isIP(normalizeIp(candidate))) {
        return normalizeIp(candidate);
      }
    }
  }

  return normalizeIp(trustedPeerIp);
};

// ==========================================
// REDIS OUTAGE FALLBACK (Phase 1 - P0.2)
// ==========================================
// Policy: when Redis is unavailable, limits are still enforced, per process, with an in-memory
// fixed window using the same window size and maximum. Security limits are never bypassed and the
// API does not fail with 500s; Redis counters are used again automatically once Redis reconnects.

const memoryCounters = new Map(); // key -> { count, resetAt }
const MEMORY_FALLBACK_MAX_KEYS = 50000;
let lastFallbackLogAt = 0;

const incrementInMemory = (key, windowSeconds) => {
  const now = Date.now();
  let entry = memoryCounters.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowSeconds * 1000 };
    memoryCounters.delete(key);
    memoryCounters.set(key, entry);
  }
  entry.count += 1;

  if (memoryCounters.size > MEMORY_FALLBACK_MAX_KEYS) {
    for (const [k, v] of memoryCounters) {
      if (v.resetAt <= now) memoryCounters.delete(k);
    }
    // Still too many live keys: drop the oldest windows first (Map keeps insertion order).
    while (memoryCounters.size > MEMORY_FALLBACK_MAX_KEYS) {
      memoryCounters.delete(memoryCounters.keys().next().value);
    }
  }

  return { current: entry.count, ttl: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
};

const resetMemoryFallback = () => memoryCounters.clear();

/**
 * Creates an Express rate-limiting middleware backed strictly by Redis.
 * Enforces production requirement: Redis is the single authoritative rate-limit store.
 *
 * @param {Object} options Configuration options
 * @param {number} options.windowMs Window size in milliseconds
 * @param {number} options.maxRequests Maximum allowed requests per window
 * @param {string} options.keyPrefix Redis key prefix (e.g. 'auth:login')
 * @param {string} [options.errorMessage] Custom non-sensitive error message
 * @returns {Function} Express middleware handler
 */
const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  maxRequests = 5,
  keyPrefix = "general",
  errorMessage = "Too many requests, please try again later.",
}) => {
  const windowSeconds = Math.ceil(windowMs / 1000);

  return async (req, res, next) => {
    const clientIp = getClientIp(req);
    const redisKey = `ratelimit:${keyPrefix}:${clientIp}`;

    let rateLimitData = await cacheUtil.incrWithTtl(redisKey, windowSeconds);

    // Redis is the authoritative store; fall back to process memory only while it is unavailable
    if (!rateLimitData) {
      // Redis unavailable: enforce the same limit in process memory (see policy above).
      rateLimitData = incrementInMemory(redisKey, windowSeconds);
      const now = Date.now();
      if (now - lastFallbackLogAt >= 30 * 1000) {
        lastFallbackLogAt = now;
        logger.warn("[Rate Limiter] Redis unavailable - enforcing limits with the in-memory fallback until Redis reconnects.");
      }
    }

    const { current, ttl } = rateLimitData;
    const remaining = Math.max(0, maxRequests - current);

    // Set standard RateLimit headers
    res.setHeader("RateLimit-Limit", maxRequests);
    res.setHeader("RateLimit-Remaining", remaining);
    res.setHeader("RateLimit-Reset", ttl);

    // Per-request diagnostics only when explicitly enabled (Phase 5): they logged the client IP and the full URL,
    // query string included, twice for every API call. Limit breaches below are always logged.
    if (process.env.RATE_LIMIT_DEBUG === "true") {
      logger.info(
        `[RateLimiter Diagnostic] endpoint: ${req.path} | Redis key prefix: ${keyPrefix} | count: ${current} | remaining: ${remaining} | reset: ${ttl}`
      );
    }

    if (current > maxRequests) {
      logger.warn(
        `[Rate Limiter Exceeded] IP: ${clientIp} Prefix: ${keyPrefix} Count: ${current}/${maxRequests}`
      );
      res.setHeader("Retry-After", ttl);
      return sendError(res, 429, errorMessage);
    }

    next();
  };
};

// Preset rate limiters with configurable environment fallbacks

const signupRateLimiter = createRateLimiter({
  windowMs: parseInt(process.env.SIGNUP_RATE_LIMIT_WINDOW_MS || "900000", 10), // 15 min
  maxRequests: parseInt(process.env.SIGNUP_RATE_LIMIT_MAX || "5", 10), // 5 requests
  keyPrefix: "auth:signup",
  errorMessage: "Too many signup attempts from this IP address. Please try again after 15 minutes.",
});

const loginRateLimiter = createRateLimiter({
  windowMs: parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || "900000", 10), // 15 min
  maxRequests: parseInt(process.env.LOGIN_RATE_LIMIT_MAX || "5", 10), // 5 requests
  keyPrefix: "auth:login",
  errorMessage: "Too many login attempts from this IP address. Please try again after 15 minutes.",
});

const apiRateLimiter = createRateLimiter({
  windowMs: parseInt(process.env.API_RATE_LIMIT_WINDOW_MS || "900000", 10), // 15 min
  maxRequests: parseInt(process.env.API_RATE_LIMIT_MAX || "300", 10), // 300 requests (configurable)
  keyPrefix: "api:general",
  errorMessage: "General API rate limit exceeded. Please lower request frequency.",
});

module.exports = {
  createRateLimiter,
  signupRateLimiter,
  loginRateLimiter,
  apiRateLimiter,
  normalizeIp,
  getClientIp,
  resetMemoryFallback,
};
