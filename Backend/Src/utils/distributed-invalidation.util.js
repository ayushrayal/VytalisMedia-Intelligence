/**
 * Cross-instance invalidation of process-local caches (Phase 4 - P4.2).
 *
 * The user, organisation-context and permission caches are deliberately kept in process memory (they are read on every
 * request). With more than one backend instance, clearing them only on the instance that handled a change left other
 * instances serving a disabled user, old permissions or the previously active account for up to their TTL (30 s).
 *
 * Every invalidation is now applied locally AND published on a Redis channel; every instance subscribes and applies
 * messages from the others. Messages carry only an instance id, a type and (for "user") a user id.
 *
 * Failure behaviour: Redis unavailable -> publish is skipped and the existing short TTLs bound staleness (Phase 1
 * degraded mode). When the subscriber reconnects after an outage, the instance clears all of its local caches, because
 * invalidations sent during the outage were missed.
 *
 * Message types: { type: "user", userId } | { type: "all" } | { type: "global-settings" }
 */

const crypto = require("node:crypto");
const cacheUtil = require("./cache.util");
const metrics = require("./metrics.util");
const logger = require("./logger.util");

const CHANNEL = "vytalis:cache-invalidation:v1";
const INSTANCE_ID = crypto.randomUUID();

const handlers = [];
let subscriber = null;
let hadSubscriberOutage = false;

/** Registers a function that applies an invalidation message to this process's caches. */
const registerInvalidationHandler = (handler) => {
  if (typeof handler === "function") handlers.push(handler);
};

const applyLocal = (message) => {
  for (const handler of handlers) {
    try {
      handler(message);
    } catch (err) {
      logger.warn(`Cache invalidation handler failed: ${err.message}`);
    }
  }
};

/** Applies an invalidation here and broadcasts it to every other instance (best effort). */
const broadcastInvalidation = (message) => {
  applyLocal(message);
  metrics.increment("invalidation.published");
  cacheUtil
    .publish(CHANNEL, JSON.stringify({ ...message, origin: INSTANCE_ID }))
    .catch(() => {});
};

const onMessage = (raw) => {
  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    return;
  }
  if (!message || message.origin === INSTANCE_ID) return;
  metrics.increment("invalidation.received");
  applyLocal(message);
};

/**
 * Starts the subscriber (called by server.js after cacheUtil.connect()). Never blocks startup: if Redis is down the
 * subscriber keeps reconnecting in the background and subscribes once connected.
 */
const startInvalidationListener = async () => {
  if (subscriber) return subscriber;
  subscriber = cacheUtil.createSubscriber();
  if (!subscriber) return null;

  subscriber.on("reconnecting", () => {
    hadSubscriberOutage = true;
  });
  subscriber.on("ready", () => {
    if (hadSubscriberOutage) {
      hadSubscriberOutage = false;
      metrics.increment("invalidation.resync");
      applyLocal({ type: "all", reason: "subscriber-reconnected" });
    }
  });

  subscriber
    .connect()
    .then(() => subscriber && subscriber.subscribe(CHANNEL, onMessage))
    .catch((err) => logger.warn(`Cache invalidation subscriber stopped: ${err.message}`));
  return subscriber;
};

const stopInvalidationListener = async () => {
  const current = subscriber;
  subscriber = null;
  if (!current) return;
  try {
    if (typeof current.destroy === "function") current.destroy();
    else await current.disconnect();
  } catch {
    // ignore during shutdown
  }
};

module.exports = {
  CHANNEL,
  INSTANCE_ID,
  registerInvalidationHandler,
  broadcastInvalidation,
  startInvalidationListener,
  stopInvalidationListener,
  // exposed for tests
  _applyLocal: applyLocal,
  _onMessage: onMessage,
};
