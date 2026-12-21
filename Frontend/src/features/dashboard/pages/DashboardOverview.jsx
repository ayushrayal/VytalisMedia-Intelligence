import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { getMetaOverview, getMetaCompare } from "../../meta/services/meta.api.js";
import { computeMetaOverviewTotals } from "../../meta/utils/metaTotals.js";
import { buildMetaDailySeries } from "../../meta/utils/meta-daily-series.js";
import { getShopifyOverviewBundle, getShopifyCompare } from "../../shopify/services/shopify.api.js";
import { calculateShopifyMetrics } from "../../shopify/utils/shopify-calculator.jsx";
import { buildShopifyDailySeries } from "../../shopify/utils/shopify-daily-series.js";
import useEffectivePermissions from "../../../hooks/useEffectivePermissions.js";
import { PERMISSION_KEYS } from "../../../config/permission-registry.js";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import MetricCard from "../../../components/ui/MetricCard.jsx";
import AccountSwitcher from "../../meta/components/AccountSwitcher.jsx";
import ShopifyAccountSwitcher from "../../shopify/components/ShopifyAccountSwitcher.jsx";
import DateFilter from "../../meta/components/DateFilter.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import TrendChart from "../../../components/charts/trend-chart.jsx";
import { DASHBOARD_WIDGETS } from "../../../config/dashboardWidgets.js";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";
import { http } from "../../../lib/http.js";
import BusinessDashboardCustomizer, { ALL_SHOPIFY_METRICS } from "../../../components/dashboard/BusinessDashboardCustomizer.jsx";
import {
  Wallet,
  Eye,
  ShoppingBag,
  IndianRupee,
  Users,
  MousePointer2,
  BarChart3,
  Tag,
  Target,
  TrendingUp,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  CheckCircle2,
  ArrowRight,
  Globe,
} from "lucide-react";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";
import { MetaIcon, ShopifyIcon } from "../../../components/shared/brand-icons.jsx";

/** Default Meta cards when no preference is saved (top 5). */
const DEFAULT_META_METRIC_IDS = ["amount-spent", "impressions", "purchases", "purchase-value", "reach"];

/** Default Shopify cards when no preference is saved (top 5). */
const DEFAULT_SHOPIFY_CARDS_CONFIG = [
  { id: "grossSales", label: "Gross Sales", visible: true, order: 1 },
  { id: "netSales", label: "Net Sales", visible: true, order: 2 },
  { id: "orders", label: "Total Orders", visible: true, order: 3 },
  { id: "discounts", label: "Total Discounts", visible: true, order: 4 },
  { id: "customers", label: "Total Customers", visible: true, order: 5 },
  { id: "prepaid", label: "Prepaid Orders", visible: true, order: 6 },
  { id: "cod", label: "COD Orders", visible: true, order: 7 },
  { id: "cancelled", label: "Cancelled Orders", visible: true, order: 8 },
];

/** Card id -> metric key of the compare endpoints (period vs the equal-length period before it). */
const META_COMPARE_KEYS = {
  "amount-spent": "spend",
  impressions: "impressions",
  reach: "reach",
  purchases: "purchases",
  "purchase-value": "purchase_conversion_value",
  clicks: "clicks",
  ctr: "ctr",
  cpc: "cpc",
  cpm: "cpm",
  frequency: "frequency",
  "add-to-cart": "actions_add_to_cart",
  "checkout-initiated": "actions_initiate_checkout",
  "purchase-roas": "purchase_roas",
  "cost-per-purchase": "cost_per_result",
};
const SHOPIFY_COMPARE_KEYS = {
  grossSales: "gross_sales",
  netSales: "net_sales",
  orders: "orders",
  discounts: "discounts",
  customers: "customers",
  aov: "aov",
  prepaid: "prepaid_orders",
  cod: "cod_orders",
  cancelled: "cancelled_orders",
};
/** Card id -> daily series field (additive metrics only). */
const META_SPARK = { "amount-spent": "spend", impressions: "impressions", clicks: "clicks", purchases: "purchases", "purchase-value": "purchaseValue" };
const SHOPIFY_SPARK = { grossSales: "grossSales", netSales: "netSales", orders: "orders", discounts: "discounts" };

const PRESET_LABELS = { today: "Today", yesterday: "Yesterday", last_7d: "Last 7 days", last_30d: "Last 30 days", this_month: "This month" };

const formatRange = (params) => {
  if (params?.datePreset) return PRESET_LABELS[params.datePreset] || params.datePreset;
  if (params?.dateFrom && params?.dateTo) {
    const f = (s) => new Date(`${s}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    return params.dateFrom === params.dateTo ? f(params.dateFrom) : `${f(params.dateFrom)} – ${f(params.dateTo)}`;
  }
  return "Selected period";
};

const currencySymbol = (currency) => {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR" }).formatToParts(0).find((p) => p.type === "currency")?.value || "";
  } catch {
    return "";
  }
};

const compactAxis = (prefix = "") => (n) => {
  const abs = Math.abs(n);
  const fmt = (v, d) => v.toFixed(d).replace(/\.0$/, "");
  if (abs >= 1e7) return `${prefix}${fmt(n / 1e7, 1)}Cr`;
  if (abs >= 1e5) return `${prefix}${fmt(n / 1e5, 1)}L`;
  if (abs >= 1e3) return `${prefix}${fmt(n / 1e3, abs >= 1e4 ? 0 : 1)}K`;
  return `${prefix}${Math.round(n)}`;
};

const pickChange = (map, key) => {
  const m = key && map ? map[key] : null;
  if (!m || m.performance === "No Previous Data" || m.performance === "No Current Data") return { change: null, performance: null };
  const n = Number(m.percentageChange);
  return Number.isFinite(n) ? { change: n, performance: m.performance } : { change: null, performance: null };
};

const SectionHead = ({ icon, title, to, linkLabel }) => (
  <div className="vi-section__head">
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span className="vi-kpi__icon" style={{ background: "var(--vi-surface)", boxShadow: "var(--vi-shadow-card)" }}>{icon}</span>
      <h2 className="vi-h2">{title}</h2>
    </div>
    {to && (
      <Link to={to} className="vi-link" style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13 }}>
        {linkLabel} <ArrowRight size={14} />
      </Link>
    )}
  </div>
);

/**
 * Business Overview: Meta Ads and Shopify at a glance for the selected period.
 * KPI cards follow the user's saved card preferences; changes and trends come only from real API responses.
 */
export const DashboardOverview = ({ user }) => {
  const { hasPermission } = useEffectivePermissions(user);
  const isShopifyEnabled = hasPermission(PERMISSION_KEYS.SHOPIFY_VIEW);
  const canCompareMeta = hasPermission(PERMISSION_KEYS.META_COMPARE);
  const canCompareShopify = isShopifyEnabled && hasPermission(PERMISSION_KEYS.SHOPIFY_COMPARE);

  const [dateParams, setDateParams] = useState({ datePreset: "last_7d" });
  const [metaData, setMetaData] = useState([]);
  const [metaPeriodTotals, setMetaPeriodTotals] = useState(null);
  const [metaCompare, setMetaCompare] = useState(null);
  const [shopifyBundle, setShopifyBundle] = useState({ overviewData: [], ordersData: [], customersData: [] });
  const [shopifyCompare, setShopifyCompare] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [metaSelectedMetricIds, setMetaSelectedMetricIds] = useState([]);
  const [shopifySelectedCards, setShopifySelectedCards] = useState([]);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [metaTrend, setMetaTrend] = useState("spend");
  const [shopifyTrend, setShopifyTrend] = useState("netSales");

  /** Saved Meta layout preferences (`vytalis_meta_dashboard_layout`). */
  const loadMetaPreferences = useCallback(() => {
    try {
      const stored = localStorage.getItem("vytalis_meta_dashboard_layout");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.orderedWidgetIds) && Array.isArray(parsed.visibleWidgetIds)) {
          const visibleMetrics = parsed.orderedWidgetIds.filter((id) => {
            const isVisible = parsed.visibleWidgetIds.includes(id);
            const isMetric = DASHBOARD_WIDGETS.some((w) => w.id === id && w.type === "metric");
            return isVisible && isMetric;
          });
          if (visibleMetrics.length > 0) {
            setMetaSelectedMetricIds(visibleMetrics.slice(0, 5));
            return;
          }
        }
      }
    } catch (e) {
      console.warn("Failed to load Meta preferences:", e);
    }
    setMetaSelectedMetricIds(DEFAULT_META_METRIC_IDS);
  }, []);

  /** Saved Shopify layout preferences (`vytalis_shopify_card_config`). */
  const loadShopifyPreferences = useCallback(() => {
    try {
      const stored = localStorage.getItem("vytalis_shopify_card_config");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const visible = parsed.filter((c) => c.visible !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
          if (visible.length > 0) {
            setShopifySelectedCards(visible.slice(0, 5));
            return;
          }
        }
      }
    } catch (e) {
      console.warn("Failed to load Shopify preferences:", e);
    }
    setShopifySelectedCards(DEFAULT_SHOPIFY_CARDS_CONFIG.filter((c) => c.visible).slice(0, 5));
  }, []);

  /** KPI preferences from the API, falling back to local storage and defaults. */
  const loadKpiPreferences = useCallback(async () => {
    try {
      const res = await http.get("/profile/kpi-preferences");
      if (res.data && (res.data.meta || res.data.shopify)) {
        if (Array.isArray(res.data.meta) && res.data.meta.length > 0) {
          setMetaSelectedMetricIds(res.data.meta.slice(0, 5));
        }
        if (Array.isArray(res.data.shopify) && res.data.shopify.length > 0) {
          setShopifySelectedCards(
            res.data.shopify.slice(0, 5).map((id, index) => ({
              id,
              label: ALL_SHOPIFY_METRICS.find((m) => m.id === id)?.label || id,
              visible: true,
              order: index + 1,
            }))
          );
        }
        return;
      }
    } catch {
      // Fall back to local storage and defaults.
    }
    loadMetaPreferences();
    loadShopifyPreferences();
  }, [loadMetaPreferences, loadShopifyPreferences]);

  useEffect(() => {
    loadKpiPreferences();
    const handleStorageChange = () => loadKpiPreferences();
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [loadKpiPreferences]);

  /** Meta and Shopify data in parallel. The compare calls are the same (cached) requests the Meta and Shopify
   *  Overview pages make; a failed comparison only hides the change chips. */
  const startOverviewDataRequest = useLatestRequest(["meta", "shopify"]);
  const fetchOverviewData = useCallback(async () => {
    const request = startOverviewDataRequest();
    try {
      if (request.needsLoader) setLoading(true);
      setError(null);
      const options = { signal: request.signal };
      const [metaRes, shopifyBundleRes, metaCompareRes, shopifyCompareRes] = await Promise.allSettled([
        getMetaOverview(dateParams, options),
        isShopifyEnabled ? getShopifyOverviewBundle(dateParams, options) : Promise.resolve({ overviewData: [], ordersData: [], customersData: [] }),
        canCompareMeta ? getMetaCompare(dateParams, options) : Promise.resolve(null),
        canCompareShopify ? getShopifyCompare(dateParams, options) : Promise.resolve(null),
      ]);
      if (!request.isCurrent()) return;

      if (metaRes.status === "fulfilled" && metaRes.value?.data) {
        setMetaData(Array.isArray(metaRes.value.data) ? metaRes.value.data : []);
        setMetaPeriodTotals(metaRes.value.meta?.periodTotals ?? null);
      } else {
        setMetaData([]);
        setMetaPeriodTotals(null);
      }
      setShopifyBundle(shopifyBundleRes.status === "fulfilled" && shopifyBundleRes.value ? shopifyBundleRes.value : { overviewData: [], ordersData: [], customersData: [] });
      setMetaCompare(metaCompareRes.status === "fulfilled" ? metaCompareRes.value?.data?.metricsMap || null : null);
      setShopifyCompare(shopifyCompareRes.status === "fulfilled" ? shopifyCompareRes.value?.data?.metricsMap || null : null);
      request.markLoaded();
    } catch (err) {
      if (!request.isCurrent() || isAbortError(err)) return;
      setError(err.message || "Failed to load overview analytics");
    } finally {
      if (request.isCurrent()) setLoading(false);
    }
  }, [dateParams, isShopifyEnabled, canCompareMeta, canCompareShopify, startOverviewDataRequest]);

  useEffect(() => {
    fetchOverviewData();
  }, [fetchOverviewData]);

  // ---------- Meta (canonical totals shared with Meta Overview, Phase 3 - P3.6) ----------
  const metaComputed = computeMetaOverviewTotals(metaData, metaPeriodTotals);
  const metaTotals = { ...metaComputed, currency: metaComputed.currency || "INR" };
  const metaDaily = useMemo(() => buildMetaDailySeries(metaData), [metaData]);

  const metaCalculatedMetrics = {
    "amount-spent": { title: "Amount spent", value: formatCurrency(metaTotals.spend, metaTotals.currency), icon: Wallet },
    impressions: { title: "Impressions", value: formatNumber(metaTotals.impressions), icon: Eye },
    purchases: { title: "Purchases", value: formatNumber(metaTotals.purchases), icon: ShoppingBag },
    "purchase-value": { title: "Purchase value", value: formatCurrency(metaTotals.purchaseValue, metaTotals.currency), icon: IndianRupee },
    reach: { title: "Reach", value: metaTotals.reach !== null ? formatNumber(metaTotals.reach) : "—", icon: Users },
    frequency: { title: "Frequency", value: metaTotals.frequency !== null && metaTotals.frequency !== undefined ? Number(metaTotals.frequency).toFixed(2) : "—", icon: Repeat },
    clicks: { title: "Clicks", value: formatNumber(metaTotals.clicks), icon: MousePointer2 },
    ctr: { title: "Average CTR", value: metaTotals.impressions > 0 ? formatPercentage((metaTotals.clicks / metaTotals.impressions) * 100) : "—", icon: BarChart3 },
    cpc: { title: "Average CPC", value: metaTotals.clicks > 0 ? formatCurrency(metaTotals.spend / metaTotals.clicks, metaTotals.currency) : "—", icon: Tag },
    cpm: { title: "CPM", value: metaTotals.cpm !== null ? formatCurrency(metaTotals.cpm, metaTotals.currency) : "—", icon: Tag },
    "cost-per-purchase": {
      title: "Cost per purchase",
      value: metaTotals.purchases > 0 ? formatCurrency(metaTotals.spend / metaTotals.purchases, metaTotals.currency) : "—",
      icon: Target,
    },
    "purchase-roas": { title: "Purchase ROAS", value: metaTotals.spend > 0 ? `${(metaTotals.purchaseValue / metaTotals.spend).toFixed(2)}x` : "—", icon: TrendingUp },
    "add-to-cart": { title: "Add to cart", value: formatNumber(metaTotals.addToCart), icon: ShoppingBag },
    "checkout-initiated": { title: "Checkout initiated", value: formatNumber(metaTotals.checkoutInitiated), icon: ShoppingBag },
  };

  // ---------- Shopify (canonical calculator layer) ----------
  const shopifyCalculated = calculateShopifyMetrics({
    overviewData: shopifyBundle.overviewData,
    ordersData: shopifyBundle.ordersData,
    customersData: shopifyBundle.customersData,
  });
  const shopifyCalculatedMetrics = shopifyCalculated.metricsMap;
  const shopifyDaily = useMemo(() => buildShopifyDailySeries(shopifyBundle.overviewData), [shopifyBundle.overviewData]);
  const shopifyCurrency = shopifyCalculated.currency || shopifyCalculated.totals?.currency || "INR";

  const metaSymbol = currencySymbol(metaTotals.currency);
  const shopifySymbol = currencySymbol(shopifyCurrency);
  const metaTrendConfig = {
    spend: { label: "Amount spent", money: true },
    purchaseValue: { label: "Purchase value", money: true },
    purchases: { label: "Purchases", money: false },
  }[metaTrend];
  const shopifyTrendConfig = { netSales: { label: "Net sales", money: true }, orders: { label: "Orders", money: false } }[shopifyTrend];

  const periodLabel = formatRange(dateParams);
  const kpiSkeletons = Array.from({ length: 5 }, (_, i) => <MetricCard key={i} title=" " loading />);

  return (
    <div className="vi-page">
      <PageHeader
        title="Overview"
        subtitle={`${periodLabel} · Meta Ads and Shopify performance at a glance`}
        filters={
          <>
            <AccountSwitcher onAccountSwitched={fetchOverviewData} />
            {isShopifyEnabled && <ShopifyAccountSwitcher onAccountChanged={fetchOverviewData} />}
            <DateFilter onChange={(params) => setDateParams(params)} initialPreset="last_7d" />
          </>
        }
        actions={
          <>
            <button type="button" className="vi-btn vi-btn--secondary vi-icon-btn" onClick={() => setIsCustomizerOpen(true)} title="Choose cards" aria-label="Choose cards" style={{ height: 36, width: 36 }}>
              <SlidersHorizontal size={16} />
            </button>
            <button type="button" className="vi-btn vi-btn--secondary vi-icon-btn" onClick={fetchOverviewData} title="Refresh" aria-label="Refresh" style={{ height: 36, width: 36 }}>
              <RotateCcw size={16} />
            </button>
          </>
        }
      />

      {error ? (
        <ErrorState message={error} onRetry={fetchOverviewData} />
      ) : (
        <>
          {/* Meta Ads KPIs */}
          <section className="vi-section" aria-labelledby="ov-meta">
            <SectionHead icon={<MetaIcon size={16} color="var(--vi-ink)" />} title={<span id="ov-meta">Meta Ads</span>} to="/meta/overview" linkLabel="Meta overview" />
            {loading ? (
              <div className="vi-grid vi-grid--kpi">{kpiSkeletons}</div>
            ) : metaSelectedMetricIds.length === 0 ? (
              <div className="vi-card vi-muted" style={{ fontSize: 13 }}>No Meta cards selected. Use “Choose cards” to add some.</div>
            ) : (
              <div className="vi-grid vi-grid--kpi">
                {metaSelectedMetricIds.map((id) => {
                  const m = metaCalculatedMetrics[id] || { title: id.replace(/-/g, " "), value: "—", icon: Wallet };
                  const { change, performance } = pickChange(metaCompare, META_COMPARE_KEYS[id]);
                  const field = META_SPARK[id];
                  return (
                    <MetricCard
                      key={id}
                      title={m.title}
                      value={metaData.length === 0 ? "—" : m.value}
                      icon={m.icon}
                      change={metaData.length === 0 ? null : change}
                      performance={performance}
                      spark={field && metaDaily.length > 1 ? metaDaily.map((d) => d[field]) : undefined}
                    />
                  );
                })}
              </div>
            )}
          </section>

          {/* Shopify KPIs */}
          {isShopifyEnabled && (
            <section className="vi-section" aria-labelledby="ov-shopify">
              <SectionHead icon={<ShopifyIcon size={16} color="var(--vi-ink)" />} title={<span id="ov-shopify">Shopify</span>} to="/shopify/overview" linkLabel="Shopify overview" />
              {loading ? (
                <div className="vi-grid vi-grid--kpi">{kpiSkeletons}</div>
              ) : shopifySelectedCards.length === 0 ? (
                <div className="vi-card vi-muted" style={{ fontSize: 13 }}>No Shopify cards selected. Use “Choose cards” to add some.</div>
              ) : (
                <div className="vi-grid vi-grid--kpi">
                  {shopifySelectedCards.map((card) => {
                    const m = shopifyCalculatedMetrics[card.id] || { title: card.label || card.id, value: "—", icon: ShoppingBag };
                    const { change, performance } = pickChange(shopifyCompare, SHOPIFY_COMPARE_KEYS[card.id]);
                    const field = SHOPIFY_SPARK[card.id];
                    return (
                      <MetricCard
                        key={card.id}
                        title={card.label || m.title}
                        value={shopifyCalculated.hasData ? m.value : "—"}
                        subtitle={shopifyCalculated.hasData && change === null ? m.subtitle : undefined}
                        icon={m.icon}
                        change={shopifyCalculated.hasData ? change : null}
                        performance={performance}
                        spark={field && shopifyDaily.length > 1 ? shopifyDaily.map((d) => d[field]) : undefined}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Trends */}
          <div className="vi-grid vi-grid--2">
            <section className="vi-card" aria-labelledby="ov-meta-trend">
              <div className="vi-card__head">
                <div>
                  <h3 className="vi-card__title" id="ov-meta-trend">Meta Ads trend</h3>
                  <p className="vi-card__subtitle">Daily {metaTrendConfig.label.toLowerCase()} · {periodLabel}</p>
                </div>
                <div className="vi-segmented" role="group" aria-label="Meta metric">
                  {[
                    ["spend", "Spend"],
                    ["purchaseValue", "Value"],
                    ["purchases", "Purchases"],
                  ].map(([key, label]) => (
                    <button key={key} type="button" className="vi-segmented__item" aria-pressed={metaTrend === key} onClick={() => setMetaTrend(key)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {loading ? (
                <div className="vi-skeleton" style={{ height: 220 }} />
              ) : (
                <TrendChart
                  points={metaDaily.map((d) => ({ label: d.date, value: d[metaTrend] }))}
                  type="area"
                  color="var(--vi-chart-1)"
                  seriesLabel={metaTrendConfig.label}
                  formatValue={(n) => (metaTrendConfig.money ? formatCurrency(n, metaTotals.currency) : formatNumber(n))}
                  formatAxis={compactAxis(metaTrendConfig.money ? metaSymbol : "")}
                  emptyText="No Meta Ads data for this period"
                />
              )}
            </section>

            {isShopifyEnabled ? (
              <section className="vi-card" aria-labelledby="ov-shopify-trend">
                <div className="vi-card__head">
                  <div>
                    <h3 className="vi-card__title" id="ov-shopify-trend">Shopify sales trend</h3>
                    <p className="vi-card__subtitle">Daily {shopifyTrendConfig.label.toLowerCase()} · {periodLabel}</p>
                  </div>
                  <div className="vi-segmented" role="group" aria-label="Shopify metric">
                    {[
                      ["netSales", "Net sales"],
                      ["orders", "Orders"],
                    ].map(([key, label]) => (
                      <button key={key} type="button" className="vi-segmented__item" aria-pressed={shopifyTrend === key} onClick={() => setShopifyTrend(key)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {loading ? (
                  <div className="vi-skeleton" style={{ height: 220 }} />
                ) : (
                  <TrendChart
                    points={shopifyDaily.map((d) => ({ label: d.date, value: d[shopifyTrend] }))}
                    type="bar"
                    color="var(--vi-chart-2)"
                    seriesLabel={shopifyTrendConfig.label}
                    formatValue={(n) => (shopifyTrendConfig.money ? formatCurrency(n, shopifyCurrency) : formatNumber(n))}
                    formatAxis={compactAxis(shopifyTrendConfig.money ? shopifySymbol : "")}
                    emptyText="No Shopify orders for this period"
                  />
                )}
              </section>
            ) : null}
          </div>

          {/* Google Ads (not available yet) */}
          <div className="vi-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", padding: "14px 18px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span className="vi-kpi__icon" aria-hidden="true">
                <Globe size={15} />
              </span>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Google Ads</div>
                <div className="vi-caption">Google Ads analytics will appear here once the integration is available.</div>
              </div>
            </div>
            <span className="vi-badge">Coming soon</span>
          </div>
        </>
      )}

      {toastMessage && (
        <div className="vi-toast" role="status">
          <CheckCircle2 size={16} color="#4ade80" />
          <span>{toastMessage}</span>
        </div>
      )}

      <BusinessDashboardCustomizer
        isOpen={isCustomizerOpen}
        onClose={() => setIsCustomizerOpen(false)}
        isShopifyEnabled={isShopifyEnabled}
        initialMeta={metaSelectedMetricIds}
        initialShopify={shopifySelectedCards.map((c) => (typeof c === "string" ? c : c.id))}
        onSave={({ meta, shopify }) => {
          setMetaSelectedMetricIds(meta);
          setShopifySelectedCards(
            shopify.map((id, index) => ({
              id,
              label: ALL_SHOPIFY_METRICS.find((m) => m.id === id)?.label || id,
              visible: true,
              order: index + 1,
            }))
          );
          setToastMessage("Dashboard updated");
          setTimeout(() => setToastMessage(""), 3500);
        }}
      />
    </div>
  );
};

export default DashboardOverview;
