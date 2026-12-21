import React from "react";
import MetricCompareCard from "./MetricCompareCard.jsx";

/**
 * MetricCompareGrid Component: equal-height cards, 4 / 3 / 2 columns by width (2 on phones, compact).
 */
export const MetricCompareGrid = ({ metrics = [], currency = null }) => {
  if (!Array.isArray(metrics) || metrics.length === 0) return null;
  return (
    <div className="vi-cmp-grid">
      {metrics.map((metric) => (
        <MetricCompareCard key={metric.metricKey || metric.label} metric={metric} currency={currency} />
      ))}
    </div>
  );
};

export default MetricCompareGrid;
