import React, { useState, useEffect, useMemo } from "react";
import Pagination from "../../../components/ui/Pagination.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";

const PERF_METRICS = [
  { id: "ctr", label: "CTR" },
  { id: "cpc", label: "CPC" },
  { id: "clicks", label: "Clicks" },
  { id: "reach", label: "Reach" },
];

/** One ranked row: rank, region, value, and a bar scaled to the largest value in the list. */
const BarRow = ({ rank, region, country, value, fill, title }) => (
  <li className="vi-geo-bar" title={title}>
    <div className="vi-geo-bar__line">
      <span className="vi-geo-bar__rank">{rank}</span>
      <span className="vi-geo-bar__name">
        {region || "Unknown"}
        {country && <span className="vi-geo-bar__country">{country}</span>}
      </span>
      <span className="vi-geo-bar__value">{value}</span>
    </div>
    <div className="vi-geo-bar__track" aria-hidden="true">
      <span style={{ width: `${fill}%` }} />
    </div>
  </li>
);

/**
 * PlacesRegionalCharts Component.
 * 1. Regional spend: every region ranked by spend, paginated (10 per page).
 * 2. Regional performance: high-spend regions ranked by CTR, CPC (lowest first), clicks or reach.
 * Ranking, pools and pagination are unchanged; only the presentation was refined.
 */
export const PlacesRegionalCharts = ({
  regionsData = [],
  highSpendRegions = [],
  lowSpendRegions = [],
  currency = "INR",
}) => {
  const [spendPage, setSpendPage] = useState(1);
  const spendPageSize = 10;

  const [spendSegment] = useState("high"); // "high" | "low" (performance pool; unchanged default)
  const [perfMetric, setPerfMetric] = useState("ctr"); // "ctr" | "cpc" | "clicks" | "reach"

  // Reset pagination to page 1 whenever underlying dataset changes
  useEffect(() => {
    setSpendPage(1);
  }, [regionsData]);

  const sortedSpendRegions = useMemo(() => [...regionsData].sort((a, b) => (b.spend || 0) - (a.spend || 0)), [regionsData]);

  // Maximum spend across the full dataset, so bars are comparable across pages.
  const maxSpend = useMemo(() => Math.max(...sortedSpendRegions.map((r) => r.spend || 0), 1), [sortedSpendRegions]);

  const paginatedSpendRegions = useMemo(() => {
    const startIndex = (spendPage - 1) * spendPageSize;
    return sortedSpendRegions.slice(startIndex, startIndex + spendPageSize);
  }, [sortedSpendRegions, spendPage, spendPageSize]);

  const activePool = useMemo(() => {
    if (spendSegment === "high") {
      if (highSpendRegions && highSpendRegions.length > 0) return highSpendRegions;
      const sorted = [...regionsData].sort((a, b) => (b.spend || 0) - (a.spend || 0));
      return sorted.slice(0, Math.ceil(sorted.length / 2));
    }
    if (lowSpendRegions && lowSpendRegions.length > 0) return lowSpendRegions;
    const sorted = [...regionsData].sort((a, b) => (b.spend || 0) - (a.spend || 0));
    return sorted.slice(Math.ceil(sorted.length / 2));
  }, [spendSegment, highSpendRegions, lowSpendRegions, regionsData]);

  const sortedPerfRegions = useMemo(() => {
    return [...activePool]
      .sort((a, b) => {
        if (perfMetric === "cpc") {
          const cpcA = a.cpc || 0;
          const cpcB = b.cpc || 0;
          if (cpcA > 0 && cpcB > 0) return cpcA - cpcB;
          if (cpcA > 0) return -1;
          if (cpcB > 0) return 1;
          return 0;
        }
        return (b[perfMetric] || 0) - (a[perfMetric] || 0);
      })
      .slice(0, 10);
  }, [activePool, perfMetric]);

  const maxPerfVal = useMemo(() => Math.max(...sortedPerfRegions.map((r) => r[perfMetric] || 0), 1), [sortedPerfRegions, perfMetric]);

  const getFormattedValue = (val, metricKey) => {
    if (metricKey === "spend" || metricKey === "cpc") return formatCurrency(val, currency);
    if (metricKey === "ctr") return formatPercentage(val);
    return formatNumber(val);
  };

  const spendTotalPages = Math.ceil(sortedSpendRegions.length / spendPageSize) || 1;

  return (
    <div className="vi-grid vi-grid--2">
      <section className="vi-card vi-card--flush vi-geo-card">
        <div className="vi-card__head vi-geo-card__head">
          <div>
            <h2 className="vi-card__title">Regional spend</h2>
            <p className="vi-card__subtitle">{sortedSpendRegions.length} regions ranked by spend</p>
          </div>
        </div>
        {paginatedSpendRegions.length === 0 ? (
          <div className="vi-empty-inline">No spend data available.</div>
        ) : (
          <ol className="vi-geo-bars">
            {paginatedSpendRegions.map((r, idx) => (
              <BarRow
                key={`${r.country || ""}-${r.region || idx}`}
                rank={(spendPage - 1) * spendPageSize + idx + 1}
                region={r.region}
                value={formatCurrency(r.spend, currency)}
                fill={Math.min(100, Math.max(2, ((r.spend || 0) / maxSpend) * 100))}
              />
            ))}
          </ol>
        )}
        <Pagination
          currentPage={spendPage}
          totalPages={spendTotalPages}
          pageSize={spendPageSize}
          totalItems={sortedSpendRegions.length}
          onPageChange={setSpendPage}
        />
      </section>

      <section className="vi-card vi-card--flush vi-geo-card">
        <div className="vi-card__head vi-card__head--wrap vi-geo-card__head">
          <div>
            <h2 className="vi-card__title">Regional performance</h2>
            <p className="vi-card__subtitle">
              High-spend regions by {perfMetric === "cpc" ? "CPC (lowest first)" : PERF_METRICS.find((m) => m.id === perfMetric)?.label}
            </p>
          </div>
          <div className="vi-segmented" role="tablist" aria-label="Performance metric">
            {PERF_METRICS.map((m) => (
              <button key={m.id} type="button" role="tab" aria-selected={perfMetric === m.id} className="vi-segmented__item" onClick={() => setPerfMetric(m.id)}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {sortedPerfRegions.length === 0 ? (
          <div className="vi-empty-inline">No performance data available for this segment.</div>
        ) : (
          <ol className="vi-geo-bars">
            {sortedPerfRegions.map((r, idx) => {
              const rawVal = r[perfMetric] || 0;
              return (
                <BarRow
                  key={`${r.country || ""}-${r.region || idx}`}
                  rank={idx + 1}
                  region={r.region}
                  value={getFormattedValue(rawVal, perfMetric)}
                  fill={Math.min(100, Math.max(2, (rawVal / maxPerfVal) * 100))}
                  title={`${r.region}: ${getFormattedValue(rawVal, perfMetric)} · Spend ${formatCurrency(r.spend, currency)} · Reach ${formatNumber(r.reach)} · Clicks ${formatNumber(r.clicks)}`}
                />
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
};

export default PlacesRegionalCharts;
