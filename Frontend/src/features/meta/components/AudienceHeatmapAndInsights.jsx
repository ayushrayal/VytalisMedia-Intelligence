import React, { useState, useEffect } from "react";
import { Sparkles, Lightbulb } from "lucide-react";
import { formatAudienceMetricValue, calculateAggregatedCpr, calculateAggregatedRoas } from "../../../config/audienceMetrics.js";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";

/**
 * AudienceHeatmapAndInsights Component.
 * Dynamic matrix visualization driven by active metric configuration.
 */
export const AudienceHeatmapAndInsights = ({
  matrixData = [],
  enabledMetrics = [],
  topSegment = null,
  insights = [],
  currency = "INR",
}) => {
  // Filter metrics supporting heatmap
  const heatmapMetrics = enabledMetrics.filter((m) => m && m.supportsHeatmap);

  const [metric, setMetric] = useState("spend");

  // Keep metric selection valid if active enabled metrics change
  useEffect(() => {
    if (heatmapMetrics.length > 0) {
      const exists = heatmapMetrics.some((m) => m.key === metric);
      if (!exists) {
        setMetric(heatmapMetrics[0].key);
      }
    }
  }, [heatmapMetrics, metric]);

  const activeMetricObj = heatmapMetrics.find((m) => m.key === metric) || heatmapMetrics[0] || null;

  const ageGroups = ["18-24", "25-34", "35-44", "45-54", "55-64", "65+", "Unknown"];
  const genders = ["male", "female", "unknown"];

  const getCellMetricVal = (age, gender, metricKey) => {
    const matchedRows = matrixData.filter(
      (r) =>
        String(r.age || "Unknown").trim() === age &&
        String(r.gender || "unknown").trim().toLowerCase() === gender
    );

    if (matchedRows.length === 0) return null;

    let spendSum = 0;
    let revSum = 0;
    let purSum = 0;
    let atcSum = 0;
    let icSum = 0;

    matchedRows.forEach((r) => {
      spendSum += Number(r.spend || 0);
      revSum += Number(r.purchase_conversion_value || r.revenue || 0);
      purSum += Number(r.purchases || 0);
      atcSum += Number(r.actions_add_to_cart || r.add_to_cart || 0);
      icSum += Number(r.actions_initiate_checkout || r.initiate_checkout || 0);
    });

    if (metricKey === "spend") return spendSum;
    if (metricKey === "revenue") return revSum;
    if (metricKey === "purchases") return purSum;
    if (metricKey === "add_to_cart") return atcSum;
    if (metricKey === "initiate_checkout") return icSum;

    if (metricKey === "cpr") {
      return calculateAggregatedCpr(spendSum, purSum);
    }
    if (metricKey === "roas") {
      return calculateAggregatedRoas(revSum, spendSum);
    }

    return null;
  };

  // Find max cell value for shading scale
  let maxCellValue = 1;
  ageGroups.forEach((age) => {
    genders.forEach((gender) => {
      const val = getCellMetricVal(age, gender, metric);
      if (val !== null && val > maxCellValue) maxCellValue = val;
    });
  });

  const getIntensityColor = (value) => {
    if (value === null || value === undefined || value <= 0) return "var(--color-surface-subtle, #F1F5F9)";
    const ratio = Math.min(1, Math.max(0.1, value / maxCellValue));
    if (ratio > 0.75) return "#0A84FF";
    if (ratio > 0.5) return "#3B9EFF";
    if (ratio > 0.25) return "#7CC0FF";
    return "#D0E7FF";
  };

  const getTextColor = (value) => {
    if (value === null || value === undefined || value <= 0) return "var(--color-text-muted, #94A3B8)";
    const ratio = Math.min(1, Math.max(0.1, value / maxCellValue));
    return ratio > 0.5 ? "#FFFFFF" : "#0F172A";
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))",
        gap: "20px",
      }}
    >
      {/* 1. AGE + GENDER HEATMAP */}
      <div
        className="vi-grid-span-2"
        style={{
          backgroundColor: "var(--vi-surface)",
          borderRadius: "var(--vi-r-lg)",
          border: "1px solid var(--color-border, var(--vi-border))",
          padding: "20px 24px",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          boxShadow: "var(--vi-shadow-card)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <h4 style={{ margin: 0, fontSize: "1rem", fontWeight: "700", color: "var(--color-text-primary, var(--vi-text))" }}>
              Demographic Heatmap
            </h4>
            <span style={{ fontSize: "0.78rem", color: "var(--color-text-secondary, var(--vi-text-2))" }}>
              Intensity matrix across age and gender segments
            </span>
          </div>

          {/* Dynamic Metric Selector Pills (Flex Wrap - No Scrollbar) */}
          <div style={{ display: "flex", flexWrap: "wrap", backgroundColor: "var(--color-surface-subtle, var(--vi-surface-muted))", borderRadius: "6px", padding: "4px", border: "1px solid var(--color-border, var(--vi-border))", gap: "4px" }}>
            {heatmapMetrics.map((m) => {
              const active = metric === m.key;
              return (
                <button
                  key={m.key}
                  onClick={() => setMetric(m.key)}
                  style={{
                    padding: "4px 9px",
                    border: "none",
                    borderRadius: "4px",
                    backgroundColor: active ? "#FFFFFF" : "transparent",
                    color: active ? "#0A84FF" : "var(--vi-text-2)",
                    fontWeight: active ? "700" : "500",
                    fontSize: "0.75rem",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    boxShadow: active ? "var(--vi-shadow-card)" : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Matrix Grid Table */}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: "6px", fontSize: "0.85rem" }}>
            <thead>
              <tr>
                <th style={{ padding: "6px 8px", textTransform: "uppercase", fontSize: "0.7rem", color: "var(--color-text-muted, var(--vi-text-3))", textAlign: "left" }}>
                  Age Group
                </th>
                {genders.map((g) => (
                  <th
                    key={g}
                    style={{
                      padding: "6px 12px",
                      textTransform: "capitalize",
                      fontSize: "0.825rem",
                      fontWeight: "700",
                      color: g === "male" ? "#0A84FF" : g === "female" ? "#EC4899" : "#64748B",
                      textAlign: "center",
                    }}
                  >
                    {g === "male" ? "Male" : g === "female" ? "Female" : "Unknown"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ageGroups.map((age) => (
                <tr key={age}>
                  <td style={{ padding: "8px 12px", fontWeight: "650", color: "var(--color-text-primary, var(--vi-text))", backgroundColor: "var(--color-surface-subtle, var(--vi-surface-muted))", borderRadius: "6px", width: "100px" }}>
                    {age}
                  </td>
                  {genders.map((gender) => {
                    const val = getCellMetricVal(age, gender, metric);
                    const bg = getIntensityColor(val);
                    const textColor = getTextColor(val);
                    const formatted = activeMetricObj
                      ? formatAudienceMetricValue(val, activeMetricObj.format, currency)
                      : formatNumber(val || 0);

                    return (
                      <td
                        key={gender}
                        style={{
                          padding: "12px 14px",
                          textAlign: "center",
                          backgroundColor: bg,
                          color: textColor,
                          borderRadius: "6px",
                          fontWeight: "700",
                          transition: "transform 0.15s ease",
                          cursor: "pointer",
                        }}
                        title={`${age} · ${gender}: ${formatted}`}
                      >
                        {formatted}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. TOP PERFORMING AUDIENCE & AUDIENCE INSIGHTS SIDEBAR */}
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Top Segment Card */}
        <div
          style={{
            backgroundColor: "var(--vi-surface)",
            borderRadius: "var(--vi-r-lg)",
            border: "1px solid var(--color-border, var(--vi-border))",
            padding: "20px 24px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            boxShadow: "var(--vi-shadow-card)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--vi-blue)", textTransform: "uppercase", letterSpacing: "0.5px", display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <Sparkles size={15} /> Top Performing Segment
            </span>
            <span style={{ fontSize: "0.75rem", backgroundColor: "rgba(10, 132, 255, 0.08)", color: "var(--vi-blue)", padding: "2px 8px", borderRadius: "999px", fontWeight: "600" }}>
              Highest Spend
            </span>
          </div>

          {topSegment ? (
            <>
              <div style={{ fontSize: "1.35rem", fontWeight: "700", color: "var(--color-text-primary, var(--vi-text))", textTransform: "capitalize" }}>
                {topSegment.age} · {topSegment.gender}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "4px", backgroundColor: "var(--color-surface-subtle, var(--vi-surface-muted))", padding: "12px", borderRadius: "var(--vi-r-sm)", border: "1px solid var(--color-border, var(--vi-border))" }}>
                <div>
                  <span style={{ fontSize: "0.72rem", color: "var(--color-text-muted, var(--vi-text-3))", display: "block" }}>Spend</span>
                  <strong style={{ fontSize: "1rem", color: "var(--vi-blue)", fontWeight: "700" }}>{formatCurrency(topSegment.spend, currency)}</strong>
                </div>
                <div>
                  <span style={{ fontSize: "0.72rem", color: "var(--color-text-muted, var(--vi-text-3))", display: "block" }}>ROAS</span>
                  <strong style={{ fontSize: "0.95rem", color: "var(--color-text-primary, var(--vi-text))" }}>{formatAudienceMetricValue(topSegment.roas, "roas", currency)}</strong>
                </div>
                <div>
                  <span style={{ fontSize: "0.72rem", color: "var(--color-text-muted, var(--vi-text-3))", display: "block" }}>Clicks</span>
                  <strong style={{ fontSize: "0.95rem", color: "var(--color-text-primary, var(--vi-text))" }}>{formatNumber(topSegment.clicks)}</strong>
                </div>
                <div>
                  <span style={{ fontSize: "0.72rem", color: "var(--color-text-muted, var(--vi-text-3))", display: "block" }}>Reach</span>
                  <strong style={{ fontSize: "0.95rem", color: "var(--color-text-primary, var(--vi-text))" }}>{formatNumber(topSegment.reach)}</strong>
                </div>
              </div>
            </>
          ) : (
            <div style={{ fontSize: "0.88rem", color: "var(--color-text-muted, var(--vi-text-3))" }}>
              No audience segment data available.
            </div>
          )}
        </div>

        {/* Audience Insights Card */}
        <div
          style={{
            backgroundColor: "var(--vi-surface)",
            borderRadius: "var(--vi-r-lg)",
            border: "1px solid var(--color-border, var(--vi-border))",
            padding: "20px 24px",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            flex: 1,
            boxShadow: "var(--vi-shadow-card)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Lightbulb size={18} color="#0A84FF" />
            <h4 style={{ margin: 0, fontSize: "1rem", fontWeight: "700", color: "var(--color-text-primary, var(--vi-text))" }}>
              Audience Insights
            </h4>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {insights.length === 0 ? (
              <div style={{ fontSize: "0.85rem", color: "var(--color-text-muted, var(--vi-text-3))" }}>
                No insights available.
              </div>
            ) : (
              insights.map((insight, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: "10px 14px",
                    borderRadius: "var(--vi-r-sm)",
                    backgroundColor: "var(--color-surface-subtle, var(--vi-surface-muted))",
                    borderLeft: "3px solid var(--vi-blue)",
                    fontSize: "0.825rem",
                    color: "var(--color-text-primary, var(--vi-text))",
                    fontWeight: "500",
                    lineHeight: "1.4",
                  }}
                >
                  {insight}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AudienceHeatmapAndInsights;
