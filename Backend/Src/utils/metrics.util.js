/**
 * Lightweight in-process operational metrics (Phase 4 - P4.5 / P4.1).
 *
 * Counters and timing distributions (count, average, p50, p95, max over the last MAX_SAMPLES observations) for:
 * HTTP routes and status classes (including 429 / 5xx), Redis cache hits / misses / lock waits, Windsor request
 * durations, errors and timeouts, and MongoDB query durations.
 *
 * Deliberately dependency-free and per instance: no external monitoring service is required. Values reset when the
 * process restarts. Exposed to Root Administrators via GET /api/admin/system/metrics; no customer data is recorded,
 * only metric names (route patterns, connector / model names) and numbers.
 */

const MAX_SAMPLES = 500;
const MAX_SERIES = 400; // guards against unbounded growth from unexpected metric names

const startedAt = new Date();
const counters = new Map();
const timings = new Map();

const increment = (name, by = 1) => {
  if (!counters.has(name) && counters.size >= MAX_SERIES) return;
  counters.set(name, (counters.get(name) || 0) + by);
};

const observe = (name, ms) => {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return;
  let t = timings.get(name);
  if (!t) {
    if (timings.size >= MAX_SERIES) return;
    t = { count: 0, totalMs: 0, maxMs: 0, samples: [], next: 0 };
    timings.set(name, t);
  }
  t.count += 1;
  t.totalMs += value;
  if (value > t.maxMs) t.maxMs = value;
  if (t.samples.length < MAX_SAMPLES) t.samples.push(value);
  else {
    t.samples[t.next] = value;
    t.next = (t.next + 1) % MAX_SAMPLES;
  }
};

/** Measures an async function's duration under `name` (also on failure). */
const timeAsync = async (name, fn) => {
  const start = process.hrtime.bigint();
  try {
    return await fn();
  } finally {
    observe(name, Number(process.hrtime.bigint() - start) / 1e6);
  }
};

const percentile = (sorted, p) => {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
};

const round = (n) => (n === null || n === undefined ? null : Math.round(n * 100) / 100);

const getTiming = (name) => {
  const t = timings.get(name);
  if (!t) return null;
  const sorted = [...t.samples].sort((a, b) => a - b);
  return {
    count: t.count,
    avgMs: round(t.totalMs / t.count),
    p50Ms: round(percentile(sorted, 50)),
    p95Ms: round(percentile(sorted, 95)),
    maxMs: round(t.maxMs),
    window: sorted.length,
  };
};

const getCounter = (name) => counters.get(name) || 0;

const snapshot = () => {
  const timingOut = {};
  for (const name of [...timings.keys()].sort()) timingOut[name] = getTiming(name);
  const counterOut = {};
  for (const name of [...counters.keys()].sort()) counterOut[name] = counters.get(name);

  const hits = getCounter("cache.hit");
  const misses = getCounter("cache.miss");
  const mem = process.memoryUsage();
  return {
    startedAt: startedAt.toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    memory: {
      rssMb: round(mem.rss / 1048576),
      heapUsedMb: round(mem.heapUsed / 1048576),
      heapTotalMb: round(mem.heapTotal / 1048576),
    },
    cacheHitRatio: hits + misses > 0 ? round(hits / (hits + misses)) : null,
    counters: counterOut,
    timings: timingOut,
  };
};

/** Test helper. */
const reset = () => {
  counters.clear();
  timings.clear();
};

module.exports = {
  increment,
  observe,
  timeAsync,
  getTiming,
  getCounter,
  snapshot,
  reset,
};
