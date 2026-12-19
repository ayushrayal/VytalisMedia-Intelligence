import React from "react";
import { Wallet, ArrowRight, Megaphone, Layers, PieChart } from "lucide-react";
import MetricCard from "../ui/MetricCard.jsx";
import TrendChart from "../charts/trend-chart.jsx";
import { formatCurrency } from "../../utils/formatCurrency.js";
import { formatNumber } from "../../utils/formatNumber.js";
import { formatPercentage } from "../../utils/formatPercentage.js";

const TREND_METRICS = [
  { id: "spend", label: "Spend" },
  { id: "value", label: "Purchase value" },
  { id: "purchases", label: "Purchases" },
];

/** Ranked list card (top campaigns / ad sets). Rows show real API values only. */
const RankedListCard = ({ icon: Icon, title, rows, emptyText, onViewAll, currency }) => (
  <div className="vi-card vi-card--flush" style={{ display: "flex", flexDirection: "column" }}>
    <div className="vi-card__head" style={{ padding: "18px 20px 8px", marginBottom: 0, flexDirection: "row", alignItems: "center" }}>
      <div className="vi-row vi-row--nowrap" style={{ gap: 10 }}>
        <span className="vi-icon-tile" style={{ width: 32, height: 32, borderRadius: 10 }}>
          <Icon size={16} />
        </span>
        <h3 className="vi-card__title">{title}</h3>
      </div>
      <button type="button" className="vi-link" onClick={onViewAll} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13 }}>
        View all <ArrowRight size={13} />
      </button>
    </div>
    {rows.length === 0 ? (
      <div className="vi-empty-inline">{emptyText}</div>
    ) : (
      <div style={{ padding: "0 8px 10px" }}>
        <div className="vi-rank__head">
          <span>Name</span>
          <span className="is-num">Spend</span>
          <span className="is-num">Purch.</span>
        </div>
        {rows.map((r, idx) => (
          <div key={`${r.name}-${idx}`} className="vi-rank__row">
            <span className="vi-rank__name">
              <span className="vi-rank__pos">{idx + 1}</span>
              <span className="vi-truncate" title={r.name}>
                {r.name}
              </span>
            </span>
            <span className="is-num vi-rank__spend">{formatCurrency(r.spend, currency)}</span>
            <span className="is-num vi-rank__sub">{formatNumber(r.purchases)}</span>
          </div>
        ))}
      </div>
    )}
  </div>
);

/** Donut with legend for the placements/region split (shares of real spend). */
const DonutCard = ({ items, colors, currency }) => {
  const r = 38;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="vi-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="vi-row vi-row--nowrap" style={{ gap: 10 }}>
        <span className="vi-icon-tile" style={{ width: 32, height: 32, borderRadius: 10 }}>
          <PieChart size={16} />
        </span>
        <h3 className="vi-card__title">Spend by placement</h3>
      </div>
      {items.length === 0 ? (
        <div className="vi-empty-inline">No placement data for this period.</div>
      ) : (
        <div className="vi-donut">
          <svg viewBox="0 0 100 100" width="132" height="132" role="img" aria-label="Spend share by placement">
            <circle cx="50" cy="50" r={r} fill="none" stroke="var(--vi-surface-muted)" strokeWidth="12" />
            {items.map((item, idx) => {
              const len = (Math.max(0, item.pct) / 100) * c;
              const el = (
                <circle
                  key={item.name}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke={colors[idx % colors.length]}
                  strokeWidth="12"
                  strokeDasharray={`${Math.max(0, len - 1.2)} ${c}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 50 50)"
                />
              );
              offset += len;
              return el;
            })}
          </svg>
          <div className="vi-legend-list">
            {items.map((item, idx) => (
              <div key={item.name} className="vi-legend-list__row">
                <span className="vi-legend-list__name">
                  <span className="vi-legend__swatch" style={{ background: colors[idx % colors.length] }} />
                  <span className="vi-truncate" title={item.name}>
                    {item.name}
                  </span>
                </span>
                <span className="vi-legend-list__pct">{item.pct.toFixed(1)}%</span>
                <span className="vi-legend-list__val">{formatCurrency(item.spend, currency)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * One widget of the customisable Meta Overview dashboard (KPI card, trend chart, ranked lists, placement split).
 */
export const DashboardWidget = ({
  widget,
  totals,
  overallCostPerResult,
  overallPurchaseRoas,
  avgCtr,
  avgCpc,
  sparklines,
  trendChanges,
  trendPerformance = {},
  trendPoints,
  trendMetric,
  setTrendMetric,
  topCampaigns,
  topAdsets,
  placementsBreakdown,
  placementColors,
  navigate,
}) => {
  const IconComp = widget.icon;

  // 1. METRIC TYPE WIDGETS
  if (widget.type === "metric") {
    let formattedVal = "—";
    let changeVal = null;
    let changeKey = null;
    let sparklineData = [];

    switch (widget.id) {
      case "amount-spent":
        formattedVal = formatCurrency(totals.spend, totals.currency);
        changeVal = trendChanges.spend;
        changeKey = "spend";
        sparklineData = sparklines.spends;
        break;
      case "impressions":
        formattedVal = formatNumber(totals.impressions);
        changeVal = trendChanges.impressions;
        changeKey = "impressions";
        sparklineData = sparklines.imps;
        break;
      case "purchases":
        formattedVal = formatNumber(totals.purchases);
        changeVal = trendChanges.purchases;
        changeKey = "purchases";
        sparklineData = sparklines.purchs;
        break;
      case "purchase-value":
        formattedVal = formatCurrency(totals.purchaseValue, totals.currency);
        changeVal = trendChanges.value;
        changeKey = "value";
        sparklineData = sparklines.vals;
        break;
      case "reach":
        formattedVal = formatNumber(totals.reach);
        changeVal = trendChanges.reach;
        changeKey = "reach";
        sparklineData = sparklines.reach;
        break;
      case "clicks":
        formattedVal = formatNumber(totals.clicks);
        changeVal = trendChanges.clicks;
        changeKey = "clicks";
        sparklineData = sparklines.clicks;
        break;
      case "ctr":
        formattedVal = formatPercentage(avgCtr);
        break;
      case "cpc":
        formattedVal = formatCurrency(avgCpc, totals.currency);
        break;
      case "cost-per-purchase":
        formattedVal = overallCostPerResult !== null ? formatCurrency(overallCostPerResult, totals.currency) : "—";
        break;
      case "purchase-roas":
        formattedVal = overallPurchaseRoas !== null ? `${overallPurchaseRoas.toFixed(2)}x` : "—";
        break;
      case "add-to-cart":
        formattedVal = totals.addToCart !== null && totals.addToCart !== undefined ? formatNumber(totals.addToCart) : "—";
        break;
      case "checkout-initiated":
        formattedVal = totals.checkoutInitiated !== null && totals.checkoutInitiated !== undefined ? formatNumber(totals.checkoutInitiated) : "—";
        break;
      case "unique-outbound-ctr":
        formattedVal = totals.uniqueOutboundCtr !== null && totals.uniqueOutboundCtr !== undefined ? formatPercentage(totals.uniqueOutboundCtr) : "—";
        break;
      case "cpm":
        formattedVal = totals.cpm !== null && totals.cpm !== undefined ? formatCurrency(totals.cpm, totals.currency) : "—";
        break;
      default:
        break;
    }

    return (
      <MetricCard
        title={widget.title}
        value={formattedVal}
        icon={IconComp || Wallet}
        change={changeVal}
        performance={changeKey ? trendPerformance[changeKey] : undefined}
        spark={sparklineData && sparklineData.length > 1 ? sparklineData : undefined}
      />
    );
  }

  // 2. PERFORMANCE TREND CHART WIDGET
  if (widget.id === "performance-trend") {
    const isMoney = trendMetric !== "purchases";
    const fmt = (n) => (isMoney ? formatCurrency(n, totals.currency) : formatNumber(n));
    const label = TREND_METRICS.find((m) => m.id === trendMetric)?.label || "";
    return (
      <div className="vi-card">
        <div className="vi-card__head">
          <div>
            <h3 className="vi-card__title">Performance trend</h3>
            <p className="vi-card__subtitle">Daily {label.toLowerCase()} across the selected period</p>
          </div>
          <div className="vi-segmented" role="tablist" aria-label="Trend metric">
            {TREND_METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={trendMetric === m.id}
                className={`vi-segmented__item${trendMetric === m.id ? " is-active" : ""}`}
                onClick={() => setTrendMetric(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <TrendChart
          points={trendPoints.map((pt) => ({ label: pt.date, value: pt.value }))}
          type="area"
          height={260}
          formatValue={fmt}
          seriesLabel={label}
        />
      </div>
    );
  }

  // 3. TOP CAMPAIGNS
  if (widget.id === "top-campaigns") {
    return (
      <RankedListCard
        icon={Megaphone}
        title="Top campaigns"
        currency={totals.currency}
        emptyText="No campaign data for this period."
        onViewAll={() => navigate("/meta/campaigns")}
        rows={topCampaigns.map((camp) => ({
          name: camp.campaign || camp.campaign_name || "Unnamed campaign",
          spend: Number(camp.spend || 0),
          purchases: Number(camp.purchases ?? camp.actions_omni_purchase ?? 0),
        }))}
      />
    );
  }

  // 4. TOP AD SETS
  if (widget.id === "top-adsets") {
    return (
      <RankedListCard
        icon={Layers}
        title="Top ad sets"
        currency={totals.currency}
        emptyText="No ad set data for this period."
        onViewAll={() => navigate("/meta/adsets")}
        rows={topAdsets.map((adset) => ({
          name: adset.adset_name || adset.adset || "Unnamed ad set",
          spend: Number(adset.spend || 0),
          purchases: Number(adset.purchases ?? adset.actions_omni_purchase ?? 0),
        }))}
      />
    );
  }

  // 5. PLACEMENTS
  if (widget.id === "placements-breakdown") {
    return <DonutCard items={placementsBreakdown} colors={placementColors} currency={totals.currency} />;
  }

  return null;
};

export default DashboardWidget;
