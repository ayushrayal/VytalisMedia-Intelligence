import React, { useState, useMemo } from "react";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import TrendChart from "../../../components/charts/trend-chart.jsx";
import { dayKeyForShopifyRow } from "../utils/shopify-daily-series.js";

/**
 * Shopify Overview Trend Chart Component.
 * Interactive trend visualizer for Net Sales, Orders, and Quantity Sold over time.
 */
export const ShopifyOverviewChart = ({ overviewData = [], currency = null }) => {
  const [metricMode, setMetricMode] = useState("netSales"); // "netSales" | "orders" | "quantity"

  // Group and sort overview data by date
  const chartData = useMemo(() => {
    if (!Array.isArray(overviewData) || overviewData.length === 0) return [];

    const map = {};
    overviewData.forEach((row) => {
      // Bucket by the order's calendar day in the reporting timezone (was UTC, which shifted late-evening IST orders).
      const dateStr = dayKeyForShopifyRow(row) || "Unknown Date";

      if (!map[dateStr]) {
        map[dateStr] = {
          date: dateStr,
          netSales: 0,
          grossSales: 0,
          orders: 0,
          quantity: 0,
        };
      }

      map[dateStr].netSales += Number(row.order_net_sales || row.net_sales || 0);
      map[dateStr].grossSales += Number(row.order_gross_sales || row.gross_sales || 0);
      map[dateStr].orders += Number(row.order_count || row.order_total_count || 0);
      map[dateStr].quantity += Number(row.order_quantity || 0);
    });

    return Object.values(map).sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [overviewData]);

  if (chartData.length === 0) return null;

  const formatMetricVal = (val) => {
    if (metricMode === "netSales") return formatCurrency(val, currency || "INR");
    return formatNumber(val);
  };
  const label = MODES.find((m) => m.id === metricMode)?.label || "";

  return (
    <div className="vi-card">
      <div className="vi-card__head">
        <div>
          <h3 className="vi-card__title">Sales trend</h3>
          <p className="vi-card__subtitle">Daily {label.toLowerCase()} in the selected period</p>
        </div>
        <div className="vi-segmented" role="tablist" aria-label="Trend metric">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={metricMode === m.id}
              className={`vi-segmented__item${metricMode === m.id ? " is-active" : ""}`}
              onClick={() => setMetricMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <TrendChart
        type="bar"
        height={260}
        points={chartData.filter((d) => d.date !== "Unknown Date").map((d) => ({ label: d.date, value: d[metricMode] }))}
        formatValue={formatMetricVal}
        seriesLabel={label}
      />
    </div>
  );
};

const MODES = [
  { id: "netSales", label: "Net sales" },
  { id: "orders", label: "Orders" },
  { id: "quantity", label: "Units sold" },
];

export default ShopifyOverviewChart;
