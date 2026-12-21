import React, { useState, useMemo } from "react";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";

const MODES = [
  { id: "highSpend", label: "High spend", metric: "spend" },
  { id: "highCtr", label: "High CTR", metric: "ctr" },
];

/**
 * PlacesTopRegionsOverview Component.
 * Top 5 regions as a compact ranked list, ranked by spend or CTR (ranking logic unchanged).
 */
export const PlacesTopRegionsOverview = ({ regionsData = [], currency = "INR" }) => {
  const [mode, setMode] = useState("highSpend"); // "highSpend" | "highCtr"

  const displayedRegions = useMemo(() => {
    if (!regionsData || regionsData.length === 0) return [];
    const list = [...regionsData];
    if (mode === "highSpend") return list.sort((a, b) => (b.spend || 0) - (a.spend || 0)).slice(0, 5);
    if (mode === "highCtr") return list.sort((a, b) => (b.ctr || 0) - (a.ctr || 0)).slice(0, 5);
    return list.slice(0, 5);
  }, [regionsData, mode]);

  const activeMetric = MODES.find((m) => m.id === mode)?.metric || "spend";
  const columns = [
    { key: "spend", label: "Spend", format: (v) => formatCurrency(v, currency) },
    { key: "reach", label: "Reach", format: (v) => formatNumber(v) },
    { key: "clicks", label: "Clicks", format: (v) => formatNumber(v) },
    { key: "ctr", label: "CTR", format: (v) => formatPercentage(v) },
  ];

  return (
    <section className="vi-card">
      <div className="vi-card__head vi-card__head--wrap">
        <div>
          <h2 className="vi-card__title">Top regions</h2>
          <p className="vi-card__subtitle">Five leading regions by {mode === "highSpend" ? "spend" : "click-through rate"}</p>
        </div>
        <div className="vi-segmented" role="tablist" aria-label="Rank regions by">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} className="vi-segmented__item" onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {displayedRegions.length === 0 ? (
        <div className="vi-empty-inline">No regional data available.</div>
      ) : (
        <div className="vi-geo-rank" role="table" aria-label="Top regions">
          <div className="vi-geo-rank__row vi-geo-rank__row--head" role="row">
            <span role="columnheader" className="vi-geo-rank__rank">#</span>
            <span role="columnheader">Region</span>
            {columns.map((c) => (
              <span key={c.key} role="columnheader" className={`is-num vi-geo-rank__metric${c.key === activeMetric ? " is-key" : ""}`}>
                {c.label}
              </span>
            ))}
          </div>
          {displayedRegions.map((region, idx) => (
            <div key={`${region.country || ""}-${region.region || idx}`} className="vi-geo-rank__row" role="row">
              <span role="cell" className="vi-geo-rank__rank">{idx + 1}</span>
              <span role="cell" className="vi-geo-rank__name">
                <span className="vi-geo-rank__region">{region.region || "Unknown region"}</span>
                {region.country && <span className="vi-geo-rank__country">{region.country}</span>}
              </span>
              {columns.map((c) => (
                <span
                  key={c.key}
                  role="cell"
                  data-label={c.label}
                  className={`is-num vi-geo-rank__metric${c.key === activeMetric ? " is-key" : ""}`}
                >
                  {c.format(region[c.key])}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default PlacesTopRegionsOverview;
