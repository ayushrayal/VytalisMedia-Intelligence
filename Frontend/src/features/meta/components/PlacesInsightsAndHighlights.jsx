import React from "react";
import { Award, Zap, Lightbulb, TrendingUp, AlertTriangle } from "lucide-react";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";

/** Compact summary card for one region (best CTR / lowest CPC). */
const RegionSummary = ({ icon: Icon, eyebrow, tag, region, stats, emptyText }) => (
  <section className="vi-card vi-geo-summary">
    <div className="vi-geo-summary__head">
      <span className="vi-geo-summary__eyebrow">
        <Icon size={15} aria-hidden="true" /> {eyebrow}
      </span>
      <span className="vi-badge">{tag}</span>
    </div>
    {region ? (
      <>
        <div className="vi-geo-summary__name">
          {region.region}
          {region.country && <span className="vi-geo-summary__country">{region.country}</span>}
        </div>
        <dl className="vi-geo-summary__stats">
          {stats.map((s) => (
            <div key={s.label} className={s.key ? "is-key" : undefined}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      </>
    ) : (
      <div className="vi-empty-inline">{emptyText}</div>
    )}
  </section>
);

/** Region list used by "Top performing" and "Needs attention" (no tinted boxes; status shows on the CTR value). */
const RegionList = ({ icon: Icon, title, subtitle, tone, rows, emptyText, currency }) => (
  <section className="vi-card">
    <div className="vi-card__head">
      <div>
        <h2 className="vi-card__title vi-geo-title">
          <Icon size={16} aria-hidden="true" className={`vi-geo-title__icon is-${tone}`} /> {title}
        </h2>
        {subtitle && <p className="vi-card__subtitle">{subtitle}</p>}
      </div>
    </div>
    {rows.length === 0 ? (
      <div className="vi-empty-inline">{emptyText}</div>
    ) : (
      <ul className="vi-geo-list">
        {rows.map((r, idx) => (
          <li key={`${r.region}-${idx}`} className="vi-geo-list__row">
            <span className="vi-geo-list__main">
              <span className="vi-geo-list__name">{r.region}</span>
              <span className="vi-geo-list__sub">Spend {formatCurrency(r.spend, currency)}</span>
            </span>
            <span className="vi-geo-list__side">
              <span className={`vi-geo-list__value is-${tone}`}>{formatPercentage(r.ctr)} CTR</span>
              <span className="vi-geo-list__sub">CPC {formatCurrency(r.cpc, currency)}</span>
            </span>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/** Best performing (highest CTR) and most efficient (lowest CPC) regions, side by side. */
export const PlacesHighlights = ({ bestRegion = null, efficientRegion = null, currency = "INR" }) => (
  <div className="vi-grid vi-grid--2">
    <RegionSummary
      icon={Award}
      eyebrow="Best performing region"
      tag="Highest CTR"
      region={bestRegion}
      emptyText="No regional data available."
      stats={
        bestRegion
          ? [
              { label: "CTR", value: formatPercentage(bestRegion.ctr), key: true },
              { label: "CPC", value: formatCurrency(bestRegion.cpc, currency) },
              { label: "Clicks", value: formatNumber(bestRegion.clicks) },
              { label: "Spend", value: formatCurrency(bestRegion.spend, currency) },
            ]
          : []
      }
    />
    <RegionSummary
      icon={Zap}
      eyebrow="Most efficient region"
      tag="Lowest CPC"
      region={efficientRegion}
      emptyText="No efficiency data available."
      stats={
        efficientRegion
          ? [
              { label: "CPC", value: formatCurrency(efficientRegion.cpc, currency), key: true },
              { label: "CTR", value: formatPercentage(efficientRegion.ctr) },
              { label: "Clicks", value: formatNumber(efficientRegion.clicks) },
              { label: "Spend", value: formatCurrency(efficientRegion.spend, currency) },
            ]
          : []
      }
    />
  </div>
);

/** Geographic insights plus the top-performing and needs-attention lists, in one row on wide screens. */
export const PlacesInsights = ({ insights = [], topRegionsList = [], needsAttentionList = [], currency = "INR" }) => (
  <div className="vi-grid vi-geo-insights">
    <section className="vi-card">
      <div className="vi-card__head">
        <h2 className="vi-card__title vi-geo-title">
          <Lightbulb size={16} aria-hidden="true" className="vi-geo-title__icon is-accent" /> Geographic insights
        </h2>
      </div>
      {insights.length === 0 ? (
        <div className="vi-empty-inline">No insights available.</div>
      ) : (
        <ul className="vi-geo-notes">
          {insights.map((insight, idx) => (
            <li key={idx}>{insight}</li>
          ))}
        </ul>
      )}
    </section>
    <RegionList
      icon={TrendingUp}
      title="Top performing regions"
      tone="positive"
      rows={topRegionsList}
      emptyText="No data available."
      currency={currency}
    />
    <RegionList
      icon={AlertTriangle}
      title="Needs attention"
      subtitle="High spend, low CTR"
      tone="warning"
      rows={needsAttentionList}
      emptyText="All high-spend regions are delivering healthy performance."
      currency={currency}
    />
  </div>
);

/**
 * PlacesInsightsAndHighlights Component (kept for compatibility): highlights followed by insights.
 */
export const PlacesInsightsAndHighlights = ({ bestRegion = null, efficientRegion = null, insights = [], topRegionsList = [], needsAttentionList = [], currency = "INR" }) => (
  <div className="vi-stack vi-stack--lg">
    <PlacesHighlights bestRegion={bestRegion} efficientRegion={efficientRegion} currency={currency} />
    <PlacesInsights insights={insights} topRegionsList={topRegionsList} needsAttentionList={needsAttentionList} currency={currency} />
  </div>
);

export default PlacesInsightsAndHighlights;
