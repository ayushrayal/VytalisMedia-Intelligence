import { test } from "node:test";
import assert from "node:assert/strict";
import { buildShopifyDailySeries, dayKeyForShopifyRow } from "./shopify-daily-series.js";
import { aggregateShopifyTotals } from "./shopify-metrics.js";
import { buildMetaDailySeries } from "../../meta/utils/meta-daily-series.js";

test("orders are bucketed by the reporting-timezone day (Asia/Kolkata), not UTC", () => {
  // 00:30 IST on 10 Dec is 19:00 UTC on 9 Dec.
  assert.equal(dayKeyForShopifyRow({ order_created_at: "2026-12-09T19:00:00Z" }), "2026-12-10");
  assert.equal(dayKeyForShopifyRow({ order_created_at: "2026-12-10T10:00:00+05:30" }), "2026-12-10");
  assert.equal(dayKeyForShopifyRow({ date: "2026-12-08" }), "2026-12-08");
  assert.equal(dayKeyForShopifyRow({}), null);
});

test("daily Shopify values add up exactly to the canonical period totals (refund rows included)", () => {
  const rows = [
    { order_created_at: "2026-12-09T19:00:00Z", order_gross_sales: 1000, order_total_discounts: 100, order_net_sales: 900, order_count: 1 },
    { order_created_at: "2026-12-10T12:00:00+05:30", order_gross_sales: 500, order_total_discounts: 0, order_net_sales: 500 },
    { order_created_at: "2026-12-11T09:00:00+05:30", order_gross_sales: 0, order_total_discounts: 0, order_net_sales: -300, order_count: 0 },
  ];
  const daily = buildShopifyDailySeries(rows);
  assert.deepEqual(daily.map((d) => d.date), ["2026-12-10", "2026-12-11"]);
  const total = aggregateShopifyTotals(rows);
  assert.equal(daily.reduce((s, d) => s + d.netSales, 0), total.netSales);
  assert.equal(daily.reduce((s, d) => s + d.orders, 0), total.orders);
  assert.equal(daily[1].orders, 0, "a refund row is not an order");
});

test("Meta daily series sums rows per date, sorts by date and reads the omni purchase fields", () => {
  const daily = buildMetaDailySeries([
    { date: "2026-12-02", spend: 10, actions_omni_purchase: 1, action_values_omni_purchase: 50 },
    { date: "2026-12-01", spend: 5, purchases: 2, purchase_conversion_value: 80, impressions: 100 },
    { date: "2026-12-02", spend: 2.5 },
    { spend: 99 },
  ]);
  assert.deepEqual(daily.map((d) => d.date), ["2026-12-01", "2026-12-02"]);
  assert.equal(daily[1].spend, 12.5);
  assert.equal(daily[0].purchases, 2);
  assert.equal(daily[1].purchaseValue, 50);
});
