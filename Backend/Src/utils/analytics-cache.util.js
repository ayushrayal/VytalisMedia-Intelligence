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
const metrics = require("./metrics.util");

const KEY_VERSION = "v2";
const LOCK_TTL_SECONDS = 20; // longer than the Windsor timeout (15 s) so a slow fetch keeps its lock
// Phase 4 - P4.1: a waiter waits for the lock holder's result for up to just over the Windsor timeout. Previously it
// gave up after 3 s and fetched again (duplicate Windsor call) whenever the holder's request took longer than that.
const LOCK_WAIT_MS = Number(process.env.CACHE_LOCK_WAIT_MS) || 18000;
const LOCK_POLL_MIN_MS = 100;
const LOCK_POLL_MAX_MS = 250;
// When the lock holder's fetch fails, it leaves a short-lived failure marker so the requests waiting for it fail
// fast with the same error instead of each repeating the failing provider call. It never stores data and is cleared
// by the next fetch attempt (no negative caching of results).
const FAILURE_MARKER_TTL_SECONDS = 5;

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

const failureKeyFor = (key) => `fail:${key}`;
const isHit = (entry) => Boolean(entry) && entry.data !== undefined && entry.data !== null;

const errorFromMarker = (marker) => {
  const err = new Error(marker.message || "Upstream request failed");
  if (marker.statusCode) err.statusCode = marker.statusCode;
  if (marker.code) err.code = marker.code;
  if (marker.expose) err.expose = true;
  err.fromPeerFailure = true;
  return err;
};

/**
 * Cache-aside read with request coalescing (Phase 2, hardened in Phase 4 - P4.1).
 *
 * 1. Redis hit -> return it.
 * 2. Miss -> identical concurrent calls in this process share one execution (single-flight).
 * 3. Inside it, a Redis lock coordinates instances: the holder fetches; other instances poll (100-250 ms backoff) for
 *    the holder's result and retry the lock, for up to LOCK_WAIT_MS:
 *      - result appears          -> return it (no second provider call, never partial data);
 *      - holder's fetch failed   -> fail fast with the same error (failure marker), no herd of retries;
 *      - holder vanished / lock expired -> this request acquires the lock and fetches;
 *      - wait exceeded or Redis unavailable -> fetch without the lock (bounded wait; Phase 1 degraded mode).
 * 4. Provider errors are never cached as data.
 *
 * Metrics: cache.hit / cache.miss / cache.coalesced / cache.lock.contended / cache.peer_hit / cache.peer_failure /
 * cache.lock.timeout / cache.fetch_error counters and "cache.lock.wait" / "cache.fetch" timings.
 *
 * @param {Object} options
 * @param {string} options.key - Canonical cache key
 * @param {number} options.baseTtl - Base TTL in seconds (jittered +/-10%)
 * @param {Function} options.fetcher - async () => data
 * @returns {Promise<{ data: any, meta: Object }>}
 */
const getOrFetch = async ({ key, baseTtl, fetcher }) => {
  const cached = await cacheUtil.get(key);
  if (isHit(cached)) {
    metrics.increment("cache.hit");
    return toResult(cached, "redis");
  }
  metrics.increment("cache.miss");

  let ranHere = false;
  const result = await executeSingleFlight(key, async () => {
    ranHere = true;
    const lockKey = `lock:${key}`;
    const token = `lock_${process.pid}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    let lockAcquired = await cacheUtil.acquireLock(lockKey, token, LOCK_TTL_SECONDS);

    if (!lockAcquired && cacheUtil.isReady()) {
      metrics.increment("cache.lock.contended");
      const waitStart = Date.now();
      const deadline = waitStart + LOCK_WAIT_MS;
      let delay = LOCK_POLL_MIN_MS;
      while (Date.now() < deadline && cacheUtil.isReady()) {
        await sleep(delay);
        delay = Math.min(delay * 2, LOCK_POLL_MAX_MS);

        const fromPeer = await cacheUtil.get(key);
        if (isHit(fromPeer)) {
          metrics.increment("cache.peer_hit");
          metrics.observe("cache.lock.wait", Date.now() - waitStart);
          return toResult(fromPeer, "redis");
        }
        const failure = await cacheUtil.get(failureKeyFor(key));
        if (failure && failure.failedAt) {
          metrics.increment("cache.peer_failure");
          metrics.observe("cache.lock.wait", Date.now() - waitStart);
          throw errorFromMarker(failure);
        }
        lockAcquired = await cacheUtil.acquireLock(lockKey, token, LOCK_TTL_SECONDS);
        if (lockAcquired) break;
      }
      metrics.observe("cache.lock.wait", Date.now() - waitStart);
      if (!lockAcquired) {
        metrics.increment("cache.lock.timeout");
        logger.warn(`[analytics-cache] Lock wait exceeded for ${key}; fetching without the lock`);
      }
    }

    try {
      if (lockAcquired) {
        const doubleCheck = await cacheUtil.get(key);
        if (isHit(doubleCheck)) {
          metrics.increment("cache.peer_hit");
          return toResult(doubleCheck, "redis");
        }
        // A failure marker from an earlier attempt must not fail the requests waiting for THIS attempt.
        await cacheUtil.del(failureKeyFor(key));
      }

      const fetchStart = Date.now();
      let data;
      try {
        data = await fetcher();
      } catch (err) {
        metrics.increment("cache.fetch_error");
        if (lockAcquired) {
          await cacheUtil.set(
            failureKeyFor(key),
            {
              failedAt: new Date().toISOString(),
              message: err.message,
              statusCode: err.statusCode || null,
              code: err.code || null,
              expose: err.expose === true,
            },
            FAILURE_MARKER_TTL_SECONDS
          );
        }
        throw err;
      } finally {
        metrics.observe("cache.fetch", Date.now() - fetchStart);
      }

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

  if (!ranHere) metrics.increment("cache.coalesced");
  return result;
};

module.exports = {
  KEY_VERSION,
  LOCK_WAIT_MS,
  FAILURE_MARKER_TTL_SECONDS,
  canonicalRangeKey,
  buildAnalyticsCacheKey,
  isRollingDayPreset,
  getOrFetch,
};
