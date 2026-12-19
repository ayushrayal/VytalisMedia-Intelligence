/**
 * Per-request context (Phase 4 - P4.5).
 * Carries the request id through async work (services, Windsor calls, MongoDB queries) so every log line and
 * metric can be correlated with the HTTP request that caused it, without passing it through function arguments.
 */

const { AsyncLocalStorage } = require("node:async_hooks");

const storage = new AsyncLocalStorage();

/** Runs fn with the given context ({ requestId, ... }) available to everything it calls. */
const runWithRequestContext = (context, fn) => storage.run(context, fn);

/** The current request context, or null outside a request (startup, timers, tests). */
const getRequestContext = () => storage.getStore() || null;

const getRequestId = () => {
  const ctx = storage.getStore();
  return ctx ? ctx.requestId || null : null;
};

module.exports = {
  runWithRequestContext,
  getRequestContext,
  getRequestId,
};
