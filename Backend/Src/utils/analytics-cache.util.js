/**
 * Shared analytics cache layer (Phase 2 - P2.2 / P2.3).
 *
 * One place for:
 * - canonical Redis cache keys (organisation + account + resource + canonical date range + params), and
 * - cache-aside reads with in-process single-flight and a cross-instance Redis lock,
 * so that identical analytics requests share one provider (Windsor) call.
 *
 * Replaces the per-service copies of "get -> miss -> fetch -> set" that existed in the Meta, Shopify and
 * Attribution services. Builds on cache.util (Redis), request-dedup.util (single-flight) and
 * date-normalizer.util (timezone-aware dates); it does not introduce a second cache.
 */

const cacheUtil = require("./cache.util");
const { executeSingleFlight } = require("./request-dedup.util");
const { calculateJitteredTtl } = require("../config/cache.config");
const { getLocalDateString, getReportingTimezone } = require("./date-normalizer.util");
const logger = require("./logger.util");

const KEY_VERSION = "v2";
const LOCK_TTL_SECONDS = 20; // longer than the Windsor timeout (15 s) so a slow fetch keeps its lock
const LOCK_WAIT_MS = 3000; // how long a second instance waits for the lock holder's result
const LOCK_POLL_MS = 100;

const ROLLING_PRESET = /^last_(\d+)d$/;

/**
 * Canonical, deterministic date-range component for cache keys.
 *
 * - Explicit ranges (including "today"/"yesterday" and "this_month" once resolved to dates) -> "YYYY-MM-DD_YYYY-MM-DD".
 * - Provider presets that are still sent to Windsor as presets (e.g. "last_7d") -> "last_7d@<today>", where <today>
 *   is the current date in the account timezone. The key therefore rolls over at the account's midnight instead
 *   of serving yesterday's "last 7 days" after the day changes.
 *
 * @param {Object} range
 * @param {string|null} range.datePreset
 * @param {string|null} range.dateFrom
 * @param {string|null} range.dateTo
 * @param {string} [range.timezone] - Defaults to the reporting timezone (date-normalizer.util)
 * @returns {string}
 */
const canonicalRangeKey = ({ datePreset, dateFrom, dateTo, timezone }) => {
  if (dateFrom && dateTo) return `${dateFrom}_${dateTo}`;
  const preset = String(datePreset || "last_7d").trim();
  return `${preset}@${getLocalDateString(new Date(), timezone || getReportingTimezone())}`;
};

/**
 * Builds a canonical analytics cache key.
 *
 * Format: v2:<provider>:org:<organisationId|owner-<ownerId>>:acct:<account>:<resource>:<rangeKey>[:k=v...]
 *
 * @param {Object} parts
 * @param {string} parts.provider - "meta" | "shopify" | "attribution"
 * @param {Object|null} parts.organization - Resolved organisation (preferred tenant scope)
 * @param {Object} parts.integrationUser - Organisation owner whose integration is used (fallback scope)
 * @param {string} parts.account - Active Meta account id / Shopify store domain
 * @param {string} parts.resource - Logical dataset name (e.g. "campaigns", "campaign_breakdowns")
 * @param {string} parts.rangeKey - Output of canonicalRangeKey()
 * @param {Object} [parts.params] - Extra response-affecting parameters (sorted into the key)
 * @returns {string}
 */
const buildAnalyticsCacheKey = ({ provider, organization, integrationUser, account, resource, rangeKey, params = {} }) => {
  const orgId = organization && organization._id ? String(organization._id) : null;
  const ownerId = integrationUser && integrationUser._id ? String(integrationUser._id) : "anonymous";
  const tenant = orgId || `owner-${ownerId}`;
  const extra = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== "")
    .sort()
    .map((k) => `${k}=${String(params[k])}`)
    .join(":");
  return [KEY_VERSION, provider, "org", tenant, "acct", String(account).trim(), resource, rangeKey, extra].filter(Boolean).join(":");
};

/** True for Windsor rolling-day presets ("last_7d", "last_30d", ...). */
const isRollingDayPreset = (preset) => ROLLING_PRESET.test(String(preset || ""));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const toResult = (entry, source) => ({
  data: entry.data,
  meta: { cachedAt: entry.cachedAt, expiresAt: entry.expiresAt, source },
});

/**
 * Cache-aside read with request coalescing.
 *
 * 1. Redis hit -> return it.
 * 2. Miss -> identical concurrent calls in this process share one execution (single-flight).
 * 3. Inside it, a Redis lock coordinates instances: the holder fetches; others wait up to LOCK_WAIT_MS for
 *    the holder's result to appear in Redis before fetching themselves (no unbounded waiting).
 * 4. Provider errors are never cached.
 *
 * @param {Object} options
 * @param {string} options.key - Canonical cache key
 * @param {number} options.baseTtl - Base TTL in seconds (jittered +/-10%)
 * @param {Function} options.fetcher - async () => data
 * @returns {Promise<{ data: any, meta: Object }>}
 */
const getOrFetch = async ({ key, baseTtl, fetcher }) => {
  const cached = await cacheUtil.get(key);
  if (cached && cached.data !== undefined && cached.data !== null) {
    return toResult(cached, "redis");
  }

  return executeSingleFlight(key, async () => {
    const lockKey = `lock:${key}`;
    const token = `lock_${process.pid}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    let lockAcquired = await cacheUtil.acquireLock(lockKey, token, LOCK_TTL_SECONDS);

    if (!lockAcquired && cacheUtil.isReady()) {
      // Another instance is fetching the same data: wait briefly for its result instead of duplicating the call.
      const deadline = Date.now() + LOCK_WAIT_MS;
      while (Date.now() < deadline) {
        await sleep(LOCK_POLL_MS);
        const fromPeer = await cacheUtil.get(key);
        if (fromPeer && fromPeer.data !== undefined && fromPeer.data !== null) {
          return toResult(fromPeer, "redis");
        }
      }
      lockAcquired = await cacheUtil.acquireLock(lockKey, token, LOCK_TTL_SECONDS);
    }

    try {
      if (lockAcquired) {
        const doubleCheck = await cacheUtil.get(key);
        if (doubleCheck && doubleCheck.data !== undefined && doubleCheck.data !== null) {
          return toResult(doubleCheck, "redis");
        }
      }

      const data = await fetcher();
      const ttl = calculateJitteredTtl(baseTtl || 300);
      const now = Date.now();
      const entry = {
        data,
        cachedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttl * 1000).toISOString(),
        source: "windsor",
      };
      const stored = await cacheUtil.set(key, entry, ttl);
      if (!stored && cacheUtil.isReady()) {
        logger.warn(`[analytics-cache] Failed to store ${key}`);
      }
      return toResult(entry, "windsor");
    } finally {
      if (lockAcquired) {
        await cacheUtil.releaseLock(lockKey, token);
      }
    }
  });
};

module.exports = {
  KEY_VERSION,
  canonicalRangeKey,
  buildAnalyticsCacheKey,
  isRollingDayPreset,
  getOrFetch,
};
