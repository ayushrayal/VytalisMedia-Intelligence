/**
 * Sole Redis Cache Utility abstraction for Vytalis Intelligence.
 * Exposes connect(), disconnect(), get(), set(), delete(), getDel(), and incrWithTtl() methods.
 * Integrated with logger.util.js.
 */

const { createClient } = require("redis");
const { REDIS_CONFIG, getRedisReconnectDelay } = require("../config/cache.config");
const logger = require("./logger.util");

/*
 * Redis availability policy (Phase 1 - P0.2):
 * - The client reconnects forever with capped exponential backoff; the process never needs a restart
 *   to recover from a Redis outage.
 * - Commands fail fast while Redis is unavailable (offline queue disabled) instead of waiting on a
 *   dead socket. Every helper below therefore returns its "miss" value (null / false / []) during an outage:
 *     - response cache  -> cache miss, data is fetched live from the provider (degraded speed, correct data)
 *     - locks           -> not acquired, callers fall back to in-process single-flight
 *     - rate limiting   -> handled by rate-limit.middleware.js (in-memory fallback, limits stay enforced)
 *     - refresh sessions-> handled by auth.service.js (HTTP 503, users are NOT logged out)
 * - Readiness is read from the client itself (client.isReady), never from cached event flags.
 */

let client = null;
let connectPromise = null;
let outageSince = null;
let lastErrorLogAt = 0;
const ERROR_LOG_INTERVAL_MS = 30 * 1000;

const markUnavailable = () => {
  if (!outageSince) outageSince = Date.now();
};

/**
 * Checks whether the Redis client is connected and ready to execute commands.
 */
const isReady = () => Boolean(client && client.isReady);

/**
 * Returns a snapshot of Redis availability for health reporting.
 */
const getStatus = () => ({
  ready: isReady(),
  outageSince: outageSince ? new Date(outageSince).toISOString() : null,
});

/**
 * Creates the Redis client singleton (once) and starts connecting.
 * Waits at most `waitMs` for the first connection so a Redis outage at boot does not block the server;
 * the client keeps reconnecting in the background and becomes usable as soon as Redis is reachable.
 *
 * @param {Object} [options]
 * @param {number} [options.waitMs] - Max time to wait for the initial connection (default REDIS_CONFIG.startupWaitMs)
 * @returns {Promise<Object>} Redis client (may not be ready yet)
 */
const connect = async ({ waitMs = REDIS_CONFIG.startupWaitMs } = {}) => {
  if (!client) {
    client = createClient({
      url: REDIS_CONFIG.url,
      // Fail fast instead of queueing commands while disconnected (prevents requests hanging on Redis).
      disableOfflineQueue: true,
      socket: {
        connectTimeout: REDIS_CONFIG.connectTimeoutMs,
        // Never give up: returning a number keeps the client reconnecting indefinitely.
        reconnectStrategy: (retries) => getRedisReconnectDelay(retries),
      },
    });

    // An "error" listener is mandatory: without it node-redis errors would crash the process.
    client.on("error", (err) => {
      markUnavailable();
      const now = Date.now();
      if (now - lastErrorLogAt >= ERROR_LOG_INTERVAL_MS) {
        lastErrorLogAt = now;
        logger.error(`Redis unavailable (reconnecting in background): ${err.message}`);
      }
    });

    client.on("reconnecting", () => {
      markUnavailable();
    });

    client.on("ready", () => {
      if (outageSince) {
        logger.info(`Redis connection restored after ${Math.round((Date.now() - outageSince) / 1000)}s`);
      } else {
        logger.info("Redis connection ready");
      }
      outageSince = null;
      lastErrorLogAt = 0;
    });

    markUnavailable(); // until the first "ready" event
    connectPromise = client.connect().catch((err) => {
      // Only reached if the client is closed intentionally (disconnect) while connecting.
      logger.warn(`Redis connect loop stopped: ${err.message}`);
    });
  }

  if (!isReady() && waitMs > 0) {
    let timer;
    await Promise.race([
      connectPromise,
      new Promise((resolve) => {
        timer = setTimeout(resolve, waitMs);
        if (typeof timer.unref === "function") timer.unref();
      }),
    ]);
    clearTimeout(timer);
  }

  if (!isReady()) {
    logger.warn("Redis is not reachable yet. Continuing in degraded mode; the client keeps reconnecting in the background.");
  }

  return client;
};

/**
 * Cleanly disconnects the Redis client (used by tests and graceful shutdown).
 */
const disconnect = async () => {
  if (client) {
    const current = client;
    client = null;
    connectPromise = null;
    outageSince = null;
    try {
      if (typeof current.destroy === "function") {
        current.destroy();
      } else {
        await current.disconnect();
      }
    } catch (error) {
      // Suppress disconnect errors during cleanup
    }
  }
};

/**
 * Fetches and parses a cached JSON object from Redis.
 *
 * @param {string} key - Unique Redis cache key
 * @returns {Promise<Object|null>} Cached object or null if cache MISS/error
 */
const get = async (key) => {
  if (!isReady()) {
    logger.warn("Redis client not connected. Skipping cache lookup for key:", key);
    return null;
  }

  try {
    const rawData = await client.get(key);
    if (!rawData) {
      return null;
    }

    return JSON.parse(rawData);
  } catch (error) {
    logger.error(`Error reading key ${key} from Redis:`, error.message);
    return null;
  }
};

/**
 * Serializes and stores an object in Redis with an independent TTL.
 *
 * @param {string} key - Unique Redis cache key
 * @param {Object} value - Object payload to cache
 * @param {number} ttlSeconds - Expiration time in seconds
 * @returns {Promise<boolean>} True if set successfully
 */
const set = async (key, value, ttlSeconds) => {
  if (!isReady()) {
    logger.warn("Redis client not connected. Skipping cache set for key:", key);
    return false;
  }

  try {
    const serialized = JSON.stringify(value);
    if (ttlSeconds && ttlSeconds > 0) {
      await client.set(key, serialized, { EX: ttlSeconds });
    } else {
      await client.set(key, serialized);
    }
    return true;
  } catch (error) {
    logger.error(`Error setting key ${key} in Redis:`, error.message);
    return false;
  }
};

/**
 * Deletes a key from Redis.
 *
 * @param {string} key - Unique Redis cache key
 * @returns {Promise<boolean>} True if deleted
 */
const del = async (key) => {
  if (!isReady()) {
    return false;
  }

  try {
    await client.del(key);
    return true;
  } catch (error) {
    logger.error(`Error deleting key ${key} from Redis:`, error.message);
    return false;
  }
};

/**
 * Atomically retrieves and deletes a JSON object key from Redis.
 * Guaranteed to be race-safe across concurrent refresh requests.
 *
 * @param {string} key - Unique Redis key
 * @returns {Promise<Object|null>} Stored object or null if not found/already consumed
 */
const getDel = async (key) => {
  if (!isReady()) {
    return null;
  }

  try {
    if (typeof client.getDel === "function") {
      const raw = await client.getDel(key);
      return raw ? JSON.parse(raw) : null;
    }

    const luaScript = `
      local val = redis.call('GET', KEYS[1])
      if val then
        redis.call('DEL', KEYS[1])
      end
      return val
    `;
    const raw = await client.eval(luaScript, { keys: [key] });
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    logger.error(`Error atomically reading and deleting key ${key} from Redis:`, error.message);
    return null;
  }
};

/**
 * Atomically increments a key in Redis and sets TTL if key is newly created.
 * Returns current request count and remaining TTL in seconds.
 *
 * @param {string} key - Redis rate limit key
 * @param {number} ttlSeconds - Time-to-live window in seconds
 * @returns {Promise<{ current: number, ttl: number }|null>} Incremented counter info
 */
const incrWithTtl = async (key, ttlSeconds) => {
  if (!isReady()) {
    return null;
  }

  try {
    const current = await client.incr(key);
    if (current === 1 && ttlSeconds > 0) {
      await client.expire(key, ttlSeconds);
    }
    let ttl = await client.ttl(key);
    if (ttl < 0) {
      await client.expire(key, ttlSeconds);
      ttl = ttlSeconds;
    }
    return { current, ttl };
  } catch (error) {
    logger.error(`Error incrementing rate limit key ${key} in Redis:`, error.message);
    return null;
  }
};

/**
 * Batch fetches multiple JSON keys from Redis in a single command.
 *
 * @param {Array<string>} keys - Array of Redis keys
 * @returns {Promise<Array<Object|null>>} Array of parsed objects or nulls
 */
const mget = async (keys) => {
  if (!isReady() || !Array.isArray(keys) || keys.length === 0) {
    return Array.isArray(keys) ? keys.map(() => null) : [];
  }

  try {
    const rawList = await client.mGet(keys);
    return rawList.map((raw) => {
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    });
  } catch (error) {
    logger.error("Error executing mget in Redis:", error.message);
    return keys.map(() => null);
  }
};

/**
 * Batch sets multiple key-value JSON pairs in Redis.
 *
 * @param {Record<string, Object>} keyValueMap - Map of key to object payload
 * @param {number} ttlSeconds - Time-to-live in seconds
 * @returns {Promise<boolean>} True if set successfully
 */
const mset = async (keyValueMap, ttlSeconds = 600) => {
  if (!isReady() || !keyValueMap || typeof keyValueMap !== "object") {
    return false;
  }

  try {
    const keys = Object.keys(keyValueMap);
    if (keys.length === 0) return true;

    const multi = client.multi();
    for (const key of keys) {
      const valStr = JSON.stringify(keyValueMap[key]);
      if (ttlSeconds && ttlSeconds > 0) {
        multi.set(key, valStr, { EX: ttlSeconds });
      } else {
        multi.set(key, valStr);
      }
    }
    await multi.exec();
    return true;
  } catch (error) {
    logger.error("Error executing batch mset in Redis:", error.message);
    return false;
  }
};

const keys = async (pattern) => {
  if (!isReady()) {
    return [];
  }
  try {
    return await client.keys(pattern);
  } catch (error) {
    logger.error(`Error fetching keys for pattern ${pattern} from Redis:`, error.message);
    return [];
  }
};

/**
 * Attempts to acquire an atomic distributed lock in Redis.
 *
 * @param {string} lockKey - Unique lock key
 * @param {string} token - Unique ownership token for the caller
 * @param {number} [ttlSeconds=10] - Lock expiration in seconds
 * @returns {Promise<boolean>} True if lock acquired successfully
 */
const acquireLock = async (lockKey, token, ttlSeconds = 10) => {
  if (!isReady()) {
    return false;
  }
  try {
    const res = await client.set(lockKey, token, { NX: true, EX: ttlSeconds });
    return res === "OK";
  } catch (error) {
    logger.error(`Error acquiring Redis lock for ${lockKey}:`, error.message);
    return false;
  }
};

/**
 * Releases an atomic distributed lock in Redis only if ownership token matches.
 *
 * @param {string} lockKey - Unique lock key
 * @param {string} token - Ownership token of the caller
 * @returns {Promise<boolean>} True if lock released
 */
const releaseLock = async (lockKey, token) => {
  if (!isReady()) {
    return false;
  }
  try {
    const luaScript = `
      if redis.call('GET', KEYS[1]) == ARGV[1] then
        return redis.call('DEL', KEYS[1])
      else
        return 0
      end
    `;
    const res = await client.eval(luaScript, { keys: [lockKey], arguments: [token] });
    return res === 1;
  } catch (error) {
    logger.error(`Error releasing Redis lock for ${lockKey}:`, error.message);
    return false;
  }
};

/**
 * Publishes a message on a Redis channel (Phase 4 - P4.2: cross-instance cache invalidation).
 * Best effort: returns false while Redis is unavailable (local caches still expire on their short TTLs).
 */
const publish = async (channel, message) => {
  if (!isReady()) return false;
  try {
    await client.publish(channel, message);
    return true;
  } catch (error) {
    logger.warn(`Redis publish failed on ${channel}: ${error.message}`);
    return false;
  }
};

/**
 * Creates a dedicated subscriber connection with the same options (reconnect forever, no offline queue).
 * Returns null when connect() has not been called. The caller connects, subscribes and disconnects it.
 */
const createSubscriber = () => {
  if (!client) return null;
  const subscriber = client.duplicate();
  let lastSubErrorLogAt = 0;
  subscriber.on("error", (err) => {
    const now = Date.now();
    if (now - lastSubErrorLogAt >= ERROR_LOG_INTERVAL_MS) {
      lastSubErrorLogAt = now;
      logger.warn(`Redis subscriber unavailable (reconnecting in background): ${err.message}`);
    }
  });
  return subscriber;
};

module.exports = {
  connect,
  disconnect,
  publish,
  createSubscriber,
  isReady,
  getStatus,
  get,
  set,
  mget,
  mset,
  delete: del,
  del,
  keys,
  getDel,
  incrWithTtl,
  acquireLock,
  releaseLock,
};

