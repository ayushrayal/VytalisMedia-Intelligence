import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  getShopifyOverview,
  getShopifyOrders,
  getShopifyProducts,
  getShopifyCustomers,
  getShopifyLocation,
  getShopifyCompare,
} from "../services/shopify.api.js";
import PageHeader, { CachedChip } from "../../../components/shared/PageHeader.jsx";
import Button from "../../../components/ui/Button.jsx";
import MetricCard from "../../../components/ui/MetricCard.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import DateFilter from "../../meta/components/DateFilter.jsx";
import ShopifyAccountSwitcher from "../components/ShopifyAccountSwitcher.jsx";
import ShopifyLockedState from "../components/ShopifyLockedState.jsx";
import ShopifyOverviewChart from "../components/ShopifyOverviewChart.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { resolveShopifyCurrency } from "../utils/shopify-metrics.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { getErrorMessage } from "../../../utils/error.js";
import {
  calculateShopifyMetrics,
  calculateShopifyProductMetrics,
  calculateShopifyLocationMetrics,
  generateShopifyBusinessInsights,
} from "../utils/shopify-calculator.jsx";

import {
  TrendingUp,
  ShoppingCart,
  Tag,
  Users,
  XCircle,
  CreditCard,
  Truck,
  Clock3,
  Package,
  MapPin,
  SlidersHorizontal,
  X,
  RotateCcw,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
} from "lucide-react";

import rupeeImg from "../../../assets/rupee.png";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

const RupeeIcon = ({ size = 18 }) => (
  <img src={rupeeImg} alt="Rupee" style={{ width: `${size}px`, height: `${size}px`, objectFit: "contain" }} />
);

const DEFAULT_CARDS_CONFIG = [
  { id: "netSales", label: "Net Sales", visible: true, order: 1 },
  { id: "orders", label: "Total Orders", visible: true, order: 2 },
  { id: "aov", label: "Average Order Value", visible: true, order: 3 },
  { id: "grossSales", label: "Gross Sales", visible: true, order: 4 },
  { id: "discounts", label: "Total Discounts", visible: true, order: 5 },
  { id: "customers", label: "Total Customers", visible: true, order: 6 },
  { id: "prepaid", label: "Prepaid Orders", visible: true, order: 7 },
  { id: "cod", label: "COD Orders", visible: true, order: 8 },
  { id: "cancelled", label: "Cancelled Orders", visible: true, order: 9 },
];

export const ShopifyOverview = () => {
  const [overviewData, setOverviewData] = useState([]);
  const [ordersData, setOrdersData] = useState([]);
  const [productsData, setProductsData] = useState([]);
  const [customersData, setCustomersData] = useState([]);
  const [locationData, setLocationData] = useState([]);
  // Store currency from the data (Phase 3 - P3.5); INR is only the display default when no currency is present.
  const storeCurrency = resolveShopifyCurrency([...overviewData, ...ordersData]).currency;
  const [compareData, setCompareData] = useState(null);

  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  // Requests settled / started for the current load: drives the loader's phase-based progress.
  const [loadSteps, setLoadSteps] = useState({ done: 0, total: 0 });
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);
  const [dateParams, setDateParams] = useState({ datePreset: "last_7d" });

  // Accounts & Locked State
  const [isLocked, setIsLocked] = useState(false);

  // Customization Drawer State
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [draggedIdx, setDraggedIdx] = useState(null);
  const [cardsConfig, setCardsConfig] = useState(() => {
    try {
      const saved = localStorage.getItem("vytalis_shopify_card_config");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed
            .map((item, idx) => ({
              ...item,
              order: typeof item.order === "number" ? item.order : idx + 1,
            }))
            .sort((a, b) => a.order - b.order);
        }
      }
      return DEFAULT_CARDS_CONFIG;
    } catch {
      return DEFAULT_CARDS_CONFIG;
    }
  });

  const saveCardConfig = (newConfig) => {
    const indexed = newConfig.map((item, idx) => ({
      ...item,
      order: idx + 1,
    }));
    setCardsConfig(indexed);
    try {
      localStorage.setItem("vytalis_shopify_card_config", JSON.stringify(indexed));
      window.dispatchEvent(new Event("storage"));
    } catch { }
  };

  const moveCard = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= cardsConfig.length) return;
    const updated = [...cardsConfig];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    saveCardConfig(updated);
  };

  const handleAccountsLoaded = useCallback(({ accounts }) => {
    if (accounts.length === 0) {
      setIsLocked(true);
      setLoading(false);
    } else {
      setIsLocked(false);
    }
  }, []);

  const startDataRequest = useLatestRequest(["shopify"]);

  const fetchData = useCallback(async () => {
    if (isLocked) return;
    const request = startDataRequest();
    try {
      if (request.needsLoader) setLoading(true);
      setError(null);

      // Every request counts as settled whether it succeeded or failed, so one failing request can never hold the
      // progress below 100%; results of a superseded request (filter / account change) are not counted.
      const requests = [getShopifyOverview, getShopifyOrders, getShopifyProducts, getShopifyCustomers, getShopifyLocation, getShopifyCompare];
      setLoadSteps({ done: 0, total: requests.length });
      const track = (promise) =>
        promise.finally(() => {
          if (request.isCurrent()) setLoadSteps((prev) => ({ ...prev, done: Math.min(prev.done + 1, prev.total) }));
        });

      const [overviewRes, ordersRes, productsRes, customersRes, locationRes, compareRes] =
        await Promise.allSettled(requests.map((fetcher) => track(fetcher(dateParams, { signal: request.signal }))));
        if (!request.isCurrent()) return;

      if (overviewRes.status === "fulfilled" && overviewRes.value?.data) {
        setOverviewData(Array.isArray(overviewRes.value.data) ? overviewRes.value.data : []);
        setMeta(overviewRes.value.meta || null);
      } else if (overviewRes.status === "rejected") {
        throw overviewRes.reason;
      }

      if (ordersRes.status === "fulfilled" && ordersRes.value?.data) {
        setOrdersData(Array.isArray(ordersRes.value.data) ? ordersRes.value.data : []);
      }

      if (productsRes.status === "fulfilled" && productsRes.value?.data) {
        setProductsData(Array.isArray(productsRes.value.data) ? productsRes.value.data : []);
      }

      if (customersRes.status === "fulfilled" && customersRes.value?.data) {
        setCustomersData(Array.isArray(customersRes.value.data) ? customersRes.value.data : []);
      }

      if (locationRes.status === "fulfilled" && locationRes.value?.data) {
        setLocationData(Array.isArray(locationRes.value.data) ? locationRes.value.data : []);
      }

      if (compareRes.status === "fulfilled" && compareRes.value?.data) {
        setCompareData(compareRes.value.data);
      } else {
        setCompareData(null);
      }
      request.markLoaded();
    } catch (err) {
      if (!request.isCurrent() || isAbortError(err)) return;
      setError(getErrorMessage(err));
    } finally {
      if (request.isCurrent()) {
        setLoading(false);
      }
    }
  }, [dateParams, isLocked, startDataRequest]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Single Canonical Calculation Layer
  const shopifyCalculated = useMemo(() => {
    return calculateShopifyMetrics({
      overviewData,
      ordersData,
      customersData,
    });
  }, [overviewData, ordersData, customersData]);

  const totals = shopifyCalculated.totals;
  const orderBreakdown = shopifyCalculated.breakdown;
  const customerMetrics = shopifyCalculated.customerMetrics;

  const productMetrics = useMemo(() => {
    return calculateShopifyProductMetrics(productsData);
  }, [productsData]);

  const locationMetrics = useMemo(() => {
    return calculateShopifyLocationMetrics(locationData);
  }, [locationData]);

  // Deterministic Business Insights Engine
  const businessInsights = useMemo(() => {
    return generateShopifyBusinessInsights({
      totals,
      breakdown: orderBreakdown,
      customerMetrics,
      productMetrics,
      compareData,
      currency: storeCurrency,
    });
  }, [totals, orderBreakdown, customerMetrics, productMetrics, compareData, storeCurrency]);

  // Subtitle Renderer for Period Comparison Badges
  const renderTrendBadge = (metricKey) => {
    if (!compareData || !compareData.metricsMap) return null;
    const metricComp = compareData.metricsMap[metricKey];
    if (!metricComp || metricComp.percentageChange === null || metricComp.performance === "No Previous Data") {
      return null;
    }
    const pct = metricComp.percentageChange;
    if (pct === 0) {
      return <span style={{ color: "var(--vi-text-2)", fontSize: "11px", fontWeight: "500" }}>No change vs prev period</span>;
    }
    const isImproved = metricComp.performance === "Improved";
    const isDeclined = metricComp.performance === "Declined";
    const color = isImproved ? "#16A34A" : isDeclined ? "#DC2626" : "#64748B";
    const arrow = pct > 0 ? "↑" : "↓";

    return (
      <span style={{ color, fontSize: "11px", fontWeight: "600", display: "inline-flex", alignItems: "center", gap: "2px" }}>
        {arrow} {Math.abs(pct)}% vs prev period
      </span>
    );
  };

  if (isLocked) {
    return <ShopifyLockedState />;
  }

  // Map of Card Renderers
  const cardRenderers = {
    netSales: (
      <MetricCard
        key="netSales"
        title="Net Sales"
        value={formatCurrency(totals.netSales, storeCurrency)}
        subtitle={renderTrendBadge("net_sales")}
        icon={RupeeIcon}
        accentColor="#0A84FF"
      />
    ),
    orders: (
      <MetricCard
        key="orders"
        title="Total Orders"
        subtitle={
          <div>
            <div style={{ color: "var(--vi-text-2)", fontSize: "11px" }}>All store orders</div>
            {renderTrendBadge("orders")}
          </div>
        }
        value={formatNumber(totals.orders)}
        icon={ShoppingCart}
        accentColor="#2563EB"
      />
    ),
    aov: (
      <MetricCard
        key="aov"
        title="Average Order Value"
        value={formatCurrency(totals.aov, storeCurrency)}
        subtitle={renderTrendBadge("aov")}
        icon={Clock3}
        accentColor="#0A84FF"
      />
    ),
    grossSales: (
      <MetricCard
        key="grossSales"
        title="Gross Sales"
        value={formatCurrency(totals.grossSales, storeCurrency)}
        subtitle={renderTrendBadge("gross_sales")}
        icon={TrendingUp}
        accentColor="#0F172A"
      />
    ),
    discounts: (
      <MetricCard
        key="discounts"
        title="Total Discounts"
        value={formatCurrency(totals.discounts, storeCurrency)}
        subtitle={renderTrendBadge("discounts")}
        icon={Tag}
        accentColor="#8B5CF6"
      />
    ),
    customers: (
      <MetricCard
        key="customers"
        title="Total Customers"
        value={formatNumber(customerMetrics.totalCustomers)}
        subtitle={
          <div>
            <div style={{ color: "var(--vi-text-2)", fontSize: "11px" }}>Unique accounts</div>
            {renderTrendBadge("customers")}
          </div>
        }
        icon={Users}
        accentColor="#0EA5E9"
      />
    ),
    prepaid: (
      <MetricCard
        key="prepaid"
        title="Prepaid Orders"
        value={formatCurrency(orderBreakdown.prepaidValue, storeCurrency)}
        subtitle={`${orderBreakdown.prepaidCount} orders (${orderBreakdown.prepaidPct}%)`}
        icon={CreditCard}
        accentColor="#16A34A"
      />
    ),
    cod: (
      <MetricCard
        key="cod"
        title="COD Orders"
        value={formatCurrency(orderBreakdown.codValue, storeCurrency)}
        subtitle={
          orderBreakdown.codCancellationRate !== null
            ? `${orderBreakdown.codCount} orders (${orderBreakdown.codPct}%) • COD Cancel: ${orderBreakdown.codCancellationRate}%`
            : `${orderBreakdown.codCount} orders (${orderBreakdown.codPct}%)`
        }
        icon={Truck}
        accentColor="#EAB308"
      />
    ),
    cancelled: (
      <MetricCard
        key="cancelled"
        title="Cancelled Orders"
        value={formatCurrency(orderBreakdown.cancelledValue, storeCurrency)}
        subtitle={`${orderBreakdown.cancelledCount} orders (${orderBreakdown.cancelledPct}% rate)`}
        icon={XCircle}
        accentColor="#DC2626"
      />
    ),
  };

  const visibleCards = cardsConfig
    .filter((c) => c.visible)
    .sort((a, b) => a.order - b.order);

  return (
    <div className="vi-page">
      <PageHeader
        title="Shopify Overview"
        subtitle="Sales, orders, customers and delivery for the selected store and period."
        actions={
          <>
            <CachedChip cachedAt={meta?.cachedAt} icon={<Clock3 size={14} />} />
            <Button variant="secondary" onClick={() => setIsCustomizing(true)}>
              <SlidersHorizontal size={15} /> Customize
            </Button>
          </>
        }
        filters={
          <>
            <DateFilter onChange={(params) => setDateParams(params)} />
            <ShopifyAccountSwitcher onAccountChanged={() => fetchData()} onAccountsLoaded={handleAccountsLoaded} />
          </>
        }
      />

      {isDisplayLoading ? (
        <div className="vi-stack vi-stack--lg">
          <ContextualLoader isLoading={loading} failed={Boolean(error)} steps={loadSteps} onComplete={handleComplete} section="shopify-overview" minHeight="auto" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "16px" }}>
            <Skeleton height="110px" />
            <Skeleton height="110px" />
            <Skeleton height="110px" />
            <Skeleton height="110px" />
          </div>
          <Skeleton height="300px" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={fetchData} />
      ) : overviewData.length === 0 ? (
        <EmptyState title="No Shopify Overview Data Available" description="No store sales records were found for the selected date range." />
      ) : (
        <>
          {/* Customized KPI Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "16px" }}>
            {visibleCards.map((c) => cardRenderers[c.id])}
          </div>

          {/* Vytalis Deterministic Business Insights Section */}
          <div
            style={{
              backgroundColor: "var(--vi-surface)",
              borderRadius: "var(--vi-r-lg)",
              border: "1px solid var(--vi-border-strong)",
              padding: "20px",
              boxShadow: "0 1px 3px rgba(15,23,42,0.03)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
              <Sparkles size={18} color="#0A84FF" />
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "700", color: "var(--vi-text)" }}>
                Vytalis Business Insights
              </h3>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: "12px" }}>
              {businessInsights.map((insight) => {
                const isPositive = insight.type === "positive";
                const isWarning = insight.type === "warning";
                const borderColor = isPositive ? "#16A34A" : isWarning ? "#F59E0B" : "#0A84FF";
                const bgColor = isPositive ? "#F0FDF4" : isWarning ? "#FFFBEB" : "#EFF6FF";
                const iconColor = isPositive ? "#16A34A" : isWarning ? "#D97706" : "#0A84FF";

                return (
                  <div
                    key={insight.id}
                    style={{
                      backgroundColor: bgColor,
                      borderLeft: `4px solid ${borderColor}`,
                      borderRadius: "var(--vi-r-sm)",
                      padding: "12px 14px",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "10px",
                    }}
                  >
                    {isPositive ? (
                      <CheckCircle2 size={16} color={iconColor} style={{ marginTop: "2px", flexShrink: 0 }} />
                    ) : isWarning ? (
                      <AlertTriangle size={16} color={iconColor} style={{ marginTop: "2px", flexShrink: 0 }} />
                    ) : (
                      <HelpCircle size={16} color={iconColor} style={{ marginTop: "2px", flexShrink: 0 }} />
                    )}
                    <div>
                      <h4 style={{ margin: "0 0 2px 0", fontSize: "13px", fontWeight: "700", color: "var(--vi-text)" }}>
                        {insight.title}
                      </h4>
                      <p style={{ margin: 0, fontSize: "12.5px", color: "var(--vi-text-2)", lineHeight: "1.4" }}>
                        {insight.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sales & Orders Trend Visualization Chart */}
          <ShopifyOverviewChart overviewData={overviewData} currency={storeCurrency} />

          {/* Revenue Structure Callout Card */}
          <div
            style={{
              backgroundColor: "var(--vi-surface)",
              borderRadius: "var(--vi-r-lg)",
              border: "1px solid var(--vi-border-strong)",
              padding: "20px",
              boxShadow: "0 1px 3px rgba(15,23,42,0.03)",
            }}
          >
            <h3 style={{ margin: "0 0 14px 0", fontSize: "16px", fontWeight: "700", color: "var(--vi-text)" }}>
              Revenue Summary Metrics
            </h3>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))",
                gap: "16px",
                backgroundColor: "var(--vi-surface-hover)",
                padding: "16px",
                borderRadius: "var(--vi-r-lg)",
                border: "1px solid var(--vi-border-strong)",
              }}
            >
              <div style={{ textAlign: "center" }}>
                <span style={{ fontSize: "12px", color: "var(--vi-text-2)", fontWeight: "600" }}>Gross Sales</span>
                <div style={{ fontSize: "18px", fontWeight: "700", color: "var(--vi-text)", marginTop: "2px" }}>
                  {formatCurrency(totals.grossSales, storeCurrency)}
                </div>
              </div>

              <div style={{ textAlign: "center" }}>
                <span style={{ fontSize: "12px", color: "#8B5CF6", fontWeight: "600" }}>Total Discounts</span>
                <div style={{ fontSize: "18px", fontWeight: "700", color: "#8B5CF6", marginTop: "2px" }}>
                  {formatCurrency(totals.discounts, storeCurrency)}
                </div>
              </div>

              <div style={{ textAlign: "center" }}>
                <span style={{ fontSize: "12px", color: "var(--vi-blue)", fontWeight: "600" }}>Net Sales (Canonical)</span>
                <div style={{ fontSize: "18px", fontWeight: "700", color: "var(--vi-blue)", marginTop: "2px" }}>
                  {formatCurrency(totals.netSales, storeCurrency)}
                </div>
              </div>
            </div>
          </div>

          {/* Tables */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: "20px" }}>
            {/* Top Products */}
            <div style={{ backgroundColor: "var(--vi-surface)", borderRadius: "var(--vi-r-lg)", border: "1px solid var(--vi-border-strong)", padding: "20px", boxShadow: "0 1px 3px rgba(15,23,42,0.03)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
                <Package size={18} color="#0A84FF" />
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "700", color: "var(--vi-text)" }}>Top Selling Products</h3>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--vi-border-strong)", color: "var(--vi-text-2)", fontSize: "11px", textTransform: "uppercase" }}>
                      <th style={{ padding: "8px 10px" }}>Product Name</th>
                      <th style={{ padding: "8px 10px" }}>Qty Sold</th>
                      <th style={{ padding: "8px 10px", textAlign: "right" }}>Sales Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productMetrics.list.slice(0, 5).map((p, idx) => (
                      <tr key={idx} style={{ borderBottom: "1px solid var(--vi-surface-muted)" }}>
                        <td title={p.name} style={{ padding: "10px", fontWeight: "600", color: "var(--vi-text)", maxWidth: "200px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {p.name}
                        </td>
                        <td style={{ padding: "10px", color: "var(--vi-text-2)" }}>{p.quantity}</td>
                        <td style={{ padding: "10px", fontWeight: "700", color: "var(--vi-blue)", textAlign: "right" }}>
                          {formatCurrency(p.value, storeCurrency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Top Locations */}
            <div style={{ backgroundColor: "var(--vi-surface)", borderRadius: "var(--vi-r-lg)", border: "1px solid var(--vi-border-strong)", padding: "20px", boxShadow: "0 1px 3px rgba(15,23,42,0.03)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
                <MapPin size={18} color="#16A34A" />
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "700", color: "var(--vi-text)" }}>Top Shipping Locations</h3>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--vi-border-strong)", color: "var(--vi-text-2)", fontSize: "11px", textTransform: "uppercase" }}>
                      <th style={{ padding: "8px 10px" }}>City</th>
                      <th style={{ padding: "8px 10px" }}>State / Province</th>
                      <th style={{ padding: "8px 10px" }}>Qty</th>
                      <th style={{ padding: "8px 10px", textAlign: "right" }}>Net Sales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {locationMetrics.cityList.slice(0, 5).map((l, idx) => (
                      <tr key={idx} style={{ borderBottom: "1px solid var(--vi-surface-muted)" }}>
                        <td style={{ padding: "10px", fontWeight: "600", color: "var(--vi-text)" }}>{l.city}</td>
                        <td style={{ padding: "10px", color: "var(--vi-text-2)" }}>{l.province}</td>
                        <td style={{ padding: "10px", color: "var(--vi-text-2)" }}>{l.quantity}</td>
                        <td style={{ padding: "10px", fontWeight: "700", color: "var(--vi-positive)", textAlign: "right" }}>
                          {formatCurrency(l.netSales, storeCurrency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Card Customization Drawer */}
      {isCustomizing && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(15, 23, 42, 0.4)", zIndex: 1000, display: "flex", justifyContent: "flex-end" }}>
          <div style={{ backgroundColor: "var(--vi-surface)", width: "100%", maxWidth: "380px", height: "100%", padding: "24px", display: "flex", flexDirection: "column", boxShadow: "-4px 0 20px rgba(0,0,0,0.1)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h3 style={{ margin: 0, fontSize: "18px", fontWeight: "700", color: "var(--vi-text)" }}>Customize Cards</h3>
              <button onClick={() => setIsCustomizing(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--vi-text-2)" }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ margin: "0 0 16px 0", fontSize: "13px", color: "var(--vi-text-2)" }}>
              Drag or use arrows to reorder, and toggle visibility for your preferred Shopify KPI cards.
            </p>

            <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "10px" }}>
              {cardsConfig.map((item, idx) => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedIdx(idx);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedIdx !== null && draggedIdx !== idx) {
                      moveCard(draggedIdx, idx);
                      setDraggedIdx(null);
                    }
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 12px",
                    borderRadius: "var(--vi-r-sm)",
                    border: "1px solid var(--vi-border-strong)",
                    backgroundColor: draggedIdx === idx ? "#EFF6FF" : "#F8FAFC",
                    gap: "10px",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <GripVertical size={16} style={{ color: "var(--vi-text-3)", cursor: "grab", flexShrink: 0 }} />
                    <span style={{ fontSize: "13px", fontWeight: "600", color: "var(--vi-text)" }}>{item.label}</span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    {/* Up & Down Reorder Buttons */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "1px" }}>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveCard(idx, idx - 1)}
                        title="Move Up"
                        style={{
                          background: "none",
                          border: "none",
                          cursor: idx === 0 ? "not-allowed" : "pointer",
                          color: idx === 0 ? "#CBD5E1" : "#64748B",
                          padding: 0,
                          lineHeight: 1,
                        }}
                      >
                        <ChevronUp size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === cardsConfig.length - 1}
                        onClick={() => moveCard(idx, idx + 1)}
                        title="Move Down"
                        style={{
                          background: "none",
                          border: "none",
                          cursor: idx === cardsConfig.length - 1 ? "not-allowed" : "pointer",
                          color: idx === cardsConfig.length - 1 ? "#CBD5E1" : "#64748B",
                          padding: 0,
                          lineHeight: 1,
                        }}
                      >
                        <ChevronDown size={14} />
                      </button>
                    </div>

                    {/* Visibility Checkbox */}
                    <input
                      type="checkbox"
                      checked={item.visible !== false}
                      onChange={(e) => {
                        const updated = cardsConfig.map((c) =>
                          c.id === item.id ? { ...c, visible: e.target.checked } : c
                        );
                        saveCardConfig(updated);
                      }}
                      style={{ width: "16px", height: "16px", cursor: "pointer" }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div style={{ marginTop: "20px", paddingTop: "16px", borderTop: "1px solid var(--vi-border-strong)", display: "flex", justifyContent: "space-between" }}>
              <button
                type="button"
                onClick={() => saveCardConfig(DEFAULT_CARDS_CONFIG)}
                style={{ background: "none", border: "none", color: "var(--vi-negative)", fontSize: "13px", fontWeight: "600", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "4px" }}
              >
                <RotateCcw size={14} /> Reset to Default
              </button>
              <button onClick={() => setIsCustomizing(false)} style={{ backgroundColor: "var(--vi-blue)", color: "var(--vi-surface)", border: "none", padding: "8px 16px", borderRadius: "var(--vi-r-sm)", fontWeight: "600", fontSize: "13px", cursor: "pointer" }}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShopifyOverview;
