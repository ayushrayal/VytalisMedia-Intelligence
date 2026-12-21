import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useOutletContext } from "react-router-dom";
import { getShopifyCustomers, getShopifyCohorts } from "../services/shopify.api.js";
import useEffectivePermissions from "../../../hooks/useEffectivePermissions.js";
import { PERMISSION_KEYS } from "../../../config/permission-registry.js";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import MetricCard from "../../../components/ui/MetricCard.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import Pagination from "../../../components/ui/Pagination.jsx";
import DateFilter from "../../meta/components/DateFilter.jsx";
import ShopifyAccountSwitcher from "../components/ShopifyAccountSwitcher.jsx";
import ShopifyLockedState from "../components/ShopifyLockedState.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { resolveShopifyCurrency } from "../utils/shopify-metrics.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { getErrorMessage } from "../../../utils/error.js";
import { calculateShopifyCustomerMetrics } from "../utils/shopify-calculator.jsx";
import {
  Users,
  UserPlus,
  UserCheck,
  Filter,
  Repeat,
  Crown,
  Grid,
  Calendar,
  Sparkles,
  AlertCircle,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import rupeeImg from "../../../assets/rupee.png";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

const RupeeIcon = ({ size = 18 }) => (
  <img src={rupeeImg} alt="Rupee" style={{ width: `${size}px`, height: `${size}px`, objectFit: "contain" }} />
);

export const ShopifyCustomers = () => {
  // Main View Mode: "directory" | "cohorts"
  const [viewMode, setViewMode] = useState("directory");

  // Permissions & Outlet Context
  const outletContext = useOutletContext() || {};
  const user = outletContext.user || null;
  const { hasPermission } = useEffectivePermissions(user);
  const canViewCohorts = hasPermission(PERMISSION_KEYS.SHOPIFY_COHORTS);

  // If viewMode is cohorts but user lacks shopify.cohorts permission, fallback to directory
  useEffect(() => {
    if (viewMode === "cohorts" && !canViewCohorts) {
      setViewMode("directory");
    }
  }, [viewMode, canViewCohorts]);

  // Account & Lock state
  const [isLocked, setIsLocked] = useState(false);
  const [dateParams, setDateParams] = useState({ datePreset: "last_7d" });

  // ----------------------------------------------------
  // DIRECTORY VIEW STATE
  // ----------------------------------------------------
  const [customersData, setCustomersData] = useState([]);
  // Store currency from the data (Phase 3 - P3.5); INR is only the display default when no currency is present.
  const storeCurrency = resolveShopifyCurrency(customersData).currency;
  const [customersLoading, setCustomersLoading] = useState(true);
  const { isDisplayLoading: isCustomersDisplayLoading, handleComplete: handleCustomersComplete } = usePageLoading(customersLoading);
  const [customersError, setCustomersError] = useState(null);

  // Customer Filter State: "all" | "single" | "repeat" | "high_value"
  const [customerFilter, setCustomerFilter] = useState("all");

  // Directory Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // ----------------------------------------------------
  // COHORTS VIEW STATE (P1G - Simplified Exact Elapsed Days)
  // ----------------------------------------------------
  const [retentionWindow, setRetentionWindow] = useState("30d"); // "30d" | "90d"
  const [periodType, setPeriodType] = useState("monthly"); // "monthly" | "weekly"
  const [cohortPayload, setCohortPayload] = useState(null);
  const [cohortsLoading, setCohortsLoading] = useState(false);
  const { isDisplayLoading: isCohortsDisplayLoading, handleComplete: handleCohortsComplete } = usePageLoading(cohortsLoading);
  const [cohortsError, setCohortsError] = useState(null);

  const handleAccountsLoaded = useCallback(({ accounts }) => {
    if (accounts.length === 0) {
      setIsLocked(true);
      setCustomersLoading(false);
      setCohortsLoading(false);
    } else {
      setIsLocked(false);
    }
  }, []);

  // Fetch Directory Customers
  const startCustomersDataRequest = useLatestRequest(["shopify"]);
  const fetchCustomersData = useCallback(async () => {
    if (isLocked) return;
    const request = startCustomersDataRequest();
    try {
      if (request.needsLoader) setCustomersLoading(true);
      setCustomersError(null);
      const res = await getShopifyCustomers(dateParams, { signal: request.signal });
      if (!request.isCurrent()) return;
      if (res.data) {
        setCustomersData(Array.isArray(res.data) ? res.data : []);
      }
      request.markLoaded();
    } catch (err) {
      if (!request.isCurrent() || isAbortError(err)) return;
      setCustomersError(getErrorMessage(err));
    } finally {
      if (request.isCurrent()) {
        setCustomersLoading(false);
      }
    }
  }, [dateParams, isLocked, startCustomersDataRequest]);

  // Fetch Backend Aggregated Cohorts Data (Independent from generic page date filter)
  const startCohortsDataRequest = useLatestRequest(["shopify"]);
  const fetchCohortsData = useCallback(async () => {
    if (isLocked) return;
    const request = startCohortsDataRequest();
    try {
      if (request.needsLoader) setCohortsLoading(true);
      setCohortsError(null);
      const res = await getShopifyCohorts({ retentionWindow, periodType }, { signal: request.signal });
      if (!request.isCurrent()) return;
      if (res.data) {
        setCohortPayload(res.data);
      } else {
        setCohortPayload(null);
      }
      request.markLoaded();
    } catch (err) {
      if (!request.isCurrent() || isAbortError(err)) return;
      setCohortsError(getErrorMessage(err));
    } finally {
      if (request.isCurrent()) {
        setCohortsLoading(false);
      }
    }
  }, [retentionWindow, periodType, isLocked, startCohortsDataRequest]);

  useEffect(() => {
    if (viewMode === "directory") {
      fetchCustomersData();
    } else if (viewMode === "cohorts") {
      fetchCohortsData();
    }
  }, [viewMode, fetchCustomersData, fetchCohortsData]);

  // Reset pagination when date or customer filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [dateParams, customerFilter]);

  // Handle Account Change: Clear cohort state & refetch active view
  const handleAccountChanged = () => {
    setCohortPayload(null);
    if (viewMode === "directory") {
      fetchCustomersData();
    } else {
      fetchCohortsData();
    }
  };

  // Compute Canonical Customer Metrics for Directory
  const customerMetrics = useMemo(() => {
    return calculateShopifyCustomerMetrics(customersData);
  }, [customersData]);

  // Filtered Customers Dataset for Directory
  const filteredCustomers = useMemo(() => {
    if (customerFilter === "all") return customersData;

    return customersData.filter((c) => {
      const ordersCount = Number(c.customer_orders_count || 1);
      const totalSpent = Number(c.customer_total_spent || 0);

      if (customerFilter === "single") return ordersCount === 1;
      if (customerFilter === "repeat") return ordersCount >= 2;
      if (customerFilter === "high_value") {
        return customerMetrics.highValueThreshold > 0 && totalSpent >= customerMetrics.highValueThreshold && totalSpent > 0;
      }
      return true;
    });
  }, [customersData, customerFilter, customerMetrics.highValueThreshold]);

  // Paginated Directory Customers List
  const totalItems = filteredCustomers.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const paginatedCustomers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredCustomers.slice(start, start + pageSize);
  }, [filteredCustomers, currentPage, pageSize]);

  if (isLocked) {
    return <ShopifyLockedState />;
  }

  return (
    <div className="vi-page">
      <PageHeader
        title="Customers"
        subtitle="New and returning customers, their orders and lifetime value."
        filters={
          <>
              {viewMode === "directory" && <DateFilter onChange={(params) => setDateParams(params)} />}
              <ShopifyAccountSwitcher onAccountChanged={handleAccountChanged} onAccountsLoaded={handleAccountsLoaded} />
          </>
        }
      />

      {/* Main View Mode Selector Tabs: [Customer Directory] [Customer Cohort Analysis] */}
      <div style={{ display: "flex", gap: "8px", borderBottom: "1px solid var(--vi-border-strong)", paddingBottom: "12px" }}>
        <button
          type="button"
          onClick={() => setViewMode("directory")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "8px 16px",
            borderRadius: "var(--vi-r-sm)",
            border: "none",
            backgroundColor: viewMode === "directory" ? "#0F172A" : "transparent",
            color: viewMode === "directory" ? "#FFFFFF" : "#64748B",
            fontSize: "13px",
            fontWeight: "600",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
        >
          <Users size={16} /> Customer Directory
        </button>
        {canViewCohorts && (
          <button
            type="button"
            onClick={() => setViewMode("cohorts")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "var(--vi-r-sm)",
              border: "none",
              backgroundColor: viewMode === "cohorts" ? "#0F172A" : "transparent",
              color: viewMode === "cohorts" ? "#FFFFFF" : "#64748B",
              fontSize: "13px",
              fontWeight: "600",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <Grid size={16} /> Customer Cohort Analysis
          </button>
        )}
      </div>

      {/* ==================================================================== */}
      {/* VIEW 1: CUSTOMER DIRECTORY */}
      {/* ==================================================================== */}
      {viewMode === "directory" && (
        <>
          {isCustomersDisplayLoading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              <ContextualLoader isLoading={customersLoading} failed={Boolean(customersError)} onComplete={handleCustomersComplete} section="shopify-customers" minHeight="auto" />
              <div className="vi-grid vi-grid--kpi">
                <Skeleton height="132px" />
                <Skeleton height="132px" />
                <Skeleton height="132px" />
                <Skeleton height="132px" />
                <Skeleton height="132px" />
              </div>
              <Skeleton height="350px" />
            </div>
          ) : customersError ? (
            <ErrorState message={customersError} onRetry={fetchCustomersData} />
          ) : customersData.length === 0 ? (
            <EmptyState
              title="No Customer Records Found"
              description="No customer spending data was returned for the selected date range."
            />
          ) : (
            <>
              {/* Top KPI Cards (5 Cards) */}
              <div className="vi-grid vi-grid--kpi">
                <MetricCard
                  title="Total Customers"
                  value={formatNumber(customerMetrics.totalCustomers)}
                  icon={Users}
                  accentColor="#0F172A"
                  onClick={() => setCustomerFilter("all")}
                />
                <MetricCard
                  title="Single-Order Customers"
                  value={formatNumber(customerMetrics.singleOrderCustomers)}
                  subtitle="Customers with 1 order"
                  icon={UserPlus}
                  accentColor="#0A84FF"
                  onClick={() => setCustomerFilter("single")}
                />
                <MetricCard
                  title="Repeat Customers"
                  value={formatNumber(customerMetrics.repeatCustomers)}
                  subtitle="Customers with 2+ orders"
                  icon={UserCheck}
                  accentColor="#16A34A"
                  onClick={() => setCustomerFilter("repeat")}
                />
                <MetricCard
                  title="Repeat Purchase Rate"
                  value={customerMetrics.repeatPurchaseRate === null || customerMetrics.repeatPurchaseRate === undefined ? "—" : `${customerMetrics.repeatPurchaseRate}%`}
                  subtitle={`${customerMetrics.repeatCustomers} of ${customerMetrics.totalCustomers} buyers`}
                  icon={Repeat}
                  accentColor="#8B5CF6"
                />
                <MetricCard
                  title="Repeat Customers' Lifetime Revenue"
                  value={formatCurrency(customerMetrics.returningRevenue, storeCurrency)}
                  subtitle="Revenue from 2+ order customers"
                  icon={RupeeIcon}
                  accentColor="#16A34A"
                />
              </div>

              {/* Customer Type Filter Bar */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", backgroundColor: "var(--vi-surface)", padding: "12px 16px", borderRadius: "var(--vi-r-lg)", border: "1px solid var(--vi-border-strong)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <Filter size={15} color="#64748B" />
                  <span style={{ fontSize: "13px", fontWeight: "600", color: "var(--vi-text)" }}>Filter Segment:</span>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      onClick={() => setCustomerFilter("all")}
                      style={{
                        padding: "4px 12px",
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor: customerFilter === "all" ? "#0F172A" : "#F1F5F9",
                        color: customerFilter === "all" ? "#FFFFFF" : "#475569",
                        fontSize: "12px",
                        fontWeight: "600",
                        cursor: "pointer",
                      }}
                    >
                      All ({customerMetrics.totalCustomers})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomerFilter("single")}
                      style={{
                        padding: "4px 12px",
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor: customerFilter === "single" ? "#0A84FF" : "#F1F5F9",
                        color: customerFilter === "single" ? "#FFFFFF" : "#475569",
                        fontSize: "12px",
                        fontWeight: "600",
                        cursor: "pointer",
                      }}
                    >
                      Single-Order ({customerMetrics.singleOrderCustomers})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomerFilter("repeat")}
                      style={{
                        padding: "4px 12px",
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor: customerFilter === "repeat" ? "#16A34A" : "#F1F5F9",
                        color: customerFilter === "repeat" ? "#FFFFFF" : "#475569",
                        fontSize: "12px",
                        fontWeight: "600",
                        cursor: "pointer",
                      }}
                    >
                      Repeat ({customerMetrics.repeatCustomers})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomerFilter("high_value")}
                      style={{
                        padding: "4px 12px",
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor: customerFilter === "high_value" ? "#8B5CF6" : "#F1F5F9",
                        color: customerFilter === "high_value" ? "#FFFFFF" : "#475569",
                        fontSize: "12px",
                        fontWeight: "600",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      <Crown size={12} /> High-Value Top 10% ({customerMetrics.highValueCount})
                    </button>
                  </div>
                </div>

                <span style={{ fontSize: "12px", color: "var(--vi-text-2)" }}>
                  Showing {filteredCustomers.length} of {customerMetrics.totalCustomers} customers
                </span>
              </div>

              {/* Customers Table with Pagination */}
              <div style={{ backgroundColor: "var(--vi-surface)", borderRadius: "var(--vi-r-lg)", border: "1px solid var(--vi-border-strong)", overflow: "hidden", boxShadow: "0 1px 3px rgba(15,23,42,0.03)" }}>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13px" }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--vi-border-strong)", backgroundColor: "var(--vi-surface-hover)", color: "var(--vi-text-2)", fontSize: "11px", textTransform: "uppercase" }}>
                        <th style={{ padding: "12px 16px", width: "35%" }}>Customer Name</th>
                        <th style={{ padding: "12px 16px", width: "20%" }}>Segment</th>
                        <th style={{ padding: "12px 16px", width: "15%" }}>Orders Count</th>
                        <th style={{ padding: "12px 16px", width: "15%" }}>Calculated AOV</th>
                        <th style={{ padding: "12px 16px", width: "15%", textAlign: "right" }}>Total Spent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedCustomers.map((c, idx) => {
                        const name = `${c.customer_first_name || ""} ${c.customer_last_name || ""}`.trim() || "Customer";
                        const ordersCount = Number(c.customer_orders_count || 1);
                        const totalSpent = Number(c.customer_total_spent || 0);
                        const aov = ordersCount > 0 ? totalSpent / ordersCount : 0;
                        const isHighValue = customerMetrics.highValueThreshold > 0 && totalSpent >= customerMetrics.highValueThreshold && totalSpent > 0;
                        const isRepeat = ordersCount >= 2;

                        return (
                          <tr key={idx} style={{ borderBottom: "1px solid var(--vi-surface-muted)" }}>
                            <td style={{ padding: "12px 16px", fontWeight: "600", color: "var(--vi-text)" }}>
                              {name}
                            </td>
                            <td style={{ padding: "12px 16px" }}>
                              <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                                {isHighValue && (
                                  <span style={{ fontSize: "10px", fontWeight: "700", padding: "2px 6px", borderRadius: "4px", backgroundColor: "rgba(139, 92, 246, 0.1)", color: "#8B5CF6", display: "inline-flex", alignItems: "center", gap: "2px" }}>
                                    <Crown size={10} /> High-Value
                                  </span>
                                )}
                                <span
                                  style={{
                                    fontSize: "10px",
                                    fontWeight: "700",
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    backgroundColor: isRepeat ? "rgba(22, 163, 74, 0.1)" : "rgba(10, 132, 255, 0.1)",
                                    color: isRepeat ? "#16A34A" : "#0A84FF",
                                  }}
                                >
                                  {isRepeat ? "Repeat Buyer" : "Single-Order"}
                                </span>
                              </div>
                            </td>
                            <td style={{ padding: "12px 16px", fontWeight: "600" }}>
                              {ordersCount}
                            </td>
                            <td style={{ padding: "12px 16px", color: "var(--vi-text-2)" }}>
                              {formatCurrency(aov, storeCurrency)}
                            </td>
                            <td style={{ padding: "12px 16px", fontWeight: "700", color: "var(--vi-blue)", textAlign: "right" }}>
                              {formatCurrency(totalSpent, storeCurrency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Component */}
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  totalItems={totalItems}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={(newSize) => {
                    setPageSize(newSize);
                    setCurrentPage(1);
                  }}
                  pageSizeOptions={[10, 20, 50]}
                />
              </div>
            </>
          )}
        </>
      )}

      {/* ==================================================================== */}
      {/* VIEW 2: CUSTOMER COHORT ANALYSIS (Simplified 30-Day / 90-Day Retention) */}
      {/* ==================================================================== */}
      {viewMode === "cohorts" && (
        <>
          {/* Controls: Retention Window (30d vs 90d) & Granularity (Monthly vs Weekly) */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <span style={{ fontSize: "13px", fontWeight: "600", color: "var(--vi-text-2)" }}>Retention Window:</span>
              <div style={{ display: "inline-flex", backgroundColor: "var(--vi-surface-muted)", padding: "4px", borderRadius: "var(--vi-r-sm)" }}>
                <button
                  type="button"
                  onClick={() => setRetentionWindow("30d")}
                  style={{
                    padding: "6px 16px",
                    borderRadius: "var(--vi-r-sm)",
                    border: "none",
                    backgroundColor: retentionWindow === "30d" ? "#FFFFFF" : "transparent",
                    color: retentionWindow === "30d" ? "#0F172A" : "#64748B",
                    fontSize: "13px",
                    fontWeight: "700",
                    cursor: "pointer",
                    boxShadow: retentionWindow === "30d" ? "0 1px 3px rgba(15,23,42,0.08)" : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  30 Days
                </button>
                <button
                  type="button"
                  onClick={() => setRetentionWindow("90d")}
                  style={{
                    padding: "6px 16px",
                    borderRadius: "var(--vi-r-sm)",
                    border: "none",
                    backgroundColor: retentionWindow === "90d" ? "#FFFFFF" : "transparent",
                    color: retentionWindow === "90d" ? "#0F172A" : "#64748B",
                    fontSize: "13px",
                    fontWeight: "700",
                    cursor: "pointer",
                    boxShadow: retentionWindow === "90d" ? "0 1px 3px rgba(15,23,42,0.08)" : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  90 Days
                </button>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <span style={{ fontSize: "13px", fontWeight: "600", color: "var(--vi-text-2)" }}>Granularity:</span>
              <div style={{ display: "inline-flex", backgroundColor: "var(--vi-surface-muted)", padding: "4px", borderRadius: "var(--vi-r-sm)" }}>
                <button
                  type="button"
                  onClick={() => setPeriodType("monthly")}
                  style={{
                    padding: "6px 16px",
                    borderRadius: "var(--vi-r-sm)",
                    border: "none",
                    backgroundColor: periodType === "monthly" ? "#FFFFFF" : "transparent",
                    color: periodType === "monthly" ? "#0F172A" : "#64748B",
                    fontSize: "13px",
                    fontWeight: "600",
                    cursor: "pointer",
                    boxShadow: periodType === "monthly" ? "0 1px 3px rgba(15,23,42,0.08)" : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodType("weekly")}
                  style={{
                    padding: "6px 16px",
                    borderRadius: "var(--vi-r-sm)",
                    border: "none",
                    backgroundColor: periodType === "weekly" ? "#FFFFFF" : "transparent",
                    color: periodType === "weekly" ? "#0F172A" : "#64748B",
                    fontSize: "13px",
                    fontWeight: "600",
                    cursor: "pointer",
                    boxShadow: periodType === "weekly" ? "0 1px 3px rgba(15,23,42,0.08)" : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  Weekly
                </button>
              </div>
            </div>
          </div>

          {/* Historical Methodology & Retention Window Banner */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "12px",
              backgroundColor: "var(--vi-surface-hover)",
              border: "1px solid var(--vi-border-strong)",
              borderRadius: "var(--vi-r-lg)",
              padding: "14px 16px",
              color: "var(--vi-text-2)",
              fontSize: "13px",
              lineHeight: "1.5",
            }}
          >
            <AlertCircle size={18} color="#0A84FF" style={{ flexShrink: 0, marginTop: "2px" }} />
            <div>
              <strong style={{ color: "var(--vi-text)", fontWeight: "600" }}>Earliest Observed Purchase Cohorts:</strong>{" "}
              Retention is measured over exact {retentionWindow === "90d" ? "90-day" : "30-day"} elapsed observation windows following a customer's earliest observed purchase in Shopify history. Cohort periods that have not yet fully elapsed observation time display <span style={{ backgroundColor: "var(--vi-border-strong)", padding: "2px 6px", borderRadius: "4px", fontWeight: "600", color: "var(--vi-text-2)" }}>Not Mature</span>.
            </div>
          </div>

          {isCohortsDisplayLoading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              <ContextualLoader isLoading={cohortsLoading} failed={Boolean(cohortsError)} onComplete={handleCohortsComplete} section="shopify-cohorts" minHeight="auto" />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "16px" }}>
                <Skeleton height="100px" />
                <Skeleton height="100px" />
                <Skeleton height="100px" />
                <Skeleton height="100px" />
              </div>
              <Skeleton height="350px" />
            </div>
          ) : cohortsError ? (
            <ErrorState message={cohortsError} onRetry={fetchCohortsData} />
          ) : !cohortPayload || !cohortPayload.cohorts || cohortPayload.cohorts.length === 0 ? (
            <EmptyState
              title="No Cohort Data Found"
              description="No customer cohorts could be formed from available order history."
            />
          ) : (
            <>
              {/* Summary Metric Cards (Mode-Dependent) */}
              <div className="vi-grid vi-grid--kpi">
                <MetricCard
                  title="Total Cohorts"
                  value={formatNumber(cohortPayload.summary.totalCohorts)}
                  subtitle={`${periodType === "monthly" ? "Monthly" : "Weekly"} groups`}
                  icon={Grid}
                  accentColor="#0F172A"
                />
                <MetricCard
                  title={periodType === "weekly" ? "Avg Week 1 Retention" : "Avg 30-Day Retention"}
                  value={cohortPayload.summary.avg30DayRetention !== null && cohortPayload.summary.avg30DayRetention !== undefined ? `${cohortPayload.summary.avg30DayRetention}%` : "Not Mature"}
                  subtitle={periodType === "weekly" ? "Week 1 repeat rate" : "30 elapsed days repeat rate"}
                  icon={Repeat}
                  accentColor="#16A34A"
                />
                {retentionWindow === "90d" && (
                  <MetricCard
                    title={periodType === "weekly" ? "Avg Week 12 Cumulative Retention" : "Avg 90-Day Cumulative Retention"}
                    value={cohortPayload.summary.avg90DayRetention !== null && cohortPayload.summary.avg90DayRetention !== undefined ? `${cohortPayload.summary.avg90DayRetention}%` : "Not Mature"}
                    subtitle={periodType === "weekly" ? "Week 12 repeat rate" : "90 elapsed days repeat rate"}
                    icon={TrendingUp}
                    accentColor="#0A84FF"
                  />
                )}
                <MetricCard
                  title="Top Retaining Cohort"
                  value={cohortPayload.summary.bestRetainingCohort || "Not Mature"}
                  subtitle={`Highest ${retentionWindow === "90d" ? "90-day" : "30-day"} retention`}
                  icon={Crown}
                  accentColor="#8B5CF6"
                />
                <MetricCard
                  title="Largest Cohort"
                  value={cohortPayload.summary.largestCohort || "—"}
                  subtitle="Most initial buyers"
                  icon={Users}
                  accentColor="#0F172A"
                />
              </div>

              {/* SECTION A: COHORT RETENTION MATRIX HEATMAP */}
              <div style={{ backgroundColor: "var(--vi-surface)", borderRadius: "var(--vi-r-lg)", border: "1px solid var(--vi-border-strong)", padding: "20px", boxShadow: "0 1px 3px rgba(15,23,42,0.03)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px", flexWrap: "wrap", gap: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <Grid size={18} color="#0A84FF" />
                    <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "700", color: "var(--vi-text)" }}>
                      Customer Cohort Retention Matrix
                    </h3>
                  </div>
                  <span style={{ fontSize: "12px", color: "var(--vi-text-2)" }}>
                    Retention % = Retained Customers in Period N / Cohort Size × 100
                  </span>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "center", fontSize: "13px" }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--vi-border-strong)", backgroundColor: "var(--vi-surface-hover)", color: "var(--vi-text-2)", fontSize: "11px", textTransform: "uppercase" }}>
                        <th style={{ padding: "12px 16px", textAlign: "left", minWidth: "160px", whiteSpace: "nowrap" }}>Cohort</th>
                        <th style={{ padding: "12px 16px", width: "100px", whiteSpace: "nowrap" }}>Buyers</th>
                        {cohortPayload.cohorts[0]?.periods.map((p) => (
                          <th key={p.periodIndex} style={{ padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {p.periodLabel}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {cohortPayload.cohorts.map((cohort) => (
                        <tr key={cohort.cohortKey} style={{ borderBottom: "1px solid var(--vi-surface-muted)" }}>
                          <td style={{ padding: "12px 16px", textAlign: "left", fontWeight: "600", color: "var(--vi-text)", whiteSpace: "nowrap" }}>
                            {cohort.cohortLabel}
                          </td>
                          <td style={{ padding: "12px 16px", fontWeight: "600", color: "var(--vi-text-2)", whiteSpace: "nowrap" }}>
                            {formatNumber(cohort.cohortSize)}
                          </td>
                          {cohort.periods.map((p) => {
                            if (p.periodIndex === 0) {
                              return (
                                <td key={p.periodIndex} style={{ padding: "8px" }}>
                                  <span style={{ display: "inline-block", padding: "6px 12px", borderRadius: "6px", backgroundColor: "var(--vi-surface-muted)", color: "var(--vi-text)", fontWeight: "700", fontSize: "12px" }}>
                                    100%
                                  </span>
                                </td>
                              );
                            }

                            if (!p.isMature) {
                              return (
                                <td key={p.periodIndex} style={{ padding: "8px" }}>
                                  <span
                                    style={{ fontSize: "11px", color: "var(--vi-text-2)", backgroundColor: "var(--vi-surface-muted)", padding: "4px 8px", borderRadius: "6px", fontWeight: "600", whiteSpace: "nowrap", display: "inline-block" }}
                                    title="Not enough observation time has elapsed for this cohort period"
                                  >
                                    Not Mature
                                  </span>
                                </td>
                              );
                            }

                            const rate = p.retentionRate;
                            let bgColor = "#F8FAFC";
                            let textColor = "#64748B";

                            if (rate > 20) {
                              bgColor = "rgba(22, 163, 74, 0.18)";
                              textColor = "#15803D";
                            } else if (rate > 10) {
                              bgColor = "rgba(22, 163, 74, 0.10)";
                              textColor = "#16A34A";
                            } else if (rate > 0) {
                              bgColor = "rgba(22, 163, 74, 0.05)";
                              textColor = "#22C55E";
                            }

                            return (
                              <td key={p.periodIndex} style={{ padding: "8px" }}>
                                <div
                                  title={`${cohort.cohortLabel} ${p.periodLabel}: ${p.retainedCustomers} retained of ${cohort.cohortSize} buyers (${rate}% retention) • Net Sales: ${formatCurrency(p.revenue, storeCurrency)}`}
                                  style={{
                                    display: "inline-block",
                                    padding: "6px 12px",
                                    borderRadius: "6px",
                                    backgroundColor: bgColor,
                                    color: textColor,
                                    fontWeight: "600",
                                    fontSize: "12.5px",
                                    width: "70px",
                                  }}
                                >
                                  {rate}%
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* SECTION B: COHORT NET SALES REVENUE TABLE */}
              <div style={{ backgroundColor: "var(--vi-surface)", borderRadius: "var(--vi-r-lg)", border: "1px solid var(--vi-border-strong)", padding: "20px", boxShadow: "0 1px 3px rgba(15,23,42,0.03)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
                  <RupeeIcon size={18} />
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "700", color: "var(--vi-text)" }}>
                    Cohort Net Sales Revenue
                  </h3>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "right", fontSize: "13px" }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--vi-border-strong)", backgroundColor: "var(--vi-surface-hover)", color: "var(--vi-text-2)", fontSize: "11px", textTransform: "uppercase" }}>
                        <th style={{ padding: "12px 16px", textAlign: "left", minWidth: "160px", whiteSpace: "nowrap" }}>Cohort</th>
                        {cohortPayload.cohorts[0]?.periods.map((p) => (
                          <th key={p.periodIndex} style={{ padding: "12px 16px", whiteSpace: "nowrap" }}>
                            {p.periodLabel} Net Sales
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {cohortPayload.cohorts.map((cohort) => (
                        <tr key={cohort.cohortKey} style={{ borderBottom: "1px solid var(--vi-surface-muted)" }}>
                          <td style={{ padding: "12px 16px", textAlign: "left", fontWeight: "600", color: "var(--vi-text)", whiteSpace: "nowrap" }}>
                            {cohort.cohortLabel}
                          </td>
                          {cohort.periods.map((p) => {
                            if (!p.isMature) {
                              return (
                                <td key={p.periodIndex} style={{ padding: "12px 16px", textAlign: "center" }}>
                                  <span
                                    style={{ fontSize: "11px", color: "var(--vi-text-2)", backgroundColor: "var(--vi-surface-muted)", padding: "4px 8px", borderRadius: "6px", fontWeight: "600", whiteSpace: "nowrap", display: "inline-block" }}
                                    title="Not enough observation time has elapsed for this cohort period"
                                  >
                                    Not Mature
                                  </span>
                                </td>
                              );
                            }
                            return (
                              <td key={p.periodIndex} style={{ padding: "12px 16px", fontWeight: p.revenue > 0 ? "600" : "400", color: p.revenue > 0 ? "#0F172A" : "#64748B" }}>
                                {formatCurrency(p.revenue, storeCurrency)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* SECTION C: VYTALIS BUSINESS INSIGHTS */}
              {cohortPayload.insights && cohortPayload.insights.length > 0 && (
                <div style={{ backgroundColor: "var(--vi-surface)", borderRadius: "var(--vi-r-lg)", border: "1px solid var(--vi-border-strong)", padding: "20px", boxShadow: "0 1px 3px rgba(15,23,42,0.03)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
                    <Sparkles size={18} color="#0A84FF" />
                    <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "700", color: "var(--vi-text)" }}>
                      Vytalis Business Insights
                    </h3>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    {cohortPayload.insights.map((insight) => {
                      const isWarning = insight.type === "warning";
                      const isPositive = insight.type === "positive";
                      const iconColor = isWarning ? "#DC2626" : isPositive ? "#16A34A" : "#0A84FF";
                      const bgColor = isWarning ? "rgba(220, 38, 38, 0.04)" : isPositive ? "rgba(22, 163, 74, 0.04)" : "rgba(10, 132, 255, 0.04)";
                      const borderColor = isWarning ? "rgba(220, 38, 38, 0.15)" : isPositive ? "rgba(22, 163, 74, 0.15)" : "rgba(10, 132, 255, 0.15)";
                      const IconComp = isWarning ? AlertTriangle : isPositive ? CheckCircle2 : Sparkles;

                      return (
                        <div
                          key={insight.id}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: "12px",
                            backgroundColor: bgColor,
                            border: `1px solid ${borderColor}`,
                            borderRadius: "var(--vi-r-lg)",
                            padding: "14px 16px",
                          }}
                        >
                          <IconComp size={18} color={iconColor} style={{ flexShrink: 0, marginTop: "2px" }} />
                          <div>
                            <div style={{ fontWeight: "700", fontSize: "14px", color: "var(--vi-text)", marginBottom: "2px" }}>
                              {insight.title}
                            </div>
                            <div style={{ fontSize: "13px", color: "var(--vi-text-2)", lineHeight: "1.4" }}>
                              {insight.description}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

export default ShopifyCustomers;
