import React, { useState } from "react";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import TrendChart from "../../../components/charts/trend-chart.jsx";

const MODES = [
  { id: "sales", label: "Sales value" },
  { id: "quantity", label: "Units sold" },
];

/** Daily product sales / units for the selected period (values from the existing product timeline). */
export const ShopifyProductTrendChart = ({ timeline = [], currency = null }) => {
  const [metricMode, setMetricMode] = useState("sales"); // "sales" | "quantity"

  if (!Array.isArray(timeline) || timeline.length === 0) {
    return null;
  }

  const fmt = (v) => (metricMode === "sales" ? formatCurrency(v, currency || "INR") : formatNumber(v));
  const label = MODES.find((m) => m.id === metricMode)?.label || "";

  return (
    <div className="vi-card">
      <div className="vi-card__head">
        <div>
          <h3 className="vi-card__title">Product sales trend</h3>
          <p className="vi-card__subtitle">Daily {label.toLowerCase()} across all products</p>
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
      <TrendChart type="bar" height={240} points={timeline.map((t) => ({ label: t.date, value: metricMode === "sales" ? t.sales : t.quantity }))} formatValue={fmt} seriesLabel={label} />
    </div>
  );
};

export default ShopifyProductTrendChart;
