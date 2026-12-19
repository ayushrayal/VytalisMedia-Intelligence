import { aggregateShopifyTotals } from "./shopify-metrics.js";
import { getReportingDateISO } from "../../../utils/date.js";

/**
 * Daily Shopify series for trend charts and KPI sparklines.
 * Rows are bucketed by the reporting-timezone calendar day (Phase 3 contract, same as the backend) and each day is
 * aggregated with the canonical aggregateShopifyTotals, so daily values add up exactly to the period totals.
 */
export const dayKeyForShopifyRow = (row) => {
  if (row?.order_created_at) {
    const d = new Date(row.order_created_at);
    if (!Number.isNaN(d.getTime())) return getReportingDateISO(d);
  }
  if (row?.date && /^\d{4}-\d{2}-\d{2}/.test(String(row.date))) return String(row.date).slice(0, 10);
  return null;
};

/** @returns {Array<{ date: string, netSales: number, grossSales: number, discounts: number, orders: number }>} */
export const buildShopifyDailySeries = (rows = []) => {
  const groups = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const key = dayKeyForShopifyRow(row);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, dayRows]) => {
      const t = aggregateShopifyTotals(dayRows);
      return { date, netSales: t.netSales, grossSales: t.grossSales, discounts: t.discounts, orders: t.orders };
    });
};
