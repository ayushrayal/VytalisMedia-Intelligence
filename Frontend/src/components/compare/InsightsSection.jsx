import React from "react";
import { Lightbulb } from "lucide-react";

/**
 * InsightsSection Component.
 * Displays data-backed contextual insights.
 */
export const InsightsSection = ({ insights = [] }) => {
  if (!Array.isArray(insights) || insights.length === 0) return null;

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
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
        <Lightbulb size={18} color="#F59E0B" />
        <h3 style={{ margin: 0, fontSize: "15px", fontWeight: "700", color: "var(--vi-text)" }}>
          Insights & Context
        </h3>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {insights.map((insight, idx) => (
          <div
            key={idx}
            style={{
              padding: "12px 16px",
              borderRadius: "var(--vi-r-sm)",
              borderLeft: "3px solid var(--vi-blue)",
              backgroundColor: "var(--color-background, var(--vi-surface-hover))",
              fontSize: "13.5px",
              lineHeight: "1.5",
              color: "var(--vi-text-2)",
            }}
          >
            {insight}
          </div>
        ))}
      </div>
    </div>
  );
};

export default InsightsSection;
