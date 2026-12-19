/**
 * Phase 3: Shopify business rules in the browser, and cross-runtime consistency with the backend implementation.
 * Run with: node --test src/features/shopify/utils/shopify-metrics.test.js
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import * as fe from "./shopify-metrics.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// The backend lives next to the frontend in the repository (Backend/) and in the test copy (be/).
const backendCandidates = [
  path.resolve(here, "../../../../../Backend/Src/utils/formulas/shopify-formulas.util.js"),
  path.resolve(here, "../../../../../be/Src/utils/formulas/shopify-formulas.util.js"),
];
const backendPath = backendCandidates.find((p) => fs.existsSync(p));
const be = backendPath ? createRequire(import.meta.url)(backendPath) : null;

const ROWS = [
  { order_id: "1", order_count: 1, order_gross_sales: 1000, order_total_discounts: 100, order_net_sales: 900, order_financial_status: "paid", order_payment_gateways: "Razorpay", order_currency: "INR" },
  { order_id: "2", order_count: 1, order_gross_sales: 500, order_total_discounts: 0, order_net_sales: 500, order_financial_status: "paid", order_payment_gateways: "Cashfree", order_currency: "INR" },
  { order_id: "3", order_count: 1, order_gross_sales: 800, order_total_discounts: 50, order_net_sales: 750, order_financial_status: "pending", order_payment_gateways: "Cash on Delivery (COD)", order_currency: "INR" },
  { order_id: "4", order_count: 1, order_gross_sales: 400, order_total_discounts: 0, order_net_sales: 400, order_financial_status: "voided", order_payment_gateways: "cash_on_delivery", order_cancelled_at: "2026-11-02T10:00:00+05:30", order_currency: "INR" },
  { order_id: "5", order_count: 1, order_gross_sales: 300, order_total_discounts: 0, order_net_sales: 300, order_financial_status: "partially_refunded", order_currency: "INR" },
  { order_id: "1", order_count: 0, order_gross_sales: 0, order_total_discounts: 0, order_net_sales: -200, order_financial_status: "partially_refunded", order_currency: "INR" },
];

describe("Shopify totals and breakdown", () => {
  test("refund rows are not orders; AOV uses Shopify's definition", () => {
    const t = fe.aggregateShopifyTotals(ROWS);
    assert.deepEqual(t, { grossSales: 3000, netSales: 2650, discounts: 150, orders: 5, aov: 570 });
  });

  test("cancelled counted once; prepaid + COD + cancelled + unclassified = orders", () => {
    const b = fe.aggregateShopifyOrderBreakdown(ROWS);
    assert.equal(b.prepaidCount + b.codCount + b.cancelledCount + b.unclassifiedCount, b.orders);
    assert.deepEqual([b.prepaidCount, b.codCount, b.cancelledCount, b.unclassifiedCount], [2, 1, 1, 1]);
    assert.equal(b.cancelledValue, 400);
  });

  test("Cashfree is prepaid (the previous rule matched 'cash' as COD)", () => {
    assert.equal(fe.classifyShopifyPaymentType({ order_payment_gateways: "Cashfree" }), "PREPAID");
  });
});

describe("customers and products", () => {
  test("customers: 0 lifetime orders is neither single nor repeat; repeat rate over customers with orders", () => {
    const m = fe.computeShopifyCustomerMetrics([
      { customer_id: "a", customer_orders_count: 0, customer_total_spent: 0 },
      { customer_id: "b", customer_orders_count: 1, customer_total_spent: 100 },
      { customer_id: "c", customer_orders_count: 3, customer_total_spent: 900 },
      { customer_id: "d", customer_orders_count: 2, customer_total_spent: 400 },
    ]);
    assert.equal(m.totalCustomers, 4);
    assert.equal(m.singleOrderCustomers, 1, "previously 2 (0 orders defaulted to 1)");
    assert.equal(m.repeatCustomers, 2);
    assert.equal(m.repeatPurchaseRate, Number(((2 / 3) * 100).toFixed(1)));
    assert.equal(m.repeatLifetimeRevenue, 1300);
  });

  test("products: grouped by product id, distinct orders counted", () => {
    const list = fe.groupShopifyProductLineItems([
      { order_id: "1", line_item__product_id: "p1", line_item__name: "T-Shirt", line_item__quantity: 2, line_item__price: 100 },
      { order_id: "1", line_item__product_id: "p1", line_item__name: "T-Shirt", line_item__quantity: 1, line_item__price: 100 },
      { order_id: "2", line_item__product_id: "p2", line_item__name: "T-Shirt", line_item__quantity: 1, line_item__price: 300 },
      { order_id: "3", line_item__product_id: null, line_item__name: "Deleted product", line_item__quantity: 1, line_item__price: 50 },
    ]);
    assert.equal(list.length, 3, "two different products named 'T-Shirt' stay separate");
    const p1 = list.find((p) => p.productId === "p1");
    assert.deepEqual([p1.quantity, p1.value, p1.orderCount], [3, 300, 1], "one order, two line items");
    assert.ok(list.find((p) => p.key === "name:Deleted product"));
  });
});

describe("cross-runtime consistency (browser vs backend implementation)", () => {
  test("backend implementation is available", () => {
    assert.ok(be, `backend shopify-formulas.util.js not found in: ${backendCandidates.join(", ")}`);
  });

  test("totals, breakdown, classification and currency are identical", { skip: !be }, () => {
    assert.deepEqual(fe.aggregateShopifyTotals(ROWS), be.aggregateShopifyTotals(ROWS));
    assert.deepEqual(fe.aggregateShopifyOrderBreakdown(ROWS), be.aggregateShopifyOrderBreakdown(ROWS));
    for (const r of ROWS) {
      assert.equal(fe.classifyShopifyPaymentType(r), be.classifyShopifyPaymentType(r));
      assert.equal(fe.isShopifyOrderCancelled(r), be.isShopifyOrderCancelled(r));
      assert.equal(fe.getShopifyOrderValue(r), be.getShopifyOrderValue(r));
      assert.equal(fe.getShopifyRowOrderCount(r), be.getShopifyRowOrderCount(r));
    }
    assert.deepEqual(fe.resolveShopifyCurrency(ROWS), be.resolveShopifyCurrency(ROWS));
    const mixed = [{ order_currency: "INR" }, { order_currency: "USD" }];
    assert.deepEqual(fe.resolveShopifyCurrency(mixed), be.resolveShopifyCurrency(mixed));
  });
});
