/**
 * Phase 1 - P0.2: Redis disconnection / recovery behaviour.
 * Uses a local in-process Redis-protocol server (test/helpers/fake-redis-server.js) that is stopped and
 * restarted to produce real TCP disconnects. No shared Redis, no MongoDB, no network.
 */
process.env.NODE_ENV = "production";
process.env.JWT_SECRET_TOKEN = "test-access-secret";
process.env.REDIS_STARTUP_WAIT_MS = "2000";
process.env.REDIS_RECONNECT_MAX_DELAY_MS = "300";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { FakeRedisServer } = require("./helpers/fake-redis-server");

const fake = new FakeRedisServer();
let cacheUtil;
let createRateLimiter;
let resetMemoryFallback;
let app;
let mainServer;
let limiterServer;

const waitFor = async (predicate, timeoutMs = 8000, stepMs = 50) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return Date.now() - start;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  return null;
};

const request = (server, method, path, headers = {}, body) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: server.address().port, method, path, headers: { "content-type": "application/json", ...headers } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null }));
      }
    );
    req.on("error", reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });

const listen = (expressApp) => new Promise((resolve) => { const s = expressApp.listen(0, "127.0.0.1", () => resolve(s)); });

describe("Redis outage handling", () => {
  before(async () => {
    await fake.start();
    process.env.REDIS_URI = fake.url;
    cacheUtil = require("../Src/utils/cache.util");
    ({ createRateLimiter, resetMemoryFallback } = require("../Src/middleware/rate-limit.middleware"));
    app = require("../Src/app");
    await cacheUtil.connect();
    mainServer = await listen(app);

    const limiterApp = express();
    limiterApp.use(createRateLimiter({ windowMs: 60000, maxRequests: 3, keyPrefix: "test:outage" }));
    limiterApp.get("/ping", (req, res) => res.json({ success: true }));
    limiterServer = await listen(limiterApp);
  });

  after(async () => {
    await new Promise((r) => mainServer.close(r));
    await new Promise((r) => limiterServer.close(r));
    await cacheUtil.disconnect();
    await fake.stop();
  });

  test("cache works while Redis is up", async () => {
    assert.equal(cacheUtil.isReady(), true);
    assert.equal(await cacheUtil.set("k1", { a: 1 }, 60), true);
    assert.deepEqual(await cacheUtil.get("k1"), { a: 1 });
  });

  test("during an outage commands fail fast instead of hanging, and readiness reflects the outage", async () => {
    await fake.stop();
    const detectedAfter = await waitFor(() => !cacheUtil.isReady(), 3000);
    assert.notEqual(detectedAfter, null, "client must notice the disconnect");

    const t = Date.now();
    assert.equal(await cacheUtil.get("k1"), null);
    assert.equal(await cacheUtil.set("k2", { b: 2 }, 60), false);
    assert.equal(await cacheUtil.incrWithTtl("k3", 60), null);
    assert.equal(await cacheUtil.acquireLock("lock:x", "t", 5), false);
    assert.ok(Date.now() - t < 500, `cache helpers must not wait on a dead connection (took ${Date.now() - t}ms)`);
    assert.ok(cacheUtil.getStatus().outageSince, "outage start is reported");
  });

  test("rate limiting stays enforced (in-memory fallback) and never returns 500 during the outage", async () => {
    resetMemoryFallback();
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await request(limiterServer, "GET", "/ping")).status);
    assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
  });

  test("health endpoint still answers 200 and reports Redis as down", async () => {
    const res = await request(mainServer, "GET", "/api/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.dependencies.redis, "down");
  });

  test("token refresh during the outage returns 503 and does not clear the user's cookies", async () => {
    const { generateRefreshToken } = require("../Src/utils/jwt.util");
    const refreshToken = generateRefreshToken({ id: "64b000000000000000000001", sessionId: "s1" });
    const res = await request(mainServer, "POST", "/api/auth/refresh", { cookie: `refresh_token=${refreshToken}` });
    assert.equal(res.status, 503);
    assert.equal(res.body.success, false);
    const setCookie = String(res.headers["set-cookie"] || "");
    assert.ok(!setCookie.includes("access_token=;") && !setCookie.includes("refresh_token=;"), "cookies must not be cleared");
  });

  test("login during the outage fails with 503 instead of issuing an unusable session", async () => {
    const User = require("../Src/models/user.model");
    const original = User.findOne;
    const doc = new User({ name: "T", email: "t@example.com", password: "x", role: "client" });
    doc.matchPassword = async () => true;
    User.findOne = () => ({ select: async () => doc });
    try {
      const res = await request(mainServer, "POST", "/api/auth/login", {}, { email: "t@example.com", password: "Password123!" });
      assert.equal(res.status, 503);
      assert.equal(String(res.headers["set-cookie"] || "").includes("refresh_token="), false);
    } finally {
      User.findOne = original;
    }
  });

  test("the client reconnects automatically when Redis comes back (no process restart)", async () => {
    await fake.start(); // same port
    const recoveredAfter = await waitFor(() => cacheUtil.isReady(), 8000);
    assert.notEqual(recoveredAfter, null, "client must reconnect on its own");
    assert.equal(await cacheUtil.set("k4", { c: 3 }, 60), true);
    assert.deepEqual(await cacheUtil.get("k4"), { c: 3 });
    const health = await request(mainServer, "GET", "/api/health");
    assert.equal(health.body.data.dependencies.redis, "up");
    assert.equal(health.body.data.dependencies.redisOutageSince, null);
  });

  test("survives repeated outages", async () => {
    for (let i = 0; i < 3; i++) {
      await fake.stop();
      assert.notEqual(await waitFor(() => !cacheUtil.isReady(), 3000), null);
      await fake.start();
      assert.notEqual(await waitFor(() => cacheUtil.isReady(), 8000), null, `recovery #${i + 1}`);
    }
    assert.equal(await cacheUtil.set("k5", 1, 60), true);
  });
});

describe("Redis unavailable at startup", () => {
  test("connect() returns within the startup wait and the client connects later in the background", async () => {
    await cacheUtil.disconnect();
    await fake.stop();
    const t = Date.now();
    await cacheUtil.connect({ waitMs: 500 });
    const elapsed = Date.now() - t;
    assert.ok(elapsed < 1500, `startup must not block on Redis (took ${elapsed}ms)`);
    assert.equal(cacheUtil.isReady(), false);

    await fake.start();
    assert.notEqual(await waitFor(() => cacheUtil.isReady(), 8000), null);
    await cacheUtil.disconnect();
    await fake.stop();
  });
});
