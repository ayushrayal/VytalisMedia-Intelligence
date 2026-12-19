import React from "react";
import { Sparkles } from "lucide-react";

/**
 * PerformanceSummaryCard Component.
 * Displays high-level data-driven performance summary text.
 */
export const PerformanceSummaryCard = ({ summary = "", periodA, periodB }) => {
  if (!summary) return null;

  return (
    <div
      style={{
        backgroundColor: "var(--vi-surface)",
        borderRadius: "var(--vi-r-lg)",
        border: "1px solid var(--color-border, var(--vi-border))",
        padding: "20px 24px",
        marginBottom: "24px",
        boxShadow: "var(--vi-shadow-card)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
        <div
          style={{
            width: "32px",
            height: "32px",
            borderRadius: "var(--vi-r-sm)",
            backgroundColor: "rgba(10, 132, 255, 0.1)",
            color: "var(--vi-blue)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Sparkles size={18} />
        </div>
        <div>
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "700", color: "var(--vi-text)" }}>
            Performance Summary
          </h3>
          {periodA && periodB && (
            <span style={{ fontSize: "12px", color: "var(--vi-text-2)" }}>
              Comparing Period A ({periodA.dateFrom} → {periodA.dateTo}) vs Period B ({periodB.dateFrom} → {periodB.dateTo})
            </span>
          )}
        </div>
      </div>
      <p
        style={{
          margin: 0,
          fontSize: "14px",
          lineHeight: "1.6",
          color: "var(--vi-text-2)",
          fontWeight: "500",
        }}
      >
        {summary}
      </p>
    </div>
  );
};

export default PerformanceSummaryCard;
