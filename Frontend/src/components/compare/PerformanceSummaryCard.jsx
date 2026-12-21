import React from "react";
import { Sparkles } from "lucide-react";

/** PerformanceSummaryCard Component: the data-driven summary sentence and the two compared periods. */
export const PerformanceSummaryCard = ({ summary = "", periodA, periodB }) => {
  if (!summary) return null;
  return (
    <section className="vi-card vi-cmp-summary">
      <span className="vi-cmp-summary__icon" aria-hidden="true">
        <Sparkles size={16} />
      </span>
      <div className="vi-cmp-summary__body">
        <h2 className="vi-card__title">Performance summary</h2>
        {periodA && periodB && (
          <div className="vi-cmp-periods">
            <span className="vi-cmp-period-tag">
              <span className="vi-compare-dot" style={{ background: "var(--vi-blue)" }} />A · {periodA.dateFrom} → {periodA.dateTo}
            </span>
            <span className="vi-cmp-period-tag">
              <span className="vi-compare-dot" style={{ background: "var(--vi-text-3)" }} />B · {periodB.dateFrom} → {periodB.dateTo}
            </span>
          </div>
        )}
        <p className="vi-cmp-summary__text">{summary}</p>
      </div>
    </section>
  );
};

export default PerformanceSummaryCard;
