import React from "react";
import { ArrowUpRight, ArrowDownRight, Minus, Sparkles } from "lucide-react";
import { formatCompareValue, getCompareStatus } from "./compare-format.js";

const DIRECTION_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus, new: Sparkles, none: Minus };

/**
 * One metric: Period A value (primary), Period B value, % change with direction, and whether the change is good,
 * neutral or bad for this metric (see getCompareStatus).
 */
export const MetricCompareCard = ({ metric, currency = null }) => {
  if (!metric) return null;
  const { metricKey, label, valueA, valueB, formatType } = metric;
  const status = getCompareStatus(metric);
  const Icon = DIRECTION_ICON[status.direction] || Minus;

  return (
    <article className={`vi-cmp-card is-${status.tone}`}>
      <div className="vi-cmp-card__head">
        <span className="vi-cmp-card__label">{label}</span>
        <span className="vi-cmp-chip" title={status.label}>
          <Icon size={12} aria-hidden="true" />
          {status.direction === "none" ? "—" : status.change}
        </span>
      </div>
      <div className="vi-cmp-card__value">{formatCompareValue(valueA, metricKey, formatType, currency)}</div>
      <div className="vi-cmp-card__foot">
        <span className="vi-cmp-card__prev">
          <span className="vi-cmp-card__prev-label">Period B</span>
          {formatCompareValue(valueB, metricKey, formatType, currency)}
        </span>
        <span className="vi-cmp-status">{status.label}</span>
      </div>
    </article>
  );
};

export default MetricCompareCard;
