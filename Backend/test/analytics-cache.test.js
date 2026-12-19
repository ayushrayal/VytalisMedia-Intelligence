/**
 * Phase 2 - P2.2 / P2.3 / P2.4: canonical cache keys, request coalescing, cache isolation,
 * Windsor request reduction and creative payload de-duplication.
 * Uses the in-process Redis-protocol test server and a stubbed Windsor provider. No database, no network.
 */
process.env.NODE_ENV = "production";
process.env.JWT_SECRET_TOKEN = "test-access-secret";
process.env.API_RATE_LIMIT_MAX = "100000";
process.env.REDIS_STARTUP_WAIT_MS = "2000";

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const { FakeRedisServer } = require("./helpers/fake-redis-server");

const fake = new FakeRedisServer();
let cacheUtil, analyticsCache, windsor, app, server, facebookAdapter;
const windsorCalls = [];

const ACCOUNT_A = "1111111111";
const ACCOUNT_B = "2222222222";
const SPEC = { video_data: { video_id: "v1", message: "m".repeat(500) } };
const DAYS = ["2026-11-01", "2026-11-02", "2026-11-03"];
const ADS = [
  { campaign_id: "c1", campaign: "C1", adset_id: "c1_s1", adset_name: "S1", ad_id: "c1_a1", ad_name: "A1" },
  { campaign_id: "c1", campaign: "C1", adset_id: "c1_s1", adset_name: "S1", ad_id: "c1_a2", ad_name: "A2" },
  { campaign_id: "c2", campaign: "C2", adset_id: "c2_s1", adset_name: "S2", ad_id: "c2_a1", ad_name: "A3" },
];
const m = { spend: 10, impressions: 100, reach: 80, clicks: 5, currency: "INR", actions_omni_purchase: 1, action_values_omni_purchase: 30 };

/** Filter-aware Windsor stub: returns account-specific synthetic rows. */
const fakeFetchData = async ({ connector, fields, filters, datePreset, dateFrom, dateTo }) => {
  windsorCalls.push({ connector, fields: [...fields], filters, range: datePreset || `${dateFrom}_${dateTo}` });
  const f = new Set(fields);
  const acct = (filters || []).find((x) => x[0] === "account_id" || x[0] === "account_name");
  const eq = (row) => (filters || []).filter((x) => x[0] !== "account_id" && x[0] !== "account_name").every(([k, , v]) => row[k] === undefined || String(row[k]) === String(v));
  if (connector === "shopify") {
    return [{ account_name: acct[2], order_id: "o1", order_created_at: "2026-11-01T10:00:00+05:30", order_net_sales: 100, order_gross_sales: 110, order_count: 1, order_financial_status: "paid", customer_id: "cu1" }];
  }
  const tag = acct && acct[2] === ACCOUNT_B ? "B" : "A";
  let rows;
  if (f.has("age")) rows = ADS.map((ad) => ({ ...ad, age: "25-34", ...m }));
  else if (f.has("ad_id")) rows = ADS.flatMap((ad) => DAYS.map((date) => ({ ...ad, date, video_id: null, object_story_spec: SPEC, ...m })));
  else if (f.has("adset_id")) rows = [{ ...ADS[0], ...m }, { ...ADS[2], ...m }];
  else if (f.has("campaign_id")) rows = [{ campaign_id: "c1", campaign: `C1-${tag}`, ...m }, { campaign_id: "c2", campaign: `C2-${tag}`, ...m }];
  else rows = DAYS.map((date) => ({ date, ...m, account_tag: tag }));
  return rows.filter(eq);
};

const makeClient = (account, orgId) => {
  const User = require("../Src/models/user.model");
  const perms = ["meta.view", "meta.overview", "meta.campaigns", "meta.adsets", "meta.creatives", "meta.compare", "shopify.view", "shopify.overview", "shopify.orders", "shopify.customers", "shopify.products", "shopify.location", "shopify.compare"].map((key) => ({ key, allowed: true }));
  const u = new User({ name: "C", email: `c${account}@example.com`, password: "x", role: "client", organizationId: orgId, assignedPermissions: perms,
    integrations: { meta: [{ accountId: ACCOUNT_A, accountName: "A" }, { accountId: ACCOUNT_B, accountName: "B" }], shopify: [{ accountName: "a.myshopify.com", shopName: "A" }] },
    preferences: { activeMetaAccount: account, activeShopifyAccount: "a.myshopify.com" } });
  u.isNew = false;
  u.lastActiveAt = new Date();
  return u;
};

const users = {};
const orgs = {};

const get = (path, user) =>
  new Promise((resolve, reject) => {
    const { generateAccessToken } = require("../Src/utils/jwt.util");
    http
      .get({ host: "127.0.0.1", port: server.address().port, path: `/api${path}`, headers: { cookie: `access_token=${generateAccessToken({ id: user._id })}` } }, (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(d) }));
      })
      .on("error", reject);
  });

const callsDuring = async (fn) => {
  const start = windsorCalls.length;
  const result = await fn();
  return { calls: windsorCalls.length - start, result };
};

before(async () => {
  await fake.start();
  process.env.REDIS_URI = fake.url;
  cacheUtil = require("../Src/utils/cache.util");
  analyticsCache = require("../Src/utils/analytics-cache.util");
  windsor = require("../Src/providers/windsor.provider");
  windsor.fetchData = fakeFetchData;
  facebookAdapter = require("../Src/adapters/facebook.adapter");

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

  app = require("../Src/app");
  await cacheUtil.connect();
  server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
});

after(async () => {
  await new Promise((r) => server.close(r));
  await cacheUtil.disconnect();
  await fake.stop();
});

describe("canonical cache keys", () => {
  test("include organisation, account, resource, canonical range and sorted params", () => {
    const key = analyticsCache.buildAnalyticsCacheKey({
      provider: "meta",
      organization: { _id: "org1" },
      integrationUser: { _id: "owner1" },
      account: " 123 ",
      resource: "campaign_breakdowns",
      rangeKey: "2026-11-01_2026-11-07",
      params: { id: "c1", breakdown: "age", empty: "" },
    });
    assert.equal(key, "v2:meta:org:org1:acct:123:campaign_breakdowns:2026-11-01_2026-11-07:breakdown=age:id=c1");
  });

  test("equivalent ranges produce the same key; presets are anchored to the account-timezone date", () => {
    const explicit = analyticsCache.canonicalRangeKey({ dateFrom: "2026-11-01", dateTo: "2026-11-07" });
    assert.equal(explicit, "2026-11-01_2026-11-07");
    const preset = analyticsCache.canonicalRangeKey({ datePreset: "last_7d", timezone: "Asia/Kolkata" });
    assert.match(preset, /^last_7d@\d{4}-\d{2}-\d{2}$/);
    assert.equal(analyticsCache.canonicalRangeKey({ datePreset: "last_7d", timezone: "Asia/Kolkata" }), preset);
  });

  test("different accounts or organisations never share a key", () => {
    const base = { provider: "meta", integrationUser: { _id: "u" }, resource: "overview", rangeKey: "r" };
    const k1 = analyticsCache.buildAnalyticsCacheKey({ ...base, organization: { _id: "o1" }, account: "A" });
    const k2 = analyticsCache.buildAnalyticsCacheKey({ ...base, organization: { _id: "o1" }, account: "B" });
    const k3 = analyticsCache.buildAnalyticsCacheKey({ ...base, organization: { _id: "o2" }, account: "A" });
    assert.equal(new Set([k1, k2, k3]).size, 3);
  });
});

describe("getOrFetch", () => {
  test("coalesces identical concurrent requests into one fetch", async () => {
    let fetches = 0;
    const fetcher = async () => {
      fetches++;
      await new Promise((r) => setTimeout(r, 30));
      return [1, 2, 3];
    };
    const key = `test:coalesce:${Date.now()}`;
    const results = await Promise.all([1, 2, 3, 4].map(() => analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher })));
    assert.equal(fetches, 1);
    results.forEach((r) => assert.deepEqual(r.data, [1, 2, 3]));
    const again = await analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher });
    assert.equal(again.meta.source, "redis");
    assert.equal(fetches, 1);
  });

  test("provider errors are not cached", async () => {
    const key = `test:error:${Date.now()}`;
    let n = 0;
    await assert.rejects(analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher: async () => { n++; throw new Error("windsor down"); } }));
    const ok = await analyticsCache.getOrFetch({ key, baseTtl: 60, fetcher: async () => { n++; return ["ok"]; } });
    assert.deepEqual(ok.data, ["ok"]);
    assert.equal(n, 2);
  });
});

describe("Windsor request reduction and isolation (HTTP, real services)", () => {
  let clientA;
  let clientB;
  beforeEach(() => {
    const orgA = new mongoose.Types.ObjectId();
    const orgB = new mongoose.Types.ObjectId();
    clientA = makeClient(ACCOUNT_A, orgA);
    clientB = makeClient(ACCOUNT_B, orgB);
    users[clientA._id] = clientA;
    users[clientB._id] = clientB;
    orgs[orgA] = { _id: orgA, ownerId: clientA._id, status: "active" };
    orgs[orgB] = { _id: orgB, ownerId: clientB._id, status: "active" };
  });

  test("campaign drawers reuse the cached account lists; later drawers cost zero Windsor calls", async () => {
    const range = "dateFrom=2026-11-01&dateTo=2026-11-03";
    await Promise.all(["campaigns", "adsets", "creatives"].map((e) => get(`/meta/analytics/${e}?${range}`, clientA)));
    const first = await callsDuring(() => get(`/meta/campaigns/c1/details?${range}`, clientA));
    assert.equal(first.result.status, 200);
    assert.equal(first.calls, 0, "lists already cached by the Campaigns/Ad Sets/Creatives pages");
    assert.equal(first.result.body.data.campaign.id, "c1");
    assert.equal(first.result.body.data.adSets.length, 1);
    assert.equal(first.result.body.data.creatives.every((c) => c.media_type === "VIDEO"), true, "media type resolved from the once-per-creative spec");
    const second = await callsDuring(() => get(`/meta/campaigns/c2/details?${range}`, clientA));
    assert.equal(second.calls, 0);
    const missing = await callsDuring(() => get(`/meta/campaigns/c9/details?${range}`, clientA));
    assert.equal(missing.result.status, 404);
    assert.equal(missing.calls, 0, "no whole-account fallback requests");
  });

  test("breakdowns are cache-first and always filtered by the active account", async () => {
    const range = "dateFrom=2026-11-04&dateTo=2026-11-05";
    const first = await callsDuring(() => get(`/meta/campaigns/c1/breakdowns?breakdown=age&${range}`, clientA));
    assert.equal(first.calls, 1, "only the breakdown query itself (no ownership pre-check)");
    const call = windsorCalls[windsorCalls.length - 1];
    assert.deepEqual(call.filters[0], ["account_id", "eq", ACCOUNT_A]);
    assert.deepEqual(call.filters[1], ["campaign_id", "eq", "c1"]);
    const again = await callsDuring(() => get(`/meta/campaigns/c1/breakdowns?breakdown=age&${range}`, clientA));
    assert.equal(again.calls, 0);
    assert.equal(again.result.body.meta.source, "redis");
  });

  test("Meta comparison reuses the current period already fetched with the preset", async () => {
    await get("/meta/analytics/overview?datePreset=last_14d", clientA);
    const cmp = await callsDuring(() => get("/meta/compare?datePreset=last_14d", clientA));
    assert.equal(cmp.result.status, 200);
    // Phase 3: each period = daily rows + one period-level totals request (reach / frequency / unique outbound CTR).
    // The current period (rows + totals) is reused from the overview; only the previous period is fetched.
    assert.equal(cmp.calls, 2, "only the previous period (rows + period totals) is fetched");
  });

  test("Shopify comparison reuses the page's current-period entries", async () => {
    await Promise.all(["overview", "orders", "customers"].map((e) => get(`/shopify/${e}?date_preset=last_30d`, clientA)));
    const cmp = await callsDuring(() => get("/shopify/compare?datePreset=last_30d", clientA));
    assert.equal(cmp.result.status, 200);
    assert.equal(cmp.calls, 3, "previous period only (overview, orders, customers)");
  });

  test("two organisations with different accounts never receive each other's cached data", async () => {
    const range = "dateFrom=2026-11-06&dateTo=2026-11-06";
    const a = await get(`/meta/analytics/campaigns?${range}`, clientA);
    const b = await get(`/meta/analytics/campaigns?${range}`, clientB);
    assert.equal(a.body.data[0].campaign, "C1-A");
    assert.equal(b.body.data[0].campaign, "C1-B");
  });

  test("switching the active account never serves the previous account's cache entry", async () => {
    const range = "dateFrom=2026-11-07&dateTo=2026-11-07";
    const before = await get(`/meta/analytics/campaigns?${range}`, clientA);
    assert.equal(before.body.data[0].campaign, "C1-A");
    clientA.preferences.activeMetaAccount = ACCOUNT_B;
    require("../Src/utils/user-cache.util").clearAllUserCaches();
    const afterSwitch = await get(`/meta/analytics/campaigns?${range}`, clientA);
    assert.equal(afterSwitch.body.data[0].campaign, "C1-B");
  });
});

describe("creative payload de-duplication", () => {
  test("object_story_spec is kept once per creative and restorable by key", () => {
    const rows = facebookAdapter.dedupeCreativeMetadata(
      ADS.flatMap((ad) => DAYS.map((date) => ({ ...ad, creative_id: ad.ad_id, date, object_story_spec: SPEC })))
    );
    const withSpec = rows.filter((r) => r.object_story_spec !== undefined);
    assert.equal(withSpec.length, ADS.length);
    assert.equal(new Set(withSpec.map((r) => r.creative_id)).size, ADS.length);
    assert.equal(rows.length, ADS.length * DAYS.length, "no rows removed");
    const before = JSON.stringify(ADS.flatMap((ad) => DAYS.map((date) => ({ ...ad, creative_id: ad.ad_id, date, object_story_spec: SPEC })))).length;
    assert.ok(JSON.stringify(rows).length < before * 0.6);
  });

  test("keeps a creative's spec on every row where it differs from the first row", () => {
    const rows = facebookAdapter.dedupeCreativeMetadata([
      { creative_id: "c1", date: "d1", object_story_spec: { a: 1 } },
      { creative_id: "c1", date: "d2", object_story_spec: { a: 1 } },
      { creative_id: "c1", date: "d3", object_story_spec: { a: 2 } },
    ]);
    assert.deepEqual(rows[0].object_story_spec, { a: 1 });
    assert.equal("object_story_spec" in rows[1], false);
    assert.deepEqual(rows[2].object_story_spec, { a: 2 });
  });
});
