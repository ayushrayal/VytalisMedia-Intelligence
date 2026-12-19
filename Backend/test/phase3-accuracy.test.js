/**
 * Phase 3 - analytics accuracy and business rules (deterministic fixtures; no database, no network, no live Windsor).
 *
 * Covers: Meta reach / frequency / CPM / unique outbound CTR aggregation, purchase definition and ROAS rule,
 * Shopify order counting with refund rows, revenue, AOV, cancelled / prepaid / COD classification, currency,
 * the reporting-timezone date contract, comparison periods, and attribution order counting.
 */
process.env.NODE_ENV = "production";
process.env.JWT_SECRET_TOKEN = "test-access-secret";
process.env.API_RATE_LIMIT_MAX = "100000";
process.env.REDIS_STARTUP_WAIT_MS = "2000";
delete process.env.REPORTING_TIMEZONE;

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const { FakeRedisServer } = require("./helpers/fake-redis-server");

const dates = require("../Src/utils/date-normalizer.util");
const compareCalc = require("../Src/utils/compare-calculator.util");
const shopifyFormulas = require("../Src/utils/formulas/shopify-formulas.util");
const metaFormulas = require("../Src/utils/formulas/meta-formulas.util");

// ------------------------------------------------------------------------------------------------
// Shared deterministic Shopify fixture (also used by the frontend cross-runtime test, same values)
// ------------------------------------------------------------------------------------------------
const SHOPIFY_ROWS = [
  // prepaid via gateway
  { order_id: "1", order_count: 1, order_gross_sales: 1000, order_total_discounts: 100, order_net_sales: 900, order_financial_status: "paid", order_payment_gateways: "Razorpay", order_currency: "INR" },
  // Cashfree is an online gateway: prepaid (the old inline rule matched "cash" -> COD)
  { order_id: "2", order_count: 1, order_gross_sales: 500, order_total_discounts: 0, order_net_sales: 500, order_financial_status: "paid", order_payment_gateways: "Cashfree", order_currency: "INR" },
  // COD via gateway, pending
  { order_id: "3", order_count: 1, order_gross_sales: 800, order_total_discounts: 50, order_net_sales: 750, order_financial_status: "pending", order_payment_gateways: "Cash on Delivery (COD)", order_currency: "INR" },
  // cancelled COD order: counted once, as cancelled
  { order_id: "4", order_count: 1, order_gross_sales: 400, order_total_discounts: 0, order_net_sales: 400, order_financial_status: "voided", order_payment_gateways: "cash_on_delivery", order_cancelled_at: "2026-11-02T10:00:00+05:30", order_currency: "INR" },
  // no gateway, partially refunded: unclassified
  { order_id: "5", order_count: 1, order_gross_sales: 300, order_total_discounts: 0, order_net_sales: 300, order_financial_status: "partially_refunded", order_currency: "INR" },
  // refund row for order 1 reported on the refund date: not an order, but returns reduce net sales
  { order_id: "1", order_count: 0, order_gross_sales: 0, order_total_discounts: 0, order_net_sales: -200, order_financial_status: "partially_refunded", order_currency: "INR" },
];

describe("Shopify business rules (backend canonical implementation)", () => {
  test("orders exclude refund rows; net sales include returns; AOV = (gross - discounts) / orders", () => {
    const t = shopifyFormulas.aggregateShopifyTotals(SHOPIFY_ROWS);
    assert.equal(t.orders, 5, "refund row is not an order (previously counted as 1 via `order_count || 1`)");
    assert.equal(t.grossSales, 3000);
    assert.equal(t.discounts, 150);
    assert.equal(t.netSales, 2650, "2850 placed net sales - 200 returned");
    assert.equal(t.aov, (3000 - 150) / 5, "Shopify AOV excludes post-order adjustments");
  });

  test("a missing order_count counts the row as one order (legacy datasets); zero is respected", () => {
    assert.equal(shopifyFormulas.getShopifyRowOrderCount({}), 1);
    assert.equal(shopifyFormulas.getShopifyRowOrderCount({ order_count: 0 }), 0);
    assert.equal(shopifyFormulas.getShopifyRowOrderCount({ order_count: "1" }), 1);
  });

  test("payment classification: gateway first, financial-status fallback", () => {
    const c = shopifyFormulas.classifyShopifyPaymentType;
    assert.equal(c({ order_payment_gateways: "Cash on Delivery (COD)" }), "COD");
    assert.equal(c({ order_payment_gateways: "cash_on_delivery" }), "COD");
    assert.equal(c({ order_payment_gateways: "Cashfree" }), "PREPAID");
    assert.equal(c({ order_payment_gateways: "shopify_payments, gift_card" }), "PREPAID");
    assert.equal(c({ order_payment_gateways: "manual", order_financial_status: "pending" }), "COD", "manual falls back to status");
    assert.equal(c({ order_financial_status: "paid" }), "PREPAID");
    assert.equal(c({ order_financial_status: "authorized" }), "UNCLASSIFIED");
  });

  test("breakdown: a cancelled order is counted once; buckets add up to the order count", () => {
    const b = shopifyFormulas.aggregateShopifyOrderBreakdown(SHOPIFY_ROWS);
    assert.equal(b.orders, 5);
    assert.equal(b.prepaidCount, 2);
    assert.equal(b.prepaidValue, 900 + 500);
    assert.equal(b.codCount, 1);
    assert.equal(b.codValue, 750);
    assert.equal(b.cancelledCount, 1);
    assert.equal(b.cancelledValue, 400);
    assert.equal(b.unclassifiedCount, 1);
    assert.equal(b.prepaidCount + b.codCount + b.cancelledCount + b.unclassifiedCount, b.orders);
    assert.equal(b.codCancelledCount, 1);
    assert.equal(b.codOrdersIncludingCancelled, 2, "COD cancellation rate denominator includes the cancelled COD order");
  });

  test("currency is read from the rows and never mixed", () => {
    assert.deepEqual(shopifyFormulas.resolveShopifyCurrency(SHOPIFY_ROWS), { currency: "INR", mixed: false });
    assert.deepEqual(shopifyFormulas.resolveShopifyCurrency([{ order_currency: "usd" }]), { currency: "USD", mixed: false });
    assert.deepEqual(shopifyFormulas.resolveShopifyCurrency([{ order_currency: "INR" }, { order_currency: "USD" }]), { currency: null, mixed: true });
    assert.deepEqual(shopifyFormulas.resolveShopifyCurrency([{}]), { currency: null, mixed: false });
  });

  test("cohorts ignore refund rows that share an order id (the order's own row is used)", () => {
    const cohortCalc = require("../Src/utils/shopify-cohort-calculator.util");
    const r = cohortCalc.calculateShopifyCohorts({
      ordersData: [
        { order_id: "9", order_count: 0, order_created_at: "2026-10-20T10:00:00+05:30", order_customer_id: "c1", order_net_sales: -100 },
        { order_id: "9", order_count: 1, order_created_at: "2026-10-01T10:00:00+05:30", order_customer_id: "c1", order_net_sales: 500 },
        { order_id: "10", order_count: 1, order_created_at: "2026-10-01T12:00:00+05:30", order_customer_id: "c2", order_net_sales: 300 },
      ],
      periodType: "monthly",
      retentionWindow: "30d",
    });
    assert.equal(r.cohorts[0].cohortSize, 2);
    assert.equal(r.cohorts[0].m0Revenue, 800, "previously the refund row (-100) could replace the order (500)");
  });

  test("AOV formula: legacy net_sales input still accepted; zero orders -> unavailable", () => {
    const { calculateShopifyAov } = shopifyFormulas;
    assert.equal(calculateShopifyAov({ gross_sales: 1100, discounts: 100, orders_count: 10 }).value, 100);
    assert.equal(calculateShopifyAov({ net_sales: 5000, orders_count: 100 }).value, 50);
    assert.equal(calculateShopifyAov({ gross_sales: 100, orders_count: 0 }).value, null);
  });
});

describe("Meta metric rules", () => {
  const adapter = require("../Src/adapters/facebook.adapter");

  test("period totals: Meta's period reach / frequency / unique outbound CTR are used as-is", () => {
    const t = adapter.summarizePeriodRows([
      { spend: 300, impressions: 9000, clicks: 90, reach: 4000, frequency: 2.25, unique_outbound_clicks_outbound_click: 120, unique_outbound_clicks_ctr_outbound_click: 3, currency: "USD" },
    ]);
    assert.equal(t.reach, 4000);
    assert.equal(t.frequency, 2.25);
    assert.equal(t.unique_outbound_ctr, 3);
    assert.equal(t.currency, "USD");
  });

  test("period totals: missing frequency / unique CTR are derived from the same period's totals", () => {
    const t = adapter.summarizePeriodRows([{ impressions: 9000, reach: 4000, unique_outbound_clicks_outbound_click: 100 }]);
    assert.equal(t.frequency, 9000 / 4000);
    assert.equal(t.unique_outbound_ctr, (100 / 4000) * 100);
  });

  test("period totals: several rows -> additive fields summed, reach left unknown (never summed)", () => {
    const t = adapter.summarizePeriodRows([
      { spend: 10, impressions: 100, reach: 80 },
      { spend: 20, impressions: 200, reach: 90 },
    ]);
    assert.equal(t.spend, 30);
    assert.equal(t.impressions, 300);
    assert.equal(t.reach, null);
    assert.equal(t.frequency, null);
  });

  test("unique outbound CTR formula = unique outbound clicks / reach x 100", () => {
    assert.equal(metaFormulas.calculateMetaUniqueOutboundCtr({ unique_outbound_clicks: 50, reach: 1000 }).value, 5);
    assert.equal(metaFormulas.calculateMetaUniqueOutboundCtr({ unique_outbound_clicks: 50, reach: 0 }).value, null);
  });

  test("creative period values are attached per ad", () => {
    const rows = adapter.attachCreativePeriodTotals(
      [{ ad_id: "a1", date: "2026-11-01", reach: 50 }, { ad_id: "a1", date: "2026-11-02", reach: 60 }, { ad_id: "a2", reach: 5 }],
      new Map([["a1", { reach: 90, frequency: 1.5, unique_outbound_clicks: 9, unique_outbound_ctr: 10 }]])
    );
    assert.equal(rows[0].period_reach, 90);
    assert.equal(rows[1].period_frequency, 1.5);
    assert.equal(rows[2].period_reach, undefined);
    assert.equal(rows[0].reach, 50, "daily values are unchanged");
  });
});

describe("date contract (reporting timezone, calendar arithmetic)", () => {
  test("calendar shifts cross month / year / leap day boundaries", () => {
    assert.equal(dates.shiftDateString("2026-03-01", -1), "2026-02-28");
    assert.equal(dates.shiftDateString("2024-03-01", -1), "2024-02-29");
    assert.equal(dates.shiftDateString("2026-12-31", 1), "2027-01-01");
    assert.equal(dates.countDaysInclusive("2026-11-01", "2026-11-07"), 7);
  });

  test("DST change does not move a day boundary", () => {
    // Europe/London switched to BST on 2026-03-29
    assert.equal(dates.shiftDateString("2026-03-29", 1), "2026-03-30");
    assert.equal(dates.getLocalDateString(new Date("2026-03-29T23:30:00Z"), "Europe/London"), "2026-03-30");
  });

  test("the reporting timezone defaults to Asia/Kolkata and decides 'today'", () => {
    assert.equal(dates.getReportingTimezone(), "Asia/Kolkata");
    // 19:00 UTC on 18 Dec = 00:30 IST on 19 Dec
    assert.equal(dates.getLocalDateString(new Date("2026-12-18T19:00:00Z")), "2026-12-19");
    process.env.REPORTING_TIMEZONE = "Not/AZone";
    assert.equal(dates.getReportingTimezone(), "Asia/Kolkata", "invalid value falls back to the default");
    process.env.REPORTING_TIMEZONE = "America/New_York";
    assert.equal(dates.getReportingTimezone(), "America/New_York");
    delete process.env.REPORTING_TIMEZONE;
  });

  test("today / yesterday / this_month resolve to explicit dates; explicit ranges win over presets", () => {
    const today = dates.getLocalDateString(new Date());
    const t = dates.normalizeDateParams({ datePreset: "today" });
    assert.deepEqual([t.dateFrom, t.dateTo], [today, today]);
    const y = dates.normalizeDateParams({ datePreset: "yesterday" });
    assert.equal(y.dateFrom, dates.shiftDateString(today, -1));
    const m = dates.normalizeDateParams({ datePreset: "this_month" });
    assert.deepEqual([m.dateFrom, m.dateTo], [`${today.slice(0, 7)}-01`, today]);
    const e = dates.normalizeDateParams({ datePreset: "last_7d", dateFrom: "2026-11-07", dateTo: "2026-11-01" });
    assert.deepEqual([e.datePreset, e.dateFrom, e.dateTo], [null, "2026-11-01", "2026-11-07"]);
    const p = dates.normalizeDateParams({ datePreset: "last_30d" });
    assert.deepEqual([p.datePreset, p.dateFrom, p.dateTo], ["last_30d", null, null], "rolling presets go to Windsor unchanged");
  });
});

describe("comparison periods", () => {
  const now = new Date("2026-12-18T19:00:00Z"); // 19 Dec 00:30 IST (still 18 Dec in UTC)

  test("last_7d uses the reporting-timezone calendar (not the UTC server clock)", () => {
    const r = compareCalc.buildPresetDateRanges("last_7d", { now });
    assert.deepEqual(r, { dateFrom1: "2026-12-12", dateTo1: "2026-12-18", dateFrom2: "2026-12-05", dateTo2: "2026-12-11" });
  });

  test("any last_Nd preset is supported; unsupported presets are rejected instead of silently using 7 days", () => {
    const r = compareCalc.buildPresetDateRanges("last_90d", { now });
    assert.equal(dates.countDaysInclusive(r.dateFrom1, r.dateTo1), 90);
    assert.equal(dates.countDaysInclusive(r.dateFrom2, r.dateTo2), 90);
    assert.equal(r.dateTo2, dates.shiftDateString(r.dateFrom1, -1));
    assert.throws(() => compareCalc.buildPresetDateRanges("last_year", { now }), (e) => e.statusCode === 400);
  });

  test("this_month: same days of the previous month, or the preceding period when that would overlap", () => {
    const mid = compareCalc.buildPresetDateRanges("this_month", { now: new Date("2026-08-20T06:00:00Z") });
    assert.deepEqual(mid, { dateFrom1: "2026-08-01", dateTo1: "2026-08-20", dateFrom2: "2026-07-01", dateTo2: "2026-07-20" });
    const end = compareCalc.buildPresetDateRanges("this_month", { now: new Date("2026-03-31T06:00:00Z") });
    assert.deepEqual(end, { dateFrom1: "2026-03-01", dateTo1: "2026-03-31", dateFrom2: "2026-01-29", dateTo2: "2026-02-28" });
  });

  test("a single range (Today / Yesterday / Custom) is compared with the equal-length period before it", () => {
    const r = compareCalc.resolveComparisonPeriods({ dateFrom: "2026-11-10", dateTo: "2026-11-16" });
    assert.deepEqual(r, { pAFrom: "2026-11-10", pATo: "2026-11-16", pBFrom: "2026-11-03", pBTo: "2026-11-09", periodAPreset: null });
    const day = compareCalc.resolveComparisonPeriods({ dateFrom: "2026-11-01", dateTo: "2026-11-01" });
    assert.deepEqual([day.pBFrom, day.pBTo], ["2026-10-31", "2026-10-31"]);
  });

  test("explicit periods of different length are rejected", () => {
    assert.throws(
      () => compareCalc.resolveComparisonPeriods({ dateFrom1: "2026-11-01", dateTo1: "2026-11-07", dateFrom2: "2026-10-01", dateTo2: "2026-10-03" }),
      (e) => e.statusCode === 400
    );
  });
});

// ------------------------------------------------------------------------------------------------
// HTTP: real services over the in-process Redis server with a stubbed Windsor provider
// ------------------------------------------------------------------------------------------------
const fake = new FakeRedisServer();
let cacheUtil, app, server;
const ACCOUNT = "1111111111";
const DAYS = ["2026-11-01", "2026-11-02", "2026-11-03"];

// Daily rows: each day reaches 1000 people (overlapping audiences), last day's CPM deliberately unrepresentative.
const DAILY = DAYS.map((date, i) => ({
  date, currency: "USD", spend: 100, impressions: 2000 * (i + 1), clicks: 20, reach: 1000, frequency: 2 * (i + 1),
  cpm: i === 2 ? 999 : 50, unique_outbound_clicks_ctr_outbound_click: 9 * (i + 1),
  actions_omni_purchase: 2, action_values_omni_purchase: 300,
}));
// Period row (no date dimension): 1800 distinct people over the three days.
const PERIOD = { currency: "USD", spend: 300, impressions: 12000, clicks: 60, reach: 1800, frequency: 12000 / 1800, unique_outbound_clicks_outbound_click: 90, unique_outbound_clicks_ctr_outbound_click: 5 };

const SHOPIFY_ATTRIBUTION = [
  { account_name: "a.myshopify.com", order_id: "o1", order_count: 1, order_created_at: "2026-11-01T22:30:00Z", order_gross_sales: 1000, order_net_sales: 1000, order_financial_status: "paid", order_currency: "INR", order_custom_attributes: "[]" },
  { account_name: "a.myshopify.com", order_id: "o2", order_count: 1, order_created_at: "2026-11-02T10:00:00+05:30", order_gross_sales: 0, order_total_price: 50, order_net_sales: 0, order_financial_status: "paid", order_currency: "INR", order_custom_attributes: "[]" },
  { account_name: "a.myshopify.com", order_id: "o1", order_count: 0, order_created_at: "2026-11-03T10:00:00+05:30", order_gross_sales: 0, order_net_sales: -400, order_financial_status: "partially_refunded", order_currency: "INR", order_custom_attributes: "[]" },
];

const fakeFetchData = async ({ connector, fields }) => {
  if (connector === "shopify") return SHOPIFY_ATTRIBUTION.map((r) => ({ ...r }));
  const f = new Set(fields);
  if (f.has("date")) return DAILY.map((r) => ({ ...r }));
  return [{ ...PERIOD }];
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

let client;
before(async () => {
  await fake.start();
  process.env.REDIS_URI = fake.url;
  cacheUtil = require("../Src/utils/cache.util");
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

  const orgId = new mongoose.Types.ObjectId();
  const perms = ["meta.view", "meta.overview", "meta.compare", "attribution.view", "shopify.view"].map((key) => ({ key, allowed: true }));
  client = new User({ name: "C", email: "p3@example.com", password: "x", role: "client", organizationId: orgId, assignedPermissions: perms,
    integrations: { meta: [{ accountId: ACCOUNT, accountName: "A" }], shopify: [{ accountName: "a.myshopify.com", shopName: "A" }] },
    preferences: { activeMetaAccount: ACCOUNT, activeShopifyAccount: "a.myshopify.com" } });
  client.isNew = false;
  client.lastActiveAt = new Date();
  users[client._id] = client;
  orgs[orgId] = { _id: orgId, ownerId: client._id, status: "active" };

  app = require("../Src/app");
  await cacheUtil.connect();
  server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
});

after(async () => {
  await new Promise((r) => server.close(r));
  await cacheUtil.disconnect();
  await fake.stop();
});

describe("Meta overview and comparison (HTTP)", () => {
  const range = "dateFrom=2026-11-01&dateTo=2026-11-03";

  test("overview keeps the daily rows and adds period-level reach / frequency / unique outbound CTR", async () => {
    const res = await get(`/meta/analytics/overview?${range}`, client);
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.length, 3, "daily rows unchanged (API contract)");
    const pt = res.body.meta.periodTotals;
    assert.equal(pt.reach, 1800, "not 3000 (sum of days) and not 1000 (largest day)");
    assert.equal(pt.frequency, 12000 / 1800);
    assert.equal(pt.unique_outbound_ctr, 5, "period value, not the last day's 27");
    assert.equal(pt.currency, "USD");
  });

  test("comparison: reach / frequency from period totals, CPM from summed spend and impressions", async () => {
    const res = await get(`/meta/compare?${range}`, client);
    assert.equal(res.status, 200);
    const d = res.body.data;
    assert.deepEqual(d.periodA, { dateFrom: "2026-11-01", dateTo: "2026-11-03" });
    assert.deepEqual(d.periodB, { dateFrom: "2026-10-29", dateTo: "2026-10-31" });
    assert.equal(d.metricsMap.reach.valueA, 1800);
    assert.equal(d.metricsMap.frequency.valueA, 12000 / 1800);
    assert.equal(d.metricsMap.cpm.valueA, (300 / 12000) * 1000, "not the last day's CPM (999)");
    assert.equal(d.metricsMap.unique_outbound_ctr.valueA, 5);
    assert.equal(d.metricsMap.purchase_roas.valueA, 900 / 300);
    assert.equal(d.metricsMap.cost_per_result.valueA, 300 / 6);
    assert.equal(d.currency, "USD");
  });
});

describe("Attribution (HTTP)", () => {
  test("refund rows reduce net revenue but are not orders; gross 0 is not replaced by total price", async () => {
    const res = await get("/attribution/overview?dateFrom=2026-11-01&dateTo=2026-11-03", client);
    assert.equal(res.status, 200);
    const o = res.body.data.overall;
    assert.equal(o.totalOrders, 2, "previously 3 (every row counted)");
    assert.equal(o.netRevenue, 600, "1000 + 0 - 400 returned");
    assert.equal(o.grossRevenue, 1000, "order o2 has gross sales 0 (total price 50 includes tax/shipping)");
    assert.equal(o.currency, "INR");
    const days = res.body.data.daily.map((d) => d.date);
    assert.equal(days[0], "2026-11-02", "22:30 UTC on 1 Nov is 2 Nov in the reporting timezone (IST)");
  });

  test("the order list shows placed orders only", async () => {
    const res = await get("/attribution/orders?dateFrom=2026-11-01&dateTo=2026-11-03", client);
    assert.equal(res.status, 200);
    assert.equal(res.body.meta.pagination.totalItems, 2);
  });
});
