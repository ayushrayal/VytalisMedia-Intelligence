import React from "react";
import DashboardWidget from "./DashboardWidget.jsx";
import EmptyDashboardState from "./EmptyDashboardState.jsx";

/**
 * DashboardGrid Component.
 * Dynamically arranges active dashboard widgets in desktop 4-column KPI grids,
 * full-width trend cards, and 3-column lower analytics grids.
 */
export const DashboardGrid = ({
  visibleWidgets = [],
  totals,
  overallCostPerResult,
  overallPurchaseRoas,
  avgCtr,
  avgCpc,
  sparklines,
  trendChanges,
  trendPerformance,
  trendPoints,
  maxTrendVal,
  trendMetric,
  setTrendMetric,
  hoveredPointIndex,
  setHoveredPointIndex,
  visibleLabelIndices,
  topCampaigns,
  topAdsets,
  placementsBreakdown,
  placementColors,
  navigate,
  onOpenCustomizer,
  onResetDefault,
}) => {
  if (!visibleWidgets || visibleWidgets.length === 0) {
    return (
      <EmptyDashboardState
        onOpenCustomizer={onOpenCustomizer}
        onResetDefault={onResetDefault}
      />
    );
  }

  // Separate active widgets into metrics vs full-width vs section cards
  const metricWidgets = visibleWidgets.filter((w) => w.type === "metric");
  const chartWidgets = visibleWidgets.filter((w) => w.type === "chart");
  const lowerAnalyticsWidgets = visibleWidgets.filter(
    (w) => w.type === "table" || w.type === "breakdown"
  );

  const sharedProps = {
    totals,
    overallCostPerResult,
    overallPurchaseRoas,
    avgCtr,
    avgCpc,
    sparklines,
    trendChanges,
    trendPerformance,
    trendPoints,
    maxTrendVal,
    trendMetric,
    setTrendMetric,
    hoveredPointIndex,
    setHoveredPointIndex,
    visibleLabelIndices,
    topCampaigns,
    topAdsets,
    placementsBreakdown,
    placementColors,
    navigate,
  };

  return (
    <div className="vi-stack vi-stack--lg">
      {metricWidgets.length > 0 && (
        <div className="vi-grid vi-grid--kpi">
          {metricWidgets.map((widget) => (
            <DashboardWidget key={widget.id} widget={widget} {...sharedProps} />
          ))}
        </div>
      )}

      {chartWidgets.map((widget) => (
        <DashboardWidget key={widget.id} widget={widget} {...sharedProps} />
      ))}

      {lowerAnalyticsWidgets.length > 0 && (
        <div className="vi-grid vi-grid--3">
          {lowerAnalyticsWidgets.map((widget) => (
            <DashboardWidget key={widget.id} widget={widget} {...sharedProps} />
          ))}
        </div>
      )}
    </div>
  );
};

export default DashboardGrid;
