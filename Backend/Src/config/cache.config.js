/**
 * Cache configuration & TTL jitter utility for Vytalis Intelligence.
 */

const parsePositiveInt = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const REDIS_CONFIG = {
  url: process.env.REDIS_URI || "redis://127.0.0.1:6379",
  // Max time server startup waits for the first Redis connection before continuing in degraded mode.
  startupWaitMs: parsePositiveInt(process.env.REDIS_STARTUP_WAIT_MS, 5000),
  // Per-attempt TCP connect timeout.
  connectTimeoutMs: parsePositiveInt(process.env.REDIS_CONNECT_TIMEOUT_MS, 5000),
  // Upper bound for the reconnect backoff delay.
  reconnectMaxDelayMs: parsePositiveInt(process.env.REDIS_RECONNECT_MAX_DELAY_MS, 5000),
};

/**
 * Reconnect delay for attempt `retries` (0-based): exponential backoff from 100 ms, capped at
 * REDIS_CONFIG.reconnectMaxDelayMs, plus up to 100 ms jitter. Always returns a number, so the
 * client never stops reconnecting.
 *
 * @param {number} retries - Number of consecutive failed attempts so far
 * @returns {number} Delay in milliseconds before the next attempt
 */
const getRedisReconnectDelay = (retries) => {
  const exponent = Math.min(Math.max(Number(retries) || 0, 0), 10);
  const base = Math.min(100 * 2 ** exponent, REDIS_CONFIG.reconnectMaxDelayMs);
  return base + Math.floor(Math.random() * 100);
};

/**
 * Calculates a randomized TTL by adding dynamic jitter (±10% of base TTL)
 * to prevent cache stampedes and synchronized cache expirations.
 *
 * @param {number} baseTtl - Base TTL in seconds
 * @param {number} [jitterPercent=0.10] - Jitter fraction (default 10%)
 * @returns {number} Integer TTL in seconds with jitter applied
 */
const calculateJitteredTtl = (baseTtl, jitterPercent = 0.10) => {
  if (!baseTtl || typeof baseTtl !== "number" || baseTtl <= 0) {
    return 300;
  }
  const minMultiplier = 1 - jitterPercent; // e.g. 0.90
  const maxMultiplier = 1 + jitterPercent; // e.g. 1.10
  const randomMultiplier = minMultiplier + Math.random() * (maxMultiplier - minMultiplier);
  return Math.round(baseTtl * randomMultiplier);
};

module.exports = {
  REDIS_CONFIG,
  getRedisReconnectDelay,
  calculateJitteredTtl,
};
