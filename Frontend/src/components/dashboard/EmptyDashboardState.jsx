import React from "react";
import { SlidersHorizontal, RotateCcw } from "lucide-react";

/**
 * EmptyDashboardState component displayed when all optional widgets are hidden.
 */
export const EmptyDashboardState = ({ onOpenCustomizer, onResetDefault }) => {
  return (
    <div
      style={{
        backgroundColor: "var(--vi-surface)",
        borderRadius: "var(--vi-r-lg)",
        border: "1px solid var(--vi-border)",
        padding: "48px 24px",
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: "var(--vi-shadow-card)",
        margin: "20px 0",
      }}
    >
      <div
        style={{
          width: "48px",
          height: "48px",
          borderRadius: "50%",
          backgroundColor: "var(--vi-surface-hover)",
          border: "1px solid var(--vi-surface-muted)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--vi-blue)",
          marginBottom: "16px",
        }}
      >
        <SlidersHorizontal size={22} />
      </div>

      <h3 style={{ margin: "0 0 6px 0", fontSize: "18px", fontWeight: "700", color: "var(--vi-text)" }}>
        Customize your dashboard
      </h3>
      <p style={{ margin: "0 0 24px 0", fontSize: "14px", color: "var(--vi-text-2)", maxWidth: "380px", lineHeight: 1.5 }}>
        Add metrics and cards to start building your personalized Meta Overview analytics layout.
      </p>

      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <button
          type="button"
          onClick={onOpenCustomizer}
          style={{
            height: "38px",
            padding: "0 18px",
            borderRadius: "var(--vi-r-sm)",
            backgroundColor: "var(--vi-blue)",
            color: "var(--vi-surface)",
            border: "none",
            fontSize: "14px",
            fontWeight: "600",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            boxShadow: "0 2px 4px rgba(10, 132, 255, 0.15)",
          }}
        >
          <SlidersHorizontal size={15} /> Add Metrics
        </button>

        <button
          type="button"
          onClick={onResetDefault}
          style={{
            height: "38px",
            padding: "0 16px",
            borderRadius: "var(--vi-r-sm)",
            backgroundColor: "var(--vi-surface)",
            color: "var(--vi-text)",
            border: "1px solid var(--vi-border)",
            fontSize: "14px",
            fontWeight: "500",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <RotateCcw size={14} /> Reset Default
        </button>
      </div>
    </div>
  );
};

export default EmptyDashboardState;
