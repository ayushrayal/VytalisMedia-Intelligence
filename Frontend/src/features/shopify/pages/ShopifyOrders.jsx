import React, { useState, useEffect, useCallback, useMemo } from "react";
import { getShopifyOrders } from "../services/shopify.api.js";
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
import { resolveShopifyCurrency, isShopifyRefundRow, isShopifyOrderCancelled } from "../utils/shopify-metrics.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { getErrorMessage } from "../../../utils/error.js";
import {
  calculateShopifyTotals,
  calculateShopifyOrderBreakdown,
  calculateShopifyFulfillmentRate,
} from "../utils/shopify-calculator.jsx";
import { ShoppingCart, CreditCard, Truck, XCircle, Filter, Clock3, CheckCircle, Percent } from "lucide-react";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

export const ShopifyOrders = () => {
  const [ordersData, setOrdersData] = useState([]);
  // Store currency from the data (Phase 3 - P3.5); INR is only the display default when no currency is present.
  const storeCurrency = resolveShopifyCurrency(ordersData).currency;
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);
  const [dateParams, setDateParams] = useState({ datePreset: "last_7d" });

  // Account & Lock state
  const [isLocked, setIsLocked] = useState(false);

  // Payment Status Filter: "all" | "paid" | "pending" | "cancelled"
  const [statusFilter, setStatusFilter] = useState("all");

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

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
      const res = await getShopifyOrders(dateParams, { signal: request.signal });
      if (!request.isCurrent()) return;
      if (res.data) {
        setOrdersData(Array.isArray(res.data) ? res.data : []);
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

  // Reset page to 1 on date filter or status filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [dateParams, statusFilter]);

  // Calculate Canonical Order Metrics using shared shopify-calculator
  const metrics = useMemo(() => {
    const totals = calculateShopifyTotals(ordersData);
    const breakdown = calculateShopifyOrderBreakdown(ordersData, totals.orders);
    const fulfillment = calculateShopifyFulfillmentRate(ordersData);

    return {
      totalOrders: totals.orders,
      totalValue: totals.netSales,
      aov: totals.aov,
      fulfillmentRate: fulfillment.rate,
      ...breakdown,
    };
  }, [ordersData]);

  // The order list shows placed orders; refund rows (order_count 0) are adjustments, not orders (Phase 3 - P3.3).
  const placedOrders = useMemo(() => ordersData.filter((order) => order && !isShopifyRefundRow(order)), [ordersData]);

  // Filtered Orders Dataset based on Payment Status
  const filteredOrders = useMemo(() => {
    if (statusFilter === "all") return placedOrders;
    return placedOrders.filter((order) => {
      const finStatus = (order.order_financial_status || "").toUpperCase();
      if (statusFilter === "paid") {
        return finStatus === "PAID" || order.order_fully_paid === true;
      }
      if (statusFilter === "pending") {
        return finStatus === "PENDING" || order.order_unpaid === true;
      }
      if (statusFilter === "cancelled") {
        return isShopifyOrderCancelled(order);
      }
      return true;
    });
  }, [placedOrders, statusFilter]);

  // Paginated List
  const totalItems = filteredOrders.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, currentPage, pageSize]);

  if (isLocked) {
    return <ShopifyLockedState />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Header & Toolbar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "26px", fontWeight: "700", color: "#0F172A", letterSpacing: "-0.4px" }}>
            Shopify Orders
          </h1>
          <p style={{ margin: "4px 0 0 0", fontSize: "14px", color: "#64748B" }}>
            Detailed store order headers, fulfillment rates, AOV, and payment status tracking.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <DateFilter onChange={(params) => setDateParams(params)} />
          <ShopifyAccountSwitcher onAccountChanged={() => fetchData()} onAccountsLoaded={handleAccountsLoaded} />
        </div>
      </div>

      {isDisplayLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <ContextualLoader isLoading={loading} onComplete={handleComplete} section="shopify-orders" minHeight="auto" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px" }}>
            <Skeleton height="110px" />
            <Skeleton height="110px" />
            <Skeleton height="110px" />
            <Skeleton height="110px" />
          </div>
          <Skeleton height="350px" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={fetchData} />
      ) : ordersData.length === 0 ? (
        <EmptyState title="No Orders Available" description="No order records were returned for the selected date range." />
      ) : (
        <>
          {/* Top KPI Cards (7 Cards Grid) */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
            <MetricCard
              title="Total Orders"
              subtitle="All store orders"
              value={formatNumber(metrics.totalOrders)}
              icon={ShoppingCart}
              accentColor="#0F172A"
              onClick={() => setStatusFilter("all")}
            />
            <MetricCard
              title="Average Order Value"
              value={formatCurrency(metrics.aov, storeCurrency)}
              subtitle="Net Sales / Total Store Orders"
              icon={Clock3}
              accentColor="#0A84FF"
            />
            <MetricCard
              title="Cancellation Rate"
              value={`${metrics.cancelledPct}%`}
              subtitle={`${metrics.cancelledCount} cancelled orders`}
              icon={Percent}
              accentColor="#DC2626"
            />
            <MetricCard
              title="Fulfillment Rate"
              value={`${metrics.fulfillmentRate}%`}
              subtitle="Fulfilled non-cancelled orders"
              icon={CheckCircle}
              accentColor="#16A34A"
            />
            <MetricCard
              title="Prepaid Orders"
              value={formatCurrency(metrics.prepaidValue, storeCurrency)}
              subtitle={`${metrics.prepaidCount} orders (${metrics.prepaidPct}%)`}
              icon={CreditCard}
              accentColor="#16A34A"
              onClick={() => setStatusFilter("paid")}
            />
            <MetricCard
              title="COD Orders"
              value={formatCurrency(metrics.codValue, storeCurrency)}
              subtitle={
                metrics.codCancellationRate !== null
                  ? `${metrics.codCount} orders (${metrics.codPct}%) • COD Cancel: ${metrics.codCancellationRate}%`
                  : `${metrics.codCount} orders (${metrics.codPct}%)`
              }
              icon={Truck}
              accentColor="#EAB308"
              onClick={() => setStatusFilter("pending")}
            />
            <MetricCard
              title="Cancelled Volume"
              value={formatCurrency(metrics.cancelledValue, storeCurrency)}
              subtitle={`${metrics.cancelledCount} orders`}
              icon={XCircle}
              accentColor="#DC2626"
              onClick={() => setStatusFilter("cancelled")}
            />
          </div>

          {/* Payment Status Filter Bar */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", backgroundColor: "#FFFFFF", padding: "12px 16px", borderRadius: "12px", border: "1px solid #E2E8F0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Filter size={15} color="#64748B" />
              <span style={{ fontSize: "13px", fontWeight: "600", color: "#0F172A" }}>Filter Orders:</span>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  style={{
                    padding: "4px 12px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: statusFilter === "all" ? "#0F172A" : "#F1F5F9",
                    color: statusFilter === "all" ? "#FFFFFF" : "#475569",
                    fontSize: "12px",
                    fontWeight: "600",
                    cursor: "pointer",
                  }}
                >
                  All ({placedOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter("paid")}
                  style={{
                    padding: "4px 12px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: statusFilter === "paid" ? "#16A34A" : "#F1F5F9",
                    color: statusFilter === "paid" ? "#FFFFFF" : "#475569",
                    fontSize: "12px",
                    fontWeight: "600",
                    cursor: "pointer",
                  }}
                >
                  Paid ({metrics.prepaidCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter("pending")}
                  style={{
                    padding: "4px 12px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: statusFilter === "pending" ? "#EAB308" : "#F1F5F9",
                    color: statusFilter === "pending" ? "#FFFFFF" : "#475569",
                    fontSize: "12px",
                    fontWeight: "600",
                    cursor: "pointer",
                  }}
                >
                  Pending ({metrics.codCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter("cancelled")}
                  style={{
                    padding: "4px 12px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: statusFilter === "cancelled" ? "#DC2626" : "#F1F5F9",
                    color: statusFilter === "cancelled" ? "#FFFFFF" : "#475569",
                    fontSize: "12px",
                    fontWeight: "600",
                    cursor: "pointer",
                  }}
                >
                  Cancelled ({metrics.cancelledCount})
                </button>
              </div>
            </div>

            <span style={{ fontSize: "12px", color: "#64748B" }}>
              Showing {filteredOrders.length} of {placedOrders.length} total store orders
            </span>
          </div>

          {/* Orders Table with Pagination */}
          <div style={{ backgroundColor: "#FFFFFF", borderRadius: "16px", border: "1px solid #E2E8F0", overflow: "hidden", boxShadow: "0 1px 3px rgba(15,23,42,0.03)" }}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13px" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid #E2E8F0", backgroundColor: "#F8FAFC", color: "#64748B", fontSize: "11px", textTransform: "uppercase" }}>
                    <th style={{ padding: "12px 16px", width: "25%" }}>Order ID / Name</th>
                    <th style={{ padding: "12px 16px", width: "20%" }}>Created At</th>
                    <th style={{ padding: "12px 16px", width: "20%" }}>Financial Status</th>
                    <th style={{ padding: "12px 16px", width: "20%" }}>Fulfillment</th>
                    <th style={{ padding: "12px 16px", width: "15%", textAlign: "right" }}>Total Net Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedOrders.map((order, idx) => {
                    const finStatus = (order.order_financial_status || (order.order_fully_paid ? "PAID" : "PENDING")).toUpperCase();
                    const fulStatus = (order.order_fulfillment_status || "FULFILLED").toUpperCase();
                    const isCancelled =
                      (order.order_cancelled_at !== null && order.order_cancelled_at !== undefined && String(order.order_cancelled_at).trim() !== "") ||
                      finStatus === "VOIDED" ||
                      finStatus === "CANCELLED";

                    const orderNet = Number(order.order_net_sales !== undefined && order.order_net_sales !== null ? order.order_net_sales : order.order_total_price || 0);

                    return (
                      <tr key={idx} style={{ borderBottom: "1px solid #F1F5F9" }}>
                        <td style={{ padding: "12px 16px", fontWeight: "600", color: "#0F172A" }}>
                          {order.order_name || order.order_id || `#${idx + 1001}`}
                          {isCancelled && (
                            <span style={{ marginLeft: "6px", fontSize: "10px", fontWeight: "700", color: "#DC2626", backgroundColor: "rgba(220, 38, 38, 0.1)", padding: "1px 5px", borderRadius: "4px" }}>
                              CANCELLED
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "12px 16px", color: "#64748B" }}>
                          {order.order_created_at ? new Date(order.order_created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"}
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <span
                            style={{
                              padding: "3px 8px",
                              borderRadius: "4px",
                              fontSize: "11px",
                              fontWeight: "700",
                              backgroundColor: finStatus === "PAID" ? "rgba(22, 163, 74, 0.1)" : "rgba(234, 179, 8, 0.12)",
                              color: finStatus === "PAID" ? "#16A34A" : "#D97706",
                            }}
                          >
                            {finStatus}
                          </span>
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <span
                            style={{
                              padding: "3px 8px",
                              borderRadius: "4px",
                              fontSize: "11px",
                              fontWeight: "600",
                              backgroundColor: fulStatus === "FULFILLED" ? "rgba(10, 132, 255, 0.1)" : "rgba(100, 116, 139, 0.1)",
                              color: fulStatus === "FULFILLED" ? "#0A84FF" : "#64748B",
                            }}
                          >
                            {fulStatus}
                          </span>
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: "700", color: "#0F172A", textAlign: "right" }}>
                          {formatCurrency(orderNet, storeCurrency)}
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
    </div>
  );
};

export default ShopifyOrders;
