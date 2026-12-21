import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { getCompareStatus } from "./compare-format.js";

/**
 * Channel Priority Metric Ordering Lists
 */
const META_PRIORITY = [
  "purchase_roas",
  "cost_per_result",
  "purchases",
  "purchase_conversion_value",
  "spend",
  "ctr",
  "cpc",
  "cpm",
  "actions_add_to_cart",
  "actions_initiate_checkout",
  "reach",
  "impressions",
  "clicks",
];

const SHOPIFY_PRIORITY = [
  "net_sales",
  "orders",
  "aov",
  "cancellation_rate",
  "gross_sales",
  "customers",
  "cod_share",
  "prepaid_share",
  "discounts",
  "cancelled_orders",
  "cod_orders",
  "prepaid_orders",
];

export const CompareChart = ({ metrics = [], isFiltered = false }) => {
  const [showAll, setShowAll] = useState(false);

  if (!Array.isArray(metrics) || metrics.length === 0) return null;

  // Detect channel based on metric keys present
  const isMeta = metrics.some((m) => ["purchase_roas", "cost_per_result", "spend"].includes(m.metricKey));
  const priorityList = isMeta ? META_PRIORITY : SHOPIFY_PRIORITY;

  // Filter metrics with valid percentage change or status
  const validMetrics = metrics.filter(
    (m) => m && (m.percentageChange !== null || m.performance === "New" || m.performance === "Improved" || m.performance === "Declined" || m.performance === "Increased" || m.performance === "Decreased")
  );

  if (validMetrics.length === 0) return null;

  // Sort metrics by channel priority
  const sortedMetrics = [...validMetrics].sort((a, b) => {
    const idxA = priorityList.indexOf(a.metricKey);
    const idxB = priorityList.indexOf(b.metricKey);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return 0;
  });

  // When filtered or search active: show all matching metrics. Otherwise show top 8 by default unless expanded.
  const displayMetrics = isFiltered || showAll ? sortedMetrics : sortedMetrics.slice(0, 8);
  const hasMore = !isFiltered && sortedMetrics.length > 8;

  // Max absolute percentage calculation for bar scaling
  const maxAbsPct = Math.max(
    ...sortedMetrics.map((m) => (m.percentageChange !== null ? Math.abs(m.percentageChange) : 50)),
    20
  );

  return (
    <section className="vi-card">
      <div className="vi-card__head">
        <div>
          <h2 className="vi-card__title">Percentage change</h2>
          <p className="vi-card__subtitle">Bar length is the size of the change; colour shows whether it is good for that metric.</p>
        </div>
        {hasMore && (
          <button type="button" className="vi-btn vi-btn--ghost vi-btn--sm" onClick={() => setShowAll((prev) => !prev)}>
            {showAll ? "Show less" : "Show all"}
            {showAll ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>
      <ul className="vi-cmp-bars">
        {displayMetrics.map((m) => {
          const pct = m.percentageChange ?? 0;
          const barWidthPct = Math.min((Math.abs(pct) / maxAbsPct) * 100, 100);
          const status = getCompareStatus(m);
          return (
            <li key={m.metricKey || m.label} className={`vi-cmp-bar is-${status.tone}`} title={status.label}>
              <span className="vi-cmp-bar__label">{m.label}</span>
              <span className="vi-cmp-bar__track" aria-hidden="true">
                <span style={{ width: `${barWidthPct}%` }} />
              </span>
              <span className="vi-cmp-bar__value">{m.performance === "New" ? "New" : `${pct > 0 ? "+" : ""}${pct}%`}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default CompareChart;
