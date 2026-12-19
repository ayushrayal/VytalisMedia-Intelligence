/**
 * Phase 4 - architecture, scalability and security hardening.
 * Deterministic: in-process Redis-protocol server, stubbed Windsor provider and stubbed Mongoose model calls.
 * No database, no network, no production data.
 */
process.env.NODE_ENV = "production";
process.env.JWT_SECRET_TOKEN = "test-access-secret";
delete process.env.JWT_REFRESH_SECRET_TOKEN; // the risky configuration: one secret for both token types
process.env.API_RATE_LIMIT_MAX = "100000";
process.env.REDIS_STARTUP_WAIT_MS = "2000";
process.env.ACCESS_CODE = "correct-code";
process.env.LOG_FORMAT = "text";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { FakeRedisServer } = require("./helpers/fake-redis-server");

const fake = new FakeRedisServer();
let cacheUtil, analyticsCache, metrics, invalidation, userCache, app, server, realWindsorFetch;
const windsorCalls = [];
const users = {};
const orgs = {};

const ACCOUNT_A = "1111111111";
const ACCOUNT_B = "2222222222";

const fakeFetchData = async ({ connector, fields, filters }) => {
  const acct = (filters || []).find((x) => x[0] === "account_id" || x[0] === "account_name");
  windsorCalls.push({ connector, account: acct ? acct[2] : null });
  await new Promise((r) => setTimeout(r, 30)); // a provider round trip
  if (connector === "shopify") return [];
  const tag = acct && acct[2] === ACCOUNT_B ? "B" : "A";
  if (new Set(fields).has("campaign_id")) {
    return [{ campaign_id: "c1", campaign: `C1-${tag}`, spend: 10, impressions: 100, currency: "INR" }];
  }
  return [{ spend: 10, impressions: 100, reach: 50, currency: "INR" }];
};

const request = (method, path, { user, headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const { generateAccessToken } = require("../Src/utils/jwt.util");
    const h = { ...headers };
    if (user) h.cookie = `access_token=${generateAccessToken({ id: user._id })}`;
    let payload = null;
    if (body !== undefined) {
      payload = JSON.stringify(body);
      h["content-type"] = "application/json";
      h["content-length"] = Buffer.byteLength(payload);
    }
    const req = http.request({ host: "127.0.0.1", port: server.address().port, method, path: `/api${path}`, headers: h }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        let parsed = null;
        try {
          parsed = JSON.parse(d);
        } catch {
          parsed = d;
        }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed });
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });

const makeUser = (fields) => {
  const User = require("../Src/models/user.model");
  const u = new User({ password: "x", ...fields });
  u.isNew = false;
  u.lastActiveAt = new Date();
  users[u._id] = u;
  return u;
};

let clientA, clientB, member, rootAdmin;

before(async () => {
  await fake.start();
  process.env.REDIS_URI = fake.url;
  cacheUtil = require("../Src/utils/cache.util");
  analyticsCache = require("../Src/utils/analytics-cache.util");
  metrics = require("../Src/utils/metrics.util");
  invalidation = require("../Src/utils/distributed-invalidation.util");
  userCache = require("../Src/utils/user-cache.util");
  realWindsorFetch = require("../Src/providers/windsor.provider").fetchData;
  require("../Src/providers/windsor.provider").fetchData = fakeFetchData;

  const User = require("../Src/models/user.model");
  const Organization = require("../Src/models/organization.model");
  const GlobalSettings = require("../Src/models/global-settings.model");
  const AdminAssignment = require("../Src/models/admin-assignment.model");
  User.findById = (id) => {
    const doc = users[String(id)] || null;
    const q = Promise.resolve(doc);
    q.lean = async () => (doc ? doc.toObject() : null);
    return q;
  };
  User.updateOne = async () => ({ matchedCount: 1 });
  Organization.findById = (id) => ({ lean: async () => orgs[String(id)] || null });
  Organization.findOne = () => ({ lean: async () => null });
  GlobalSettings.findOne = () => ({ lean: () => ({ maxTimeMS: async () => ({ globalDeniedPermissions: [] }) }) });
  AdminAssignment.findOne = () => ({ lean: async () => null });

  const perms = ["meta.view", "meta.overview", "meta.campaigns", "attribution.view", "shopify.view"].map((key) => ({ key, allowed: true }));
  const orgA = new mongoose.Types.ObjectId();
  const orgB = new mongoose.Types.ObjectId();
  const mk = (account, orgId, email) =>
    makeUser({ name: "C", email, role: "client", organizationId: orgId, assignedPermissions: perms,
      integrations: { meta: [{ accountId: account, accountName: "X" }], shopify: [{ accountName: "a.myshopify.com", shopName: "A" }] },
      preferences: { activeMetaAccount: account, activeShopifyAccount: "a.myshopify.com" } });
  clientA = mk(ACCOUNT_A, orgA, "a@example.com");
  clientB = mk(ACCOUNT_B, orgB, "b@example.com");
  orgs[orgA] = { _id: orgA, ownerId: clientA._id, status: "active" };
  orgs[orgB] = { _id: orgB, ownerId: clientB._id, status: "active" };
  member = makeUser({ name: "M", email: "m@example.com", role: "member", assignedClientId: clientA._id, organizationId: orgA, assignedPermissions: perms });
  rootAdmin = makeUser({ name: "R", email: "r@example.com", role: "root_admin", isRootAdmin: true });

  app = require("../Src/app");
  await cacheUtil.connect();
  await invalidation.startInvalidationListener();
  server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
});

after(async () => {
  await new Promise((r) => server.close(r));
  await invalidation.stopInvalidationListener();
  await cacheUtil.disconnect();
  await fake.stop();
});

// ---------------------------------------------------------------------------------------------
describe("P4.1 cache-aside under concurrency", () => {
  test("20 concurrent identical requests in one process -> 1 fetch; coalesced callers are counted", async () => {
    metrics.reset();
    let fetches = 0;
    const key = `test:concurrent:${Date.now()}`;
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher: async () => { fetches++; await new Promise((r) => setTimeout(r, 50)); return { v: 1 }; } })
      )
    );
    assert.equal(fetches, 1);
    assert.ok(results.every((r) => r.data.v === 1));
    assert.equal(metrics.getCounter("cache.miss"), 20);
    assert.equal(metrics.getCounter("cache.coalesced"), 19);
  });

  test("another instance holding the lock for longer than 3 s: the waiter receives its result, no second fetch", async () => {
    const key = `test:peer:${Date.now()}`;
    await cacheUtil.acquireLock(`lock:${key}`, "other-instance", 20);
    setTimeout(() => {
      cacheUtil.set(key, { data: { from: "peer" }, cachedAt: new Date().toISOString(), expiresAt: null }, 60);
    }, 3500); // previously the waiter gave up after 3 s and called the provider itself
    let fetched = false;
    const started = Date.now();
    const res = await analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher: async () => { fetched = true; return { from: "self" }; } });
    assert.equal(fetched, false);
    assert.deepEqual(res.data, { from: "peer" });
    assert.ok(Date.now() - started >= 3400);
  });

  test("the lock holder's failure is shared with waiters (no herd of repeated provider calls)", async () => {
    const key = `test:peerfail:${Date.now()}`;
    await cacheUtil.acquireLock(`lock:${key}`, "other-instance", 20);
    setTimeout(() => {
      cacheUtil.set(`fail:${key}`, { failedAt: new Date().toISOString(), message: "Provider down", statusCode: 502, expose: true }, 5);
    }, 300);
    let fetched = false;
    await assert.rejects(
      analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher: async () => { fetched = true; return 1; } }),
      (err) => err.message === "Provider down" && err.statusCode === 502 && err.expose === true
    );
    assert.equal(fetched, false);
  });

  test("a holder that releases without a result: the waiter takes the lock and fetches exactly once", async () => {
    const key = `test:released:${Date.now()}`;
    await cacheUtil.acquireLock(`lock:${key}`, "other-instance", 20);
    setTimeout(() => cacheUtil.releaseLock(`lock:${key}`, "other-instance"), 400);
    let fetches = 0;
    const res = await analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher: async () => { fetches++; return { ok: true }; } });
    assert.equal(fetches, 1);
    assert.equal(res.data.ok, true);
  });

  test("a failed fetch is not cached and a stale failure marker does not block the next attempt", async () => {
    const key = `test:retry:${Date.now()}`;
    await assert.rejects(analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher: async () => { throw new Error("boom"); } }));
    assert.ok(await cacheUtil.get(`fail:${key}`), "failure marker written for waiters");
    const ok = await analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher: async () => ({ fine: true }) });
    assert.equal(ok.data.fine, true);
    assert.equal(await cacheUtil.get(`fail:${key}`), null, "cleared by the successful attempt");
  });

  test("Redis outage: requests still succeed by fetching directly (Phase 1 degraded mode), then recover", async () => {
    await fake.stop();
    await new Promise((r) => setTimeout(r, 100));
    let fetches = 0;
    const res = await analyticsCache.getOrFetch({ key: "test:outage", baseTtl: 60, fetcher: async () => { fetches++; return 7; } });
    assert.equal(res.data, 7);
    assert.equal(fetches, 1);
    await fake.start();
    const deadline = Date.now() + 8000;
    while (!cacheUtil.isReady() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
    assert.equal(cacheUtil.isReady(), true, "client reconnected without a restart");
  });
});

// ---------------------------------------------------------------------------------------------
describe("P4.2 multi-user isolation and cross-instance invalidation", () => {
  test("concurrent users on different accounts only ever receive their own account's data", async () => {
    windsorCalls.length = 0;
    const range = "dateFrom=2026-10-01&dateTo=2026-10-07";
    const reqs = [];
    for (let i = 0; i < 15; i++) {
      reqs.push(request("GET", `/meta/analytics/campaigns?${range}`, { user: clientA }).then((r) => ["A", r]));
      reqs.push(request("GET", `/meta/analytics/campaigns?${range}`, { user: clientB }).then((r) => ["B", r]));
      reqs.push(request("GET", `/meta/analytics/campaigns?${range}`, { user: member }).then((r) => ["A", r]));
    }
    const out = await Promise.all(reqs);
    for (const [expected, r] of out) {
      assert.equal(r.status, 200);
      assert.equal(r.body.data[0].campaign, `C1-${expected}`);
    }
    const metaCalls = windsorCalls.filter((c) => c.connector === "facebook");
    assert.equal(metaCalls.filter((c) => c.account === ACCOUNT_A).length, 1, "client A and its member share one call");
    assert.equal(metaCalls.filter((c) => c.account === ACCOUNT_B).length, 1);
  });

  test("an invalidation published by another instance clears this instance's user, context and permission caches", async () => {
    userCache.setCachedUser("u-remote", { _id: "u-remote" });
    userCache.setCachedContext("someone", null, { integrationUser: {} });
    await cacheUtil.publish(invalidation.CHANNEL, JSON.stringify({ type: "user", userId: "u-remote", origin: "another-instance" }));
    const deadline = Date.now() + 2000;
    while (userCache.getCachedUser("u-remote") && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
    assert.equal(userCache.getCachedUser("u-remote"), null);
    assert.equal(userCache.getCachedContext("someone", null), null);
  });

  test("local invalidations are applied immediately and ignored when they echo back", async () => {
    userCache.setCachedUser("u-local", { _id: "u-local" });
    userCache.invalidateUserCache("u-local");
    assert.equal(userCache.getCachedUser("u-local"), null);
    const before = metrics.getCounter("invalidation.received");
    invalidation._onMessage(JSON.stringify({ type: "all", origin: invalidation.INSTANCE_ID }));
    assert.equal(metrics.getCounter("invalidation.received"), before, "own messages are not re-applied");
  });

  test("disabling a user takes effect on the next request (permission invalidation clears the cached user)", async () => {
    const u = makeUser({ name: "D", email: "d@example.com", role: "client", organizationId: clientA.organizationId, assignedPermissions: [{ key: "meta.view", allowed: true }],
      preferences: { activeMetaAccount: ACCOUNT_A } });
    const first = await request("GET", "/auth/me", { user: u });
    assert.equal(first.status, 200);
    // Same request path the admin controller uses after saving the status
    const fresh = makeUser({ ...u.toObject(), status: "disabled" });
    users[u._id] = fresh;
    require("../Src/utils/permission-calculator.util").invalidateUserPermissionCache(u._id);
    const second = await request("GET", "/auth/me", { user: u });
    assert.equal(second.status, 403);
  });

  test("concurrent preference updates no longer collide on the shared cached user document", async () => {
    const body = { meta: ["amount-spent", "impressions"], shopify: ["grossSales", "netSales"] };
    const res = await Promise.all(Array.from({ length: 8 }, () => request("PUT", "/profile/kpi-preferences", { user: clientA, body })));
    assert.ok(res.every((r) => r.status === 200), JSON.stringify(res.map((r) => r.status)));
  });
});

// ---------------------------------------------------------------------------------------------
describe("P4.4 security hardening", () => {
  const { generateRefreshToken } = require("../Src/utils/jwt.util");

  test("a refresh token is rejected as an access token (same secret configured)", async () => {
    const refresh = generateRefreshToken({ id: clientA._id, sessionId: "s1" });
    const r = await request("GET", "/auth/me", { headers: { authorization: `Bearer ${refresh}` } });
    assert.equal(r.status, 401);
  });

  test("legacy untyped access tokens still work for their remaining lifetime; legacy refresh tokens do not", async () => {
    const legacyAccess = jwt.sign({ id: String(clientA._id) }, process.env.JWT_SECRET_TOKEN, { expiresIn: "15m" });
    assert.equal((await request("GET", "/auth/me", { headers: { authorization: `Bearer ${legacyAccess}` } })).status, 200);
    const legacyRefresh = jwt.sign({ id: String(clientA._id), sessionId: "s" }, process.env.JWT_SECRET_TOKEN, { expiresIn: "7d" });
    assert.equal((await request("GET", "/auth/me", { headers: { authorization: `Bearer ${legacyRefresh}` } })).status, 401);
  });

  test("unsigned (alg none) tokens are rejected", async () => {
    const none = jwt.sign({ id: String(clientA._id), typ: "access" }, null, { algorithm: "none" });
    assert.equal((await request("GET", "/auth/me", { headers: { authorization: `Bearer ${none}` } })).status, 401);
  });

  test("disabled users cannot sign in; unknown e-mails get the same 401 as wrong passwords", async () => {
    const User = require("../Src/models/user.model");
    const bcrypt = require("bcryptjs");
    const hash = await bcrypt.hash("pw-123456", 4);
    const disabled = makeUser({ name: "X", email: "x@example.com", role: "client", status: "disabled" });
    disabled.password = hash;
    const original = User.findOne;
    User.findOne = (q) => ({ select: async () => (q.email === "x@example.com" ? disabled : null) });
    try {
      const auth = require("../Src/services/auth.service");
      await assert.rejects(auth.loginUser({ email: "x@example.com", password: "pw-123456" }), (e) => e.statusCode === 403);
      await assert.rejects(auth.loginUser({ email: "nobody@example.com", password: "pw" }), (e) => e.statusCode === 401 && e.message === "Invalid email or password");
      await assert.rejects(auth.loginUser({ email: "x@example.com", password: "wrong" }), (e) => e.statusCode === 401 && e.message === "Invalid email or password");
    } finally {
      User.findOne = original;
    }
  });

  test("signup access code: wrong, missing or non-string codes are rejected", async () => {
    const auth = require("../Src/services/auth.service");
    for (const accessCode of ["wrong", "", undefined, ["correct-code"], { a: 1 }]) {
      await assert.rejects(auth.signupUser({ name: "N", email: "n@example.com", password: "pw-123456", accessCode }), (e) => e.statusCode === 400);
    }
  });

  test("CORS: arbitrary *.onrender.com origins are no longer trusted; listed origins are", async () => {
    const evil = await request("GET", "/health", { headers: { origin: "https://evil-app.onrender.com" } });
    assert.equal(evil.headers["access-control-allow-origin"], undefined);
    const ok = await request("GET", "/health", { headers: { origin: "https://vytalismedia.com" } });
    assert.equal(ok.headers["access-control-allow-origin"], "https://vytalismedia.com");
    assert.equal(ok.headers["access-control-allow-credentials"], "true");
    const dev = await request("GET", "/health", { headers: { origin: "http://localhost:5173" } });
    assert.equal(dev.headers["access-control-allow-origin"], undefined, "localhost is not trusted in production");
  });

  test("security headers are set, X-Powered-By is removed and API responses are not cacheable", async () => {
    const r = await request("GET", "/health");
    assert.equal(r.headers["x-content-type-options"], "nosniff");
    assert.equal(r.headers["x-frame-options"], "DENY");
    assert.equal(r.headers["referrer-policy"], "strict-origin-when-cross-origin");
    assert.ok(r.headers["content-security-policy-report-only"].includes("frame-ancestors 'none'"));
    assert.equal(r.headers["x-powered-by"], undefined);
    assert.equal(r.headers["cache-control"], "no-store");
  });

  test("5xx responses do not expose internal messages; malformed ids are 400", () => {
    const errorHandler = require("../Src/middleware/error.middleware");
    const res = () => {
      const r = { statusCode: null, body: null };
      r.status = (s) => ((r.statusCode = s), r);
      r.json = (b) => ((r.body = b), r);
      return r;
    };
    const r1 = res();
    errorHandler(new Error("connect ECONNREFUSED 10.0.0.5:27017 user=admin"), { method: "GET", originalUrl: "/api/x", id: "req-12345678" }, r1, () => {});
    assert.equal(r1.statusCode, 500);
    assert.ok(!r1.body.message.includes("ECONNREFUSED"));
    assert.deepEqual(r1.body.errors, { requestId: "req-12345678" });
    assert.deepEqual(Object.keys(r1.body).sort(), ["data", "errors", "message", "meta", "success"]);

    const exposed = Object.assign(new Error("Sign-in service is temporarily unavailable."), { statusCode: 503, expose: true });
    const r2 = res();
    errorHandler(exposed, { method: "GET", originalUrl: "/api/x" }, r2, () => {});
    assert.equal(r2.body.message, "Sign-in service is temporarily unavailable.");

    const cast = Object.assign(new Error('Cast to ObjectId failed for value "zzz"'), { name: "CastError" });
    const r3 = res();
    errorHandler(cast, { method: "GET", originalUrl: "/api/x" }, r3, () => {});
    assert.equal(r3.statusCode, 400);
  });

  test("repeated / nested query keys no longer crash list endpoints", async () => {
    const r = await request("GET", "/attribution/orders?dateFrom=2026-10-01&dateTo=2026-10-02&search=a&search=b&channel[x]=1", { user: clientA });
    assert.equal(r.status, 200);
    const { queryString } = require("../Src/utils/query-input.util");
    assert.equal(queryString(["a", "b"]), "a");
    assert.equal(queryString({ $gt: "" }), "");
    assert.equal(queryString("x".repeat(500), 100).length, 100);
  });

  test("logs never contain API keys, tokens, passwords or full e-mail addresses", () => {
    const { redactString, redactValue } = require("../Src/utils/logger.util");
    const line = redactString(
      "GET https://connectors.windsor.ai/facebook?api_key=SECRET123&fields=a Bearer abc.def.ghi eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEifQ.abcdefghij user jane.doe@example.com"
    );
    assert.ok(!line.includes("SECRET123"));
    assert.ok(!line.includes("eyJhbGciOiJIUzI1NiJ9"));
    assert.ok(!line.includes("jane.doe@"));
    assert.ok(line.includes("j***@example.com"));
    const obj = redactValue({ password: "p", nested: { refreshToken: "t", accessCode: "c", name: "ok" } });
    assert.deepEqual(obj, { password: "[REDACTED]", nested: { refreshToken: "[REDACTED]", accessCode: "[REDACTED]", name: "ok" } });
  });
});

// ---------------------------------------------------------------------------------------------
describe("P4.5 observability", () => {
  test("request ids: a well-formed incoming id is echoed, an invalid one is replaced", async () => {
    const a = await request("GET", "/health", { headers: { "x-request-id": "req_abcdef123456" } });
    assert.equal(a.headers["x-request-id"], "req_abcdef123456");
    const b = await request("GET", "/health", { headers: { "x-request-id": "bad id <script>" } });
    assert.match(b.headers["x-request-id"], /^[0-9a-f-]{36}$/);
  });

  test("route timings, status counters, cache and Windsor metrics are recorded; metrics are root-admin only", async () => {
    await request("GET", "/meta/analytics/overview?dateFrom=2026-09-01&dateTo=2026-09-02", { user: clientA });
    const denied = await request("GET", "/admin/system/metrics", { user: member });
    assert.equal(denied.status, 403);
    const r = await request("GET", "/admin/system/metrics", { user: rootAdmin });
    assert.equal(r.status, 200);
    const snap = r.body.data;
    assert.ok(snap.timings["http GET /api/meta/analytics/:endpoint"].count >= 1);
    assert.ok(snap.counters["cache.miss"] >= 1);
    assert.ok(snap.counters["http.status.2xx"] >= 1);
    assert.ok(snap.counters["http.status.4xx"] >= 1, "the 403 above");
    assert.ok(typeof snap.memory.rssMb === "number");
    assert.equal(snap.redis.ready, true);
  });

  test("Windsor calls are timed and counted; timeouts return a safe 504 without the request URL", async () => {
    const axios = require("axios");
    const originalGet = axios.get;
    try {
      axios.get = async () => ({ data: { data: [{ spend: 1 }] } });
      const rows = await realWindsorFetch({ connector: "facebook", fields: ["spend"], datePreset: "last_7d", filters: [] });
      assert.equal(rows.length, 1);
      assert.ok(metrics.getTiming("windsor facebook").count >= 1);

      const before = metrics.getCounter("windsor.timeouts");
      axios.get = async () => {
        const e = new Error("timeout of 15000ms exceeded");
        e.code = "ECONNABORTED";
        throw e;
      };
      await assert.rejects(
        realWindsorFetch({ connector: "facebook", fields: ["spend"], datePreset: "last_7d", filters: [] }),
        (e) => e.statusCode === 504 && e.expose === true && !/api_key|windsor\.ai/i.test(e.message)
      );
      assert.equal(metrics.getCounter("windsor.timeouts"), before + 1);
    } finally {
      axios.get = originalGet;
    }
  });

  test("readiness reports 503 while MongoDB is not connected; liveness stays 200", async () => {
    const ready = await request("GET", "/health/ready");
    assert.equal(ready.status, 503);
    assert.equal(ready.body.data.dependencies.mongodb, "down");
    const live = await request("GET", "/health");
    assert.equal(live.status, 200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("P4.3 MongoDB indexes", () => {
  test("no single-field index duplicates the leading field of a compound index", () => {
    for (const name of ["user.model", "organization.model", "admin-assignment.model"]) {
      const Model = require(`../Src/models/${name}`);
      const indexes = Model.schema.indexes().map(([fields]) => Object.keys(fields));
      const compoundLeads = new Set(indexes.filter((f) => f.length > 1).map((f) => f[0]));
      const duplicates = indexes.filter((f) => f.length === 1 && compoundLeads.has(f[0]));
      assert.deepEqual(duplicates, [], `${name}: ${JSON.stringify(duplicates)}`);
    }
  });

  test("lookups used on every request keep an index (email unique, organisation owner, admin assignment)", () => {
    const has = (Model, lead) => Model.schema.indexes().some(([fields]) => Object.keys(fields)[0] === lead);
    const User = require("../Src/models/user.model");
    const Organization = require("../Src/models/organization.model");
    const AdminAssignment = require("../Src/models/admin-assignment.model");
    assert.ok(User.schema.path("email").options.unique);
    assert.ok(has(User, "organizationId") && has(User, "assignedClientId") && has(User, "role"));
    assert.ok(has(Organization, "ownerId"));
    assert.ok(has(AdminAssignment, "adminId") && has(AdminAssignment, "organizationId"));
  });
});
