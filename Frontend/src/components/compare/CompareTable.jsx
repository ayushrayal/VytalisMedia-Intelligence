import React from "react";
import { formatCompareValue, getCompareStatus } from "./compare-format.js";

/** Every compared metric in one table: Period A, Period B, change and status (good / neutral / bad for the metric). */
export const CompareTable = ({ metrics = [], currency = null }) => {
  if (!Array.isArray(metrics) || metrics.length === 0) return null;
  return (
    <section className="vi-card vi-card--flush">
      <div className="vi-card__head vi-cmp-section-head">
        <div>
          <h2 className="vi-card__title">Detailed comparison</h2>
          <p className="vi-card__subtitle">{metrics.length} metrics, Period A against Period B</p>
        </div>
      </div>
      <div className="vi-table-wrap vi-table-wrap--flat vi-cmp-table-wrap">
        <table className="vi-table vi-cmp-table">
          <thead>
            <tr>
              <th className="is-sticky">Metric</th>
              <th className="is-num">Period A</th>
              <th className="is-num">Period B</th>
              <th className="is-num">Change</th>
              <th className="is-num">Status</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((m, idx) => {
              const status = getCompareStatus(m);
              return (
                <tr key={m.metricKey || idx} className={`is-${status.tone}`}>
                  <td className="is-sticky vi-table__primary">{m.label}</td>
                  <td className="is-num vi-table__primary">{formatCompareValue(m.valueA, m.metricKey, m.formatType, currency)}</td>
                  <td className="is-num vi-muted">{formatCompareValue(m.valueB, m.metricKey, m.formatType, currency)}</td>
                  <td className="is-num vi-cmp-change">{status.change}</td>
                  <td className="is-num">
                    <span className="vi-cmp-status">{status.label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default CompareTable;
