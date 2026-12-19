/**
 * Phase 5 - QA regression tests for the issues confirmed during production verification.
 * Deterministic: in-process Redis-protocol server, stubbed Windsor provider and stubbed Mongoose model calls.
 * No database, no network, no production data. (Real-Redis / real-browser checks live in the Phase 5 harness.)
 */
process.env.NODE_ENV = "production";
process.env.JWT_SECRET_TOKEN = "phase5-access-secret";
process.env.JWT_REFRESH_SECRET_TOKEN = "phase5-refresh-secret";
process.env.API_RATE_LIMIT_MAX = "100000";
process.env.REDIS_STARTUP_WAIT_MS = "2000";
process.env.LOG_FORMAT = "text";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const mongoose = require("mongoose");
const { FakeRedisServer } = require("./helpers/fake-redis-server");

const fake = new FakeRedisServer();
let cacheUtil, invalidation, app, server, logger;
const windsorCalls = [];
const users = {};
const orgs = {};
const ACCOUNT = "5555555555";
const ENVELOPE_KEYS = ["success", "message", "data", "meta", "errors"];

const fakeFetchData = async ({ connector, datePreset, dateFrom, dateTo }) => {
  windsorCalls.push({ connector, datePreset, dateFrom, dateTo });
  if (connector === "shopify") return [];
  return [{ spend: 10, impressions: 100, reach: 50, currency: "INR" }];
};

const request = (method, urlPath, { user, headers = {} } = {}) =>
  new Promise((resolve, reject) => {
    const { generateAccessToken } = require("../Src/utils/jwt.util");
    const h = { ...headers };
    if (user) h.cookie = `access_token=${generateAccessToken({ id: user._id })}`;
    const req = http.request({ host: "127.0.0.1", port: server.address().port, method, path: urlPath, headers: h }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        let body = d;
        try {
          body = JSON.parse(d);
        } catch {
          /* not JSON */
        }
        resolve({ status: res.statusCode, headers: res.headers, body });
      });
    });
    req.on("error", reject);
    req.end();
  });

const hasEnvelope = (body) => body && typeof body === "object" && ENVELOPE_KEYS.every((k) => k in body);

let client, memberMetaOnly, memberNoDashboard;

before(async () => {
  await fake.start();
  process.env.REDIS_URI = fake.url;
  cacheUtil = require("../Src/utils/cache.util");
  invalidation = require("../Src/utils/distributed-invalidation.util");
  logger = require("../Src/utils/logger.util");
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

  const { ALL_PERMISSION_KEYS } = require("../Src/config/permission-registry");
  const orgId = new mongoose.Types.ObjectId();
  client = new User({
    name: "C", email: "c5@example.com", password: "x", role: "client", status: "active", organizationId: orgId,
    assignedPermissions: ALL_PERMISSION_KEYS.map((key) => ({ key, allowed: true })),
    integrations: { meta: [{ accountId: ACCOUNT, accountName: "X" }], shopify: [{ accountName: "s5.myshopify.com", shopName: "S" }] },
    preferences: { activeMetaAccount: ACCOUNT, activeShopifyAccount: "s5.myshopify.com" },
  });
  client.isNew = false;
  client.lastActiveAt = new Date();
  users[client._id] = client;
  orgs[orgId] = { _id: orgId, ownerId: client._id, status: "active" };

  const deny = (keys) => ALL_PERMISSION_KEYS.map((key) => ({ key, allowed: !keys.some((k) => key === k || key.startsWith(`${k}.`)) }));
  const mkMember = (email, denied) => {
    const m = new User({ name: "M", email, password: "x", role: "member", status: "active", organizationId: orgId, assignedClientId: client._id, assignedPermissions: deny(denied) });
    m.isNew = false;
    m.lastActiveAt = new Date();
    users[m._id] = m;
    return m;
  };
  memberMetaOnly = mkMember("m5a@example.com", ["shopify", "attribution"]);
  memberNoDashboard = mkMember("m5b@example.com", ["dashboard"]);

  app = require("../Src/app");
  await cacheUtil.connect();
  await invalidation.startInvalidationListener();
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
});

after(async () => {
  await new Promise((r) => server.close(r));
  await invalidation.stopInvalidationListener();
  await cacheUtil.disconnect();
  await fake.stop();
});

describe("P5 API input handling", () => {
  test("a repeated date parameter is a 400 with the standard envelope on every analytics router (was 500)", async () => {
    const cases = [
      "/api/shopify/overview?date_preset=last_7d&date_preset=last_30d",
      "/api/shopify/cohorts?date_preset=last_7d&date_preset=last_30d",
      "/api/attribution/overview?datePreset=last_7d&datePreset=last_30d",
      "/api/meta/analytics/overview?dateFrom=2026-12-01&dateFrom=2026-12-02&dateTo=2026-12-05",
      "/api/meta/campaigns/c1/breakdowns?dateFrom=2026-12-01&dateTo=2026-12-05&dateTo=2026-12-06",
      "/api/dashboard/overview?datePreset=last_7d&datePreset=last_30d",
    ];
    for (const url of cases) {
      const r = await request("GET", url, { user: client });
      assert.equal(r.status, 400, url);
      assert.ok(hasEnvelope(r.body), url);
      assert.match(r.body.message, /must be supplied exactly once/, url);
    }
  });

  test("Meta date presets: app presets are accepted; invented or unbounded presets never reach Windsor", async () => {
    for (const preset of ["last_7d", "last_14d", "last_30d", "last_90d", "this_month", "last_year"]) {
      const r = await request("GET", `/api/meta/analytics/overview?datePreset=${preset}`, { user: client });
      assert.equal(r.status, 200, preset);
    }
    windsorCalls.length = 0;
    for (const preset of ["last_9999999d", "last_0d", "yesterday_and_tomorrow", "LAST_7D%20OR%201", "last_1126d"]) {
      const r = await request("GET", `/api/meta/analytics/campaigns?datePreset=${preset}`, { user: client });
      assert.equal(r.status, 400, preset);
      assert.ok(hasEnvelope(r.body));
      assert.match(r.body.message, /Unsupported datePreset/);
    }
    assert.equal(windsorCalls.length, 0, "rejected presets must not cause provider calls");
  });

  test("Meta custom ranges must be real calendar dates (as Shopify and Attribution already required)", async () => {
    const bad = await request("GET", "/api/meta/analytics/overview?dateFrom=2026-02-31&dateTo=2026-03-02", { user: client });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.message, "dateFrom must be a valid date in YYYY-MM-DD format");
    const ok = await request("GET", "/api/meta/analytics/overview?dateFrom=2026-02-27&dateTo=2026-03-02", { user: client });
    assert.equal(ok.status, 200);
  });

  test("Shopify / Attribution calendar validation is unchanged after moving the shared helper", async () => {
    const s = await request("GET", "/api/shopify/overview?date_from=2026-02-31&date_to=2026-03-02", { user: client });
    assert.equal(s.status, 400);
    assert.equal(s.body.message, "date_from must be a valid calendar date in YYYY-MM-DD format");
    const a = await request("GET", "/api/attribution/overview?dateFrom=2026-03-05&dateTo=2026-03-02", { user: client });
    assert.equal(a.status, 400);
    assert.equal(a.body.message, "dateFrom cannot be later than dateTo");
  });

  test("an unknown /api path answers 404 with the JSON envelope (was Express's HTML page)", async () => {
    const r = await request("GET", "/api/does-not-exist", { user: client });
    assert.equal(r.status, 404);
    assert.ok(hasEnvelope(r.body));
    assert.equal(r.body.success, false);
  });
});

describe("P5 /api/dashboard/overview permissions (was: no permission check at all)", () => {
  test("requires dashboard.view", async () => {
    const r = await request("GET", "/api/dashboard/overview?datePreset=last_7d", { user: memberNoDashboard });
    assert.equal(r.status, 403);
    assert.ok(hasEnvelope(r.body));
    assert.equal(r.body.errors.permissionKey, "dashboard.view");
  });

  test("each section needs its own permission: a Meta-only member gets no Shopify or Attribution data", async () => {
    const direct = await request("GET", "/api/shopify/overview?date_preset=last_7d", { user: memberMetaOnly });
    assert.equal(direct.status, 403, "precondition: the member cannot open Shopify directly");
    windsorCalls.length = 0;
    const r = await request("GET", "/api/dashboard/overview?datePreset=last_7d", { user: memberMetaOnly });
    assert.equal(r.status, 200);
    assert.ok(hasEnvelope(r.body));
    assert.equal(r.body.data.meta.status, "success");
    assert.equal(r.body.data.shopify.status, "forbidden");
    assert.deepEqual(r.body.data.shopify.data, []);
    assert.equal(r.body.data.attribution.status, "forbidden");
    assert.equal(r.body.data.attribution.data, null);
    assert.ok(windsorCalls.every((c) => c.connector === "facebook"), "no Shopify data is fetched for this member");
  });

  test("a client with every permission still receives all three sections", async () => {
    const r = await request("GET", "/api/dashboard/overview?datePreset=last_7d", { user: client });
    assert.equal(r.status, 200);
    for (const section of ["meta", "shopify", "attribution"]) assert.notEqual(r.body.data[section].status, "forbidden", section);
  });

  test("dates are validated like the Meta routes", async () => {
    for (const q of ["datePreset=last_9999999d", "datePreset=whatever", "dateFrom=2026-02-31&dateTo=2026-03-02", "datePreset=last_7d&dateFrom=2026-03-01&dateTo=2026-03-02", "dateFrom=2026-03-01"]) {
      const r = await request("GET", `/api/dashboard/overview?${q}`, { user: client });
      assert.equal(r.status, 400, q);
      assert.ok(hasEnvelope(r.body), q);
    }
  });
});

describe("P5 disabled user during an active session", () => {
  test("protected calls return 403 with errors.code ACCOUNT_DISABLED (envelope unchanged) so the client signs out", async () => {
    const { invalidateUserCache } = require("../Src/utils/user-cache.util");
    try {
      client.status = "disabled";
      invalidateUserCache(client._id);
      const r = await request("GET", "/api/auth/me", { user: client });
      assert.equal(r.status, 403);
      assert.ok(hasEnvelope(r.body));
      assert.equal(r.body.message, "Your account has been disabled.");
      assert.deepEqual(r.body.errors, { code: "ACCOUNT_DISABLED" });
    } finally {
      client.status = "active";
      invalidateUserCache(client._id);
    }
  });
});

describe("P5 security headers and static frontend caching", () => {
  test("the CSP allows the Google Fonts stylesheet and font files used by the app, in both modes", async () => {
    const r = await request("GET", "/api/health");
    const csp = r.headers["content-security-policy-report-only"];
    assert.match(csp, /style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/);
    assert.match(csp, /font-src 'self' data: https:\/\/fonts\.gstatic\.com/);
    assert.match(csp, /script-src 'self';/, "scripts stay same-origin only");
    process.env.CSP_ENFORCE = "true";
    try {
      const e = await request("GET", "/api/health");
      assert.equal(e.headers["content-security-policy"], csp);
    } finally {
      delete process.env.CSP_ENFORCE;
    }
  });

  const assetsDir = path.join(__dirname, "..", "Src", "public", "assets");
  const firstAsset = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).find((f) => f.endsWith(".js")) : null;

  test("hashed build files are cached immutably; index.html and SPA routes are revalidated", { skip: !firstAsset && "no built frontend in Src/public" }, async () => {
    const asset = await request("GET", `/assets/${firstAsset}`);
    assert.equal(asset.status, 200);
    assert.equal(asset.headers["cache-control"], "public, max-age=31536000, immutable");
    const index = await request("GET", "/");
    assert.equal(index.status, 200);
    assert.equal(index.headers["cache-control"], "no-cache");
    const spa = await request("GET", "/meta/overview");
    assert.equal(spa.status, 200);
    assert.match(spa.headers["content-type"], /text\/html/);
    assert.equal(spa.headers["cache-control"], "no-cache");
  });

  test("a missing hashed file is a 404, not the SPA page with status 200", async () => {
    const r = await request("GET", "/assets/index-doesnotexist.js");
    assert.equal(r.status, 404);
    assert.ok(!String(r.body).includes("<html"), "must not return index.html for a missing chunk");
  });

  test("API responses stay no-store", async () => {
    const r = await request("GET", "/api/health");
    assert.equal(r.headers["cache-control"], "no-store");
  });
});

describe("P5 logging", () => {
  test("the rate limiter no longer logs a per-request line with IP and URL unless RATE_LIMIT_DEBUG=true", async () => {
    const original = logger.info;
    const lines = [];
    logger.info = (msg, ...rest) => {
      lines.push(String(msg));
      return original.call(logger, msg, ...rest);
    };
    try {
      await request("GET", "/api/profile/kpi-preferences?search=jane.doe@example.com", { user: client });
      assert.equal(lines.filter((l) => l.includes("[RateLimiter Diagnostic]")).length, 0);
      process.env.RATE_LIMIT_DEBUG = "true";
      await request("GET", "/api/profile/kpi-preferences?search=jane.doe@example.com", { user: client });
      const diag = lines.filter((l) => l.includes("[RateLimiter Diagnostic]"));
      assert.ok(diag.length >= 1, "debug mode still available");
      assert.ok(diag.every((l) => !l.includes("127.0.0.1") && !l.includes("jane.doe")), "no IP address or query string");
    } finally {
      delete process.env.RATE_LIMIT_DEBUG;
      logger.info = original;
    }
  });
});
