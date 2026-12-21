import React from "react";
import Tabs from "./tabs.jsx";
import Skeleton from "./Skeleton.jsx";
import ErrorState from "./ErrorState.jsx";
import ContextualLoader from "./ContextualLoader.jsx";

/**
 * Shared layout for age / gender / placement breakdowns in the detail drawers.
 * rows: [{ label, spend, purchases, purchaseValue, roas }] straight from the existing aggregation.
 */
export function BreakdownView({ title = "Breakdowns", categories, activeCategory, onCategoryChange, loading, error, onRetry, rows, columnHeader, entityLabel, renderMetricValue, currency }) {
  const maxSpend = rows.reduce((m, r) => Math.max(m, Number(r.spend) || 0), 0);
  return (
    <section className="vi-group">
      <div className="vi-row vi-row--between">
        <h3 className="vi-group__title">{title}</h3>
        <Tabs
          size="sm"
          tabs={categories.map((c) => ({ id: c.key, label: c.label }))}
          value={activeCategory}
          onChange={onCategoryChange}
          ariaLabel="Breakdown dimension"
        />
      </div>
      {loading ? (
        <div className="vi-stack vi-stack--sm">
          <ContextualLoader isLoading={loading} label={`Loading ${activeCategory} breakdown`} minHeight="auto" />
          <Skeleton height="44px" />
          <Skeleton height="44px" />
          <Skeleton height="44px" />
        </div>
      ) : error ? (
        <ErrorState message={typeof error === "string" && error ? error : `Couldn't load the ${activeCategory} breakdown.`} onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <div className="vi-card vi-empty-inline">
          No {activeCategory} breakdown for this {entityLabel} in the selected period.
        </div>
      ) : (
        <>
        <div className="vi-table-wrap vi-breakdown-table">
          <table className="vi-table" style={{ minWidth: 520 }}>
            <thead>
              <tr>
                <th>{columnHeader}</th>
                <th className="is-num">Spend</th>
                <th className="is-num">Purchases</th>
                <th className="is-num">Purchase value</th>
                <th className="is-num">ROAS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const share = maxSpend > 0 ? Math.round(((Number(row.spend) || 0) / maxSpend) * 100) : 0;
                return (
                  <tr key={`${row.label}-${idx}`}>
                    <td>
                      <div className="vi-table__primary">{row.label}</div>
                      <div className="vi-minibar" aria-hidden="true">
                        <span style={{ width: `${share}%` }} />
                      </div>
                    </td>
                    <td className="is-num vi-table__primary">{renderMetricValue(row.spend, "currency", currency)}</td>
                    <td className="is-num">{renderMetricValue(row.purchases, "number")}</td>
                    <td className="is-num">{renderMetricValue(row.purchaseValue, "currency", currency)}</td>
                    <td className="is-num" style={{ fontWeight: 600, color: row.roas !== null && row.roas > 0 ? "var(--vi-positive)" : "var(--vi-text-3)" }}>
                      {renderMetricValue(row.roas, "roas")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {/* Phones: the same rows as stacked cards (no horizontal scrolling inside the drawer). */}
        <ul className="vi-breakdown-list">
          {rows.map((row, idx) => {
            const share = maxSpend > 0 ? Math.round(((Number(row.spend) || 0) / maxSpend) * 100) : 0;
            const roasPositive = row.roas !== null && row.roas > 0;
            return (
              <li key={`${row.label}-${idx}`} className="vi-breakdown-item">
                <div className="vi-breakdown-item__head">
                  <span className="vi-breakdown-item__label">{row.label}</span>
                  <span className="vi-breakdown-item__spend">{renderMetricValue(row.spend, "currency", currency)}</span>
                </div>
                <div className="vi-minibar" aria-hidden="true">
                  <span style={{ width: `${share}%` }} />
                </div>
                <dl className="vi-breakdown-item__stats">
                  <div>
                    <dt>Purchases</dt>
                    <dd>{renderMetricValue(row.purchases, "number")}</dd>
                  </div>
                  <div>
                    <dt>Purchase value</dt>
                    <dd>{renderMetricValue(row.purchaseValue, "currency", currency)}</dd>
                  </div>
                  <div>
                    <dt>ROAS</dt>
                    <dd style={{ color: roasPositive ? "var(--vi-positive)" : "var(--vi-text-3)" }}>{renderMetricValue(row.roas, "roas")}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
        </>
      )}
    </section>
  );
}

export default BreakdownView;
