import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { getMetaOverview, getCampaigns, getAdsets, getPlaces, getMetaCompare } from "../services/meta.api.js";
import { computeMetaOverviewTotals, pickPercentageChange } from "../utils/metaTotals.js";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import AccountSwitcher from "../components/AccountSwitcher.jsx";
import DateFilter from "../components/DateFilter.jsx";
import SpendFilter from "../components/SpendFilter.jsx";
import DailyBreakdown from "../components/DailyBreakdown/DailyBreakdown.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import Button from "../../../components/ui/Button.jsx";
import { useDashboardLayout } from "../../../hooks/useDashboardLayout.js";
import DashboardGrid from "../../../components/dashboard/DashboardGrid.jsx";
import DashboardCustomizer from "../../../components/dashboard/DashboardCustomizer.jsx";
import { SlidersHorizontal, RefreshCw, Clock3 } from "lucide-react";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";
import { getErrorMessage } from "../../../utils/error.js";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

/**
 * Format raw date string ("2026-08-11") into short date ("Aug 11").
 */
const formatShortDate = (rawDateStr) => {
  if (!rawDateStr) return "";
  try {
    const parts = String(rawDateStr).trim().split("-");
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(Date.UTC(year, month, day));
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    }
    const d = new Date(rawDateStr);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }
    return rawDateStr;
  } catch {
    return rawDateStr;
  }
};

/**
 * MetaOverview Orchestration Component.
 * Integrates premium customizable dashboard grid, right drawer settings,
 * date/account filters, and preserved analytics data logic.
 */
export const MetaOverview = () => {
  const navigate = useNavigate();

  // Custom Dashboard Layout Hook
  const {
    orderedIds,
    visibleIds,
    visibleWidgets,
    isCustomizing,
    savedBadge,
    openCustomizer,
    closeCustomizer,
    toggleWidget,
    moveWidget,
    resetToDefault,
  } = useDashboardLayout();

  // State Management
  const [overviewData, setOverviewData] = useState([]);
  const [campaignsData, setCampaignsData] = useState([]);
  const [adsetsData, setAdsetsData] = useState([]);
  const [placesData, setPlacesData] = useState([]);
  const [meta, setMeta] = useState(null);
  // Current period vs the equal-length previous period (same comparison the Shopify Overview uses)
  const [compareMetrics, setCompareMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Filters
  const [dateParams, setDateParams] = useState({ datePreset: "last_7d" });
  const [spendFilter, setSpendFilter] = useState("all");

  // Trend Metric Selector ("spend" | "value" | "purchases")
  const [trendMetric, setTrendMetric] = useState("spend");
  const [hoveredPointIndex, setHoveredPointIndex] = useState(null);

  // Responsive Window Width for Dynamic X-Axis Labels
  const [windowWidth, setWindowWidth] = useState(
    typeof window !== "undefined" ? window.innerWidth : 1200
  );

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Parallel Data Fetching for All Meta Datasets
  const startDataRequest = useLatestRequest(["meta"]);
  const fetchData = useCallback(
    async (isManualRefresh = false) => {
      const request = startDataRequest();
      try {
        if (isManualRefresh) setRefreshing(true);
        else if (request.needsLoader) setLoading(true);
        setError(null);

        const [overviewRes, campaignsRes, adsetsRes, placesRes, compareRes] = await Promise.allSettled([
          getMetaOverview(dateParams, { signal: request.signal, fresh: isManualRefresh }),
          getCampaigns(dateParams, { signal: request.signal, fresh: isManualRefresh }),
          getAdsets(dateParams, { signal: request.signal, fresh: isManualRefresh }),
          getPlaces(dateParams, { signal: request.signal, fresh: isManualRefresh }),
          getMetaCompare(dateParams, { signal: request.signal, fresh: isManualRefresh }),
        ]);
        if (!request.isCurrent()) return;

        // A failed comparison only hides the "vs prev period" badges (partial failure).
        setCompareMetrics(
          compareRes.status === "fulfilled" && compareRes.value?.data?.metricsMap ? compareRes.value.data.metricsMap : null
        );

        if (overviewRes.status === "fulfilled" && overviewRes.value?.data) {
          setOverviewData(Array.isArray(overviewRes.value.data) ? overviewRes.value.data : []);
          setMeta(overviewRes.value.meta || null);
        } else if (overviewRes.status === "rejected") {
          throw overviewRes.reason;
        }

        if (campaignsRes.status === "fulfilled" && campaignsRes.value?.data) {
          setCampaignsData(Array.isArray(campaignsRes.value.data) ? campaignsRes.value.data : []);
        }

        if (adsetsRes.status === "fulfilled" && adsetsRes.value?.data) {
          setAdsetsData(Array.isArray(adsetsRes.value.data) ? adsetsRes.value.data : []);
        }

        if (placesRes.status === "fulfilled" && placesRes.value?.data) {
          setPlacesData(Array.isArray(placesRes.value.data) ? placesRes.value.data : []);
        }
        request.markLoaded();
      } catch (err) {
        if (!request.isCurrent() || isAbortError(err)) return;
        setError(getErrorMessage(err));
      } finally {
        if (request.isCurrent()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [dateParams, startDataRequest]
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Derived Filtered Overview Array
  const filteredOverviewData = useMemo(() => {
    return overviewData.filter((row) => {
      const numericSpend = Number(row.spend || 0);
      return spendFilter === "all" || numericSpend >= Number(spendFilter);
    });
  }, [overviewData, spendFilter]);

  // Daily records sorted by date ascending for trend chart
  const sortedTrendData = useMemo(() => {
    return [...filteredOverviewData].sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
  }, [filteredOverviewData]);

  // Total Aggregations (Phase 3 - P3.1): canonical helper shared with the Business dashboard. Additive metrics are
  // summed over days, ratios come from those sums (CPM = spend / impressions x 1000, not the last day's CPM), and
  // reach / frequency / unique outbound CTR come from the period-level totals (people are not added up across days).
  const totals = useMemo(() => {
    const t = computeMetaOverviewTotals(overviewData, meta?.periodTotals);
    // Currency comes from the ad account; INR is only the legacy display default when Meta returns none.
    return { ...t, currency: t.currency || "INR" };
  }, [overviewData, meta]);

  const currency = totals.currency;

  // Derived Ratios
  const overallCostPerResult = totals.costPerPurchase;
  const overallPurchaseRoas = totals.purchaseRoas;
  const avgCtr = totals.ctr ?? 0;
  const avgCpc = totals.cpc ?? 0;

  // Trend Sparklines Data
  const sparklines = useMemo(() => {
    const spends = sortedTrendData.map((d) => Number(d.spend || 0));
    const imps = sortedTrendData.map((d) => Number(d.impressions || 0));
    const purchs = sortedTrendData.map((d) => Number(d.purchases ?? d.actions_omni_purchase ?? 0));
    const vals = sortedTrendData.map((d) => Number(d.purchase_conversion_value ?? d.action_values_omni_purchase ?? 0));
    const reach = sortedTrendData.map((d) => Number(d.reach || 0));
    const clicks = sortedTrendData.map((d) => Number(d.clicks || 0));
    return { spends, imps, purchs, vals, reach, clicks };
  }, [sortedTrendData]);

  // "% vs prev period" (Phase 3): the selected period vs the equal-length period immediately before it, from the
  // comparison endpoint. (Previously this compared the second half of the selected range with its first half.)
  const trendChanges = useMemo(
    () => ({
      spend: pickPercentageChange(compareMetrics, "spend"),
      impressions: pickPercentageChange(compareMetrics, "impressions"),
      purchases: pickPercentageChange(compareMetrics, "purchases"),
      value: pickPercentageChange(compareMetrics, "purchase_conversion_value"),
      reach: pickPercentageChange(compareMetrics, "reach"),
      clicks: pickPercentageChange(compareMetrics, "clicks"),
    }),
    [compareMetrics]
  );

  // Trend Chart Point Calculations
  const trendPoints = useMemo(() => {
    if (sortedTrendData.length === 0) return [];
    return sortedTrendData.map((row) => {
      let val = 0;
      if (trendMetric === "spend") val = Number(row.spend || 0);
      else if (trendMetric === "value") val = Number(row.purchase_conversion_value ?? row.action_values_omni_purchase ?? 0);
      else if (trendMetric === "purchases") val = Number(row.purchases ?? row.actions_omni_purchase ?? 0);
      return { date: row.date, value: val, row };
    });
  }, [sortedTrendData, trendMetric]);

  const maxTrendVal = useMemo(() => {
    if (trendPoints.length === 0) return 1;
    const max = Math.max(...trendPoints.map((p) => p.value));
    return max > 0 ? max : 1;
  }, [trendPoints]);

  // Dynamically Thinned X-Axis Label Indices
  const visibleLabelIndices = useMemo(() => {
    const total = trendPoints.length;
    if (total === 0) return [];

    let maxLabels = 7;
    if (windowWidth < 480) maxLabels = 4;
    else if (windowWidth < 768) maxLabels = 5;
    else if (windowWidth < 1024) maxLabels = 6;

    if (total <= maxLabels) {
      return Array.from({ length: total }, (_, i) => i);
    }

    const stride = Math.ceil((total - 1) / (maxLabels - 1));
    const indices = [];
    for (let i = 0; i < total; i += stride) {
      indices.push(i);
    }

    if (indices[indices.length - 1] !== total - 1) {
      if (total - 1 - indices[indices.length - 1] < Math.floor(stride / 2)) {
        indices[indices.length - 1] = total - 1;
      } else {
        indices.push(total - 1);
      }
    }

    return indices;
  }, [trendPoints.length, windowWidth]);

  // Top 5 Campaigns sorted by spend
  const topCampaigns = useMemo(() => {
    return [...campaignsData]
      .sort((a, b) => Number(b.spend || 0) - Number(a.spend || 0))
      .slice(0, 5);
  }, [campaignsData]);

  // Top 5 Ad Sets sorted by spend
  const topAdsets = useMemo(() => {
    return [...adsetsData]
      .sort((a, b) => Number(b.spend || 0) - Number(a.spend || 0))
      .slice(0, 5);
  }, [adsetsData]);

  // Placements / Regional Breakdown Data for Donut Chart
  const placementsBreakdown = useMemo(() => {
    if (!placesData || placesData.length === 0) return [];
    const aggregated = {};
    let totalSpendAll = 0;

    placesData.forEach((row) => {
      const name = row.region || row.country || row.publisher_platform || row.placement || "Other";
      const spend = Number(row.spend || 0);
      aggregated[name] = (aggregated[name] || 0) + spend;
      totalSpendAll += spend;
    });

    const items = Object.entries(aggregated)
      .map(([name, spend]) => ({
        name,
        spend,
        pct: totalSpendAll > 0 ? (spend / totalSpendAll) * 100 : 0,
      }))
      .sort((a, b) => b.spend - a.spend);

    if (items.length <= 4) return items;

    const top3 = items.slice(0, 3);
    const othersSpend = items.slice(3).reduce((sum, item) => sum + item.spend, 0);
    const othersPct = totalSpendAll > 0 ? (othersSpend / totalSpendAll) * 100 : 0;

    return [...top3, { name: "Other Placements", spend: othersSpend, pct: othersPct }];
  }, [placesData]);

  const placementColors = ["#0A84FF", "#16A34A", "#6366F1", "#F59E0B"];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* 1. PAGE HEADER & TOOLBAR */}
      <div>
        <div>
          <h1 style={{ margin: 0, fontSize: "26px", fontWeight: "700", color: "#0F172A", letterSpacing: "-0.4px", lineHeight: "1.2" }}>
            Meta Overview
          </h1>
          <p style={{ margin: "4px 0 0 0", fontSize: "14px", color: "#64748B" }}>
            Track and analyze your Meta (Facebook & Instagram) ad performance.
          </p>
        </div>

        {/* Toolbar Container */}
        <div
          style={{
            marginTop: "20px",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          {/* Left Filters Group */}
          <div style={{ display: "flex", alignItems: "flex-end", gap: "12px", flexWrap: "wrap" }}>
            <DateFilter onChange={(params) => setDateParams(params)} />
            <AccountSwitcher onAccountSwitched={() => fetchData(false)} />
            <SpendFilter value={spendFilter} onChange={setSpendFilter} />
          </div>

          {/* Right Actions Group: Customize (20px gap) Refresh (8px gap) Cached */}
          <div style={{ display: "flex", alignItems: "flex-end", gap: "8px" }}>
            {/* Customize Button */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginRight: "12px" }}>
              <label style={{ fontSize: "12px", color: "transparent", userSelect: "none", lineHeight: 1 }}>
                Action
              </label>
              <button
                type="button"
                onClick={openCustomizer}
                aria-label="Customize Dashboard"
                style={{
                  height: "44px",
                  padding: "0 14px",
                  borderRadius: "9px",
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #0A84FF",
                  color: "#0A84FF",
                  fontSize: "13.5px",
                  fontWeight: "600",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  transition: "all 0.15s ease",
                  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.03)",
                  outline: "none",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = "rgba(10, 132, 255, 0.06)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "#FFFFFF";
                }}
              >
                <SlidersHorizontal size={16} color="#0A84FF" />
                Customize
              </button>
            </div>

            {/* Cached Status Indicator */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "12px", color: "transparent", userSelect: "none", lineHeight: 1 }}>
                Status
              </label>
              <div
                style={{
                  height: "44px",
                  padding: "0 12px",
                  borderRadius: "9px",
                  backgroundColor: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  color: "#64748B",
                  fontSize: "12.5px",
                  fontWeight: "600",
                  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
                  userSelect: "none",
                  whiteSpace: "nowrap",
                }}
              >
                <Clock3 size={15} color="#64748B" />
                <span>
                  {meta && meta.cachedAt
                    ? `Cached ${new Date(meta.cachedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : "Cached"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {isDisplayLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <ContextualLoader isLoading={loading} onComplete={handleComplete} section="meta-overview" minHeight="auto" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px" }}>
            <Skeleton height="110px" />
            <Skeleton height="110px" />
            <Skeleton height="110px" />
            <Skeleton height="110px" />
          </div>
          <Skeleton height="320px" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "16px" }}>
            <Skeleton height="260px" />
            <Skeleton height="260px" />
            <Skeleton height="260px" />
          </div>
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={() => fetchData(false)} />
      ) : overviewData.length === 0 ? (
        <EmptyState
          title="No Meta Overview Data"
          description="No performance records were found for the selected account and date range."
        />
      ) : (
        <>
          {/* 2. DYNAMIC CUSTOMIZABLE DASHBOARD GRID */}
          <DashboardGrid
            visibleWidgets={visibleWidgets}
            totals={totals}
            overallCostPerResult={overallCostPerResult}
            overallPurchaseRoas={overallPurchaseRoas}
            avgCtr={avgCtr}
            avgCpc={avgCpc}
            sparklines={sparklines}
            trendChanges={trendChanges}
            trendPoints={trendPoints}
            maxTrendVal={maxTrendVal}
            trendMetric={trendMetric}
            setTrendMetric={setTrendMetric}
            hoveredPointIndex={hoveredPointIndex}
            setHoveredPointIndex={setHoveredPointIndex}
            visibleLabelIndices={visibleLabelIndices}
            topCampaigns={topCampaigns}
            topAdsets={topAdsets}
            placementsBreakdown={placementsBreakdown}
            placementColors={placementColors}
            navigate={navigate}
            onOpenCustomizer={openCustomizer}
            onResetDefault={resetToDefault}
          />

          {/* 3. DYNAMIC CUSTOMIZABLE DAILY PERFORMANCE BREAKDOWN SECTION */}
          {visibleWidgets.length > 0 && (
            <DailyBreakdown
              data={filteredOverviewData}
              currency={currency}
              emptyStateAction={
                <Button variant="outline" onClick={() => setSpendFilter("all")}>
                  Clear Filters
                </Button>
              }
            />
          )}
        </>
      )}

      {/* RIGHT-SIDE DASHBOARD CUSTOMIZER DRAWER */}
      <DashboardCustomizer
        isOpen={isCustomizing}
        onClose={closeCustomizer}
        orderedIds={orderedIds}
        visibleIds={visibleIds}
        onToggleWidget={toggleWidget}
        onMoveWidget={moveWidget}
        onResetDefault={resetToDefault}
        savedBadge={savedBadge}
      />
    </div>
  );
};

export default MetaOverview;
