/**
 * Phase 3: Meta totals, creative aggregation and the reporting-timezone date helpers.
 * Run with: node --test src/features/meta/utils/meta-metrics.test.js
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { computeMetaOverviewTotals, pickPercentageChange } from "./metaTotals.js";
import { aggregateCreativesData } from "./creativeAggregator.js";
import { getTodayISO, getYesterdayISO, shiftDateISO, getReportingDateISO } from "../../../utils/date.js";

const DAILY = [
  { date: "2026-11-01", spend: 100, impressions: 2000, clicks: 20, reach: 1000, cpm: 50, unique_outbound_clicks_ctr_outbound_click: 9, purchases: 2, purchase_conversion_value: 300, currency: "USD" },
  { date: "2026-11-02", spend: 100, impressions: 4000, clicks: 20, reach: 1000, cpm: 25, unique_outbound_clicks_ctr_outbound_click: 18, purchases: 2, purchase_conversion_value: 300, currency: "USD" },
  { date: "2026-11-03", spend: 100, impressions: 6000, clicks: 20, reach: 1000, cpm: 999, unique_outbound_clicks_ctr_outbound_click: 27, purchases: 2, purchase_conversion_value: 300, currency: "USD" },
];
const PERIOD = { reach: 1800, frequency: 12000 / 1800, unique_outbound_ctr: 5, currency: "USD" };

describe("Meta overview totals (Meta Overview and Business dashboard)", () => {
  test("reach / frequency / unique outbound CTR come from period totals; ratios from sums", () => {
    const t = computeMetaOverviewTotals(DAILY, PERIOD);
    assert.equal(t.reach, 1800, "not 3000 (Meta Overview sum) and not 1000 (dashboard max)");
    assert.equal(t.frequency, 12000 / 1800);
    assert.equal(t.uniqueOutboundCtr, 5, "not the last day's 27");
    assert.equal(t.cpm, (300 / 12000) * 1000, "not the last day's CPM (999)");
    assert.equal(t.ctr, (60 / 12000) * 100);
    assert.equal(t.cpc, 5);
    assert.equal(t.purchaseRoas, 3);
    assert.equal(t.costPerPurchase, 50);
    assert.equal(t.currency, "USD");
  });

  test("without period totals, people-based metrics are unavailable (never estimated)", () => {
    const t = computeMetaOverviewTotals(DAILY, null);
    assert.equal(t.reach, null);
    assert.equal(t.frequency, null);
    assert.equal(t.uniqueOutboundCtr, null);
    assert.equal(t.spend, 300);
  });

  test("zero denominators give null ratios, not 0 or Infinity", () => {
    const t = computeMetaOverviewTotals([{ spend: 0, impressions: 0, clicks: 0 }], null);
    assert.equal(t.cpm, null);
    assert.equal(t.ctr, null);
    assert.equal(t.purchaseRoas, null);
    assert.equal(t.costPerPurchase, null);
  });

  test("percentage change comes from the previous-period comparison", () => {
    assert.equal(pickPercentageChange({ spend: { percentageChange: 12.345 } }, "spend"), 12.3);
    assert.equal(pickPercentageChange({ spend: { percentageChange: null } }, "spend"), null);
    assert.equal(pickPercentageChange(null, "spend"), null);
  });
});

describe("creative aggregation (multi-day)", () => {
  const rows = [
    { ad_id: "a1", creative_id: "a1", date: "2026-11-01", spend: 10, impressions: 100, clicks: 5, reach: 80, purchases: 1, purchase_conversion_value: 0, unique_outbound_clicks_ctr_outbound_click: 4, period_reach: 150, period_frequency: 2, period_unique_outbound_ctr: 3 },
    { ad_id: "a1", creative_id: "a1", date: "2026-11-02", spend: 10, impressions: 200, clicks: 5, reach: 90, purchases: 0, purchase_conversion_value: 0, unique_outbound_clicks_ctr_outbound_click: 6, period_reach: 150, period_frequency: 2, period_unique_outbound_ctr: 3 },
  ];

  test("reach is the period-level value (not the 170 sum); frequency and unique CTR are period values", () => {
    const [c] = aggregateCreativesData(rows, false);
    assert.equal(c.reach, 150);
    assert.equal(c.frequency, 2);
    assert.equal(c.unique_outbound_clicks_ctr_outbound_click, 3, "previously the first day's 4");
    assert.equal(c.impressions, 300);
    assert.equal(c.cpm, (20 / 300) * 1000);
    assert.equal(c.purchase_roas, 0, "spend but no purchase value -> 0.00x");
  });

  test("without period values reach and frequency are unavailable, not summed", () => {
    const stripped = rows.map(({ period_reach, period_frequency, period_unique_outbound_ctr, ...r }) => r); // eslint-disable-line no-unused-vars
    const [c] = aggregateCreativesData(stripped, false);
    assert.equal(c.reach, null);
    assert.equal(c.frequency, null);
    assert.equal(c.unique_outbound_clicks_ctr_outbound_click, null);
  });

  test("single-day ranges keep the raw rows", () => {
    const out = aggregateCreativesData([rows[0]], true);
    assert.equal(out[0].reach, 80);
  });
});

describe("reporting-timezone dates", () => {
  test("today / yesterday follow Asia/Kolkata, not the browser clock", () => {
    const now = new Date("2026-12-18T19:00:00Z"); // 19 Dec 00:30 IST
    assert.equal(getTodayISO(now), "2026-12-19");
    assert.equal(getYesterdayISO(now), "2026-12-18");
    assert.equal(getReportingDateISO(new Date("2026-12-18T18:00:00Z")), "2026-12-18");
  });

  test("calendar shifts are DST-safe and cross month / year boundaries", () => {
    assert.equal(shiftDateISO("2026-03-01", -1), "2026-02-28");
    assert.equal(shiftDateISO("2026-12-31", 1), "2027-01-01");
    assert.equal(shiftDateISO("2026-03-29", 1), "2026-03-30");
  });
});
