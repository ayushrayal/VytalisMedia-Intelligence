import React from "react";
import DeltaChip from "./delta-chip.jsx";
import Sparkline from "../charts/sparkline.jsx";

/**
 * KPI card used across the app.
 * Existing props are unchanged (title/label, value, subtitle, trend, trendPositive, icon, onClick). New optional props:
 *   change / performance  period-over-period change from the compare endpoints (renders a delta chip)
 *   changeLabel           text after the chip (default "vs prev. period")
 *   spark                 array of daily values for a small trend line (real rows only)
 *   loading               skeleton state
 * `accentColor` is accepted for compatibility; icons use one neutral style for a calmer, consistent grid.
 */
export const MetricCard = ({
  title,
  label,
  value,
  subtitle,
  trend,
  trendPositive = true,
  icon: IconComponent,
  // eslint-disable-next-line no-unused-vars
  accentColor,
  fontSize,
  onClick,
  change,
  performance,
  changeLabel = "vs prev. period",
  spark,
  sparkColor,
  loading = false,
}) => {
  const displayTitle = title || label || "Metric";
  const isElement = React.isValidElement(value);
  const isEmpty = !isElement && (value === null || value === undefined || value === "" || value === "—");
  const text = isEmpty ? "—" : value;
  const len = isElement ? 0 : String(text).length;
  const long = len > 11;
  const xlong = len > 15;
  const hasChange = change !== null && change !== undefined && Number.isFinite(Number(change));
  const hasSpark = Array.isArray(spark) && spark.filter((v) => Number.isFinite(Number(v))).length > 1;

  const interactiveProps = onClick
    ? { role: "button", tabIndex: 0, onClick, onKeyDown: (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick(e)) }
    : {};

  return (
    <div className={`vi-kpi${onClick ? " vi-kpi--interactive" : ""}`} {...interactiveProps}>
      <div className="vi-kpi__top">
        {IconComponent && (
          <span className="vi-kpi__icon" aria-hidden="true">
            {React.isValidElement(IconComponent) ? IconComponent : <IconComponent size={15} strokeWidth={2} />}
          </span>
        )}
        <span className="vi-kpi__label" title={typeof displayTitle === "string" ? displayTitle : undefined}>
          {displayTitle}
        </span>
      </div>

      {loading ? (
        <div className="vi-skeleton" style={{ height: 30, width: "60%" }} />
      ) : (
        <div
          className={`vi-kpi__value${xlong ? " vi-kpi__value--xlong" : long ? " vi-kpi__value--long" : ""}${isEmpty ? " vi-kpi__value--na" : ""}`}
          style={fontSize ? { fontSize } : undefined}
          title={isEmpty ? "Not available for this period" : undefined}
        >
          {text}
        </div>
      )}

      {!loading && (hasChange || subtitle || trend) && (
        <div className="vi-kpi__foot">
          <div className="vi-kpi__foot-text">
            {hasChange && <DeltaChip change={change} performance={performance} />}
            {hasChange && changeLabel && <span>{changeLabel}</span>}
            {trend && <span className={`vi-delta ${trendPositive ? "vi-delta--up" : "vi-delta--down"}`}>{trend}</span>}
            {subtitle && <span className="vi-kpi__sub">{subtitle}</span>}
          </div>
        </div>
      )}
      {!loading && hasSpark && <Sparkline values={spark} color={sparkColor} width={200} height={30} />}
    </div>
  );
};

export default MetricCard;
