import React, { useState, useEffect, useCallback } from "react";
import { getAttributionOverview, getAttributionOrders } from "../services/attribution.api.js";
import { AttributionSummary } from "../components/AttributionSummary.jsx";
import { AttributionGroupCard } from "../components/AttributionGroupCard.jsx";
import { AttributionDistribution } from "../components/AttributionDistribution.jsx";
import { AttributionChannelTable } from "../components/AttributionChannelTable.jsx";
import { AttributionDailyChart } from "../components/AttributionDailyChart.jsx";
import { AttributionFilters } from "../components/AttributionFilters.jsx";
import { AttributionOrderTable } from "../components/AttributionOrderTable.jsx";
import { AttributionOrderDrawer } from "../components/AttributionOrderDrawer.jsx";

import DateFilter from "../../meta/components/DateFilter.jsx";
import ShopifyAccountSwitcher from "../../shopify/components/ShopifyAccountSwitcher.jsx";
import ShopifyLockedState from "../../shopify/components/ShopifyLockedState.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import { useDebounce } from "../../../hooks/useDebounce.js";
import { getErrorMessage } from "../../../utils/error.js";
import { RotateCcw } from "lucide-react";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import Button from "../../../components/ui/Button.jsx";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

/**
 * AttributionOverview Page Component.
 * Main dashboard view for Shopify revenue attribution analysis.
 */
export const AttributionOverview = () => {
  // Account & Locked State
  const [activeAccount, setActiveAccount] = useState("");
  const [isLocked, setIsLocked] = useState(false);

  // Date Range State
  const [dateParams, setDateParams] = useState({ datePreset: "last_7d" });

  // Overview Data State
  const [overviewData, setOverviewData] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const { isDisplayLoading: isOverviewDisplayLoading, handleComplete: handleOverviewComplete } = usePageLoading(overviewLoading);
  const [overviewError, setOverviewError] = useState(null);

  // Orders Data State & Filters
  const [orders, setOrders] = useState([]);
  const [ordersPagination, setOrdersPagination] = useState({ currentPage: 1, totalPages: 1, limit: 20, totalItems: 0 });
  const [ordersLoading, setOrdersLoading] = useState(true);
  const { isDisplayLoading: isOrdersDisplayLoading, handleComplete: handleOrdersComplete } = usePageLoading(ordersLoading);
  const [ordersError, setOrdersError] = useState(null);

  // Order Filters State
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearch = useDebounce(searchTerm, 300);
  const [groupFilter, setGroupFilter] = useState("");
  const [channelFilter, setChannelFilter] = useState("");
  const [financialStatusFilter, setFinancialStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // Order Details Drawer State
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, groupFilter, channelFilter, financialStatusFilter, dateParams]);

  // Handle Account Switcher load event
  const handleAccountsLoaded = useCallback(({ accounts, activeAccount: initialActive }) => {
    if (!accounts || accounts.length === 0) {
      setIsLocked(true);
      setOverviewLoading(false);
      setOrdersLoading(false);
    } else {
      setIsLocked(false);
      if (initialActive) {
        setActiveAccount(initialActive);
      }
    }
  }, []);

  // Handle Account Changed
  const handleAccountChanged = useCallback((newAccount) => {
    setActiveAccount(newAccount);
  }, []);

  // Fetch Overview Data
  const startOverviewRequest = useLatestRequest(["attribution"]);
  const fetchOverview = useCallback(async () => {
    if (isLocked) return;
    const request = startOverviewRequest();
    try {
      if (request.needsLoader) setOverviewLoading(true);
      setOverviewError(null);
      const res = await getAttributionOverview(dateParams, { signal: request.signal });
      if (!request.isCurrent()) return;
      if (res && res.data) {
        setOverviewData(res.data);
      }
      request.markLoaded();
    } catch (err) {
      if (!request.isCurrent() || isAbortError(err)) return;
      setOverviewError(getErrorMessage(err));
    } finally {
      if (request.isCurrent()) {
        setOverviewLoading(false);
      }
    }
  }, [dateParams, isLocked, startOverviewRequest]);

  // Fetch Orders Data
  const startOrdersRequest = useLatestRequest(["attribution"]);
  const fetchOrders = useCallback(async () => {
    if (isLocked) return;
    const request = startOrdersRequest();
    try {
      if (request.needsLoader) setOrdersLoading(true);
      setOrdersError(null);
      const query = {
        ...dateParams,
        page,
        limit,
        search: debouncedSearch,
        group: groupFilter,
        channel: channelFilter,
        financialStatus: financialStatusFilter,
      };
      const res = await getAttributionOrders(query, { signal: request.signal });
      if (!request.isCurrent()) return;
      if (res && res.data) {
        setOrders(Array.isArray(res.data) ? res.data : []);
        setOrdersPagination(res.meta?.pagination || { currentPage: page, totalPages: 1, limit, totalItems: res.data.length });
      }
      request.markLoaded();
    } catch (err) {
      if (!request.isCurrent() || isAbortError(err)) return;
      setOrdersError(getErrorMessage(err));
    } finally {
      if (request.isCurrent()) {
        setOrdersLoading(false);
      }
    }
  }, [dateParams, page, limit, debouncedSearch, groupFilter, channelFilter, financialStatusFilter, isLocked, startOrdersRequest]);

  // Trigger data fetches
  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleRefresh = () => {
    fetchOverview();
    fetchOrders();
  };

  const handleRowClick = (order) => {
    setSelectedOrder(order);
    setIsDrawerOpen(true);
  };

  if (isLocked) {
    return <ShopifyLockedState />;
  }

  const overall = overviewData?.overall || {};
  // Store currency reported by the backend (Phase 3 - P3.5); INR only when unknown.
  const storeCurrency = overall?.currency || "INR";
  const groups = overviewData?.groups || {};
  const channels = overviewData?.channels || [];
  const daily = overviewData?.daily || [];

  return (
    <div className="vi-page">
      <PageHeader
        title="Attribution"
        subtitle="Where your Shopify revenue comes from, by channel and campaign."
        actions={
          <Button variant="secondary" onClick={handleRefresh} title="Refresh attribution data">
            <RotateCcw size={15} /> Refresh
          </Button>
        }
        filters={
          <>
            <DateFilter onChange={(params) => setDateParams(params)} initialPreset="last_7d" />
            <ShopifyAccountSwitcher onAccountChanged={handleAccountChanged} onAccountsLoaded={handleAccountsLoaded} />
          </>
        }
      />

      {/* OVERVIEW SECTION */}
      {overviewError ? (
        <ErrorState message={overviewError} onRetry={fetchOverview} />
      ) : isOverviewDisplayLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px", marginBottom: "32px" }}>
          <ContextualLoader isLoading={overviewLoading} failed={Boolean(overviewError)} onComplete={handleOverviewComplete} label="Loading Attribution Data" minHeight="auto" />
          <Skeleton height="100px" />
          <Skeleton height="200px" />
          <Skeleton height="300px" />
        </div>
      ) : (
        <>
          {/* Top KPI Metrics Row */}
          <AttributionSummary overall={overall} groups={groups} currency={storeCurrency} />

          {/* Top-Level Attribution Split Cards (META, GOOGLE, NOT ATTRIBUTION) */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))",
              gap: "20px",
              marginBottom: "24px",
            }}
          >
            <AttributionGroupCard groupKey="meta" data={groups.meta} currency={storeCurrency} />
            <AttributionGroupCard groupKey="google" data={groups.google} currency={storeCurrency} />
            <AttributionGroupCard groupKey="not_attribution" data={groups.not_attribution} currency={storeCurrency} />
          </div>

          {/* Visual Channel Distribution Horizontal Stacked Bar */}
          <AttributionDistribution groups={groups} totalOrders={overall.totalOrders || 0} />

          {/* 7 Channels Analytical Breakdown Table */}
          <AttributionChannelTable channels={channels} currency={storeCurrency} />

          {/* Daily Attribution Performance Chart */}
          <AttributionDailyChart dailyData={daily} currency={storeCurrency} />
        </>
      )}

      {/* ORDERS SECTION */}
      <div style={{ marginTop: "32px" }}>
        <AttributionFilters
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          groupFilter={groupFilter}
          onGroupFilterChange={setGroupFilter}
          channelFilter={channelFilter}
          onChannelFilterChange={setChannelFilter}
          financialStatusFilter={financialStatusFilter}
          onFinancialStatusFilterChange={setFinancialStatusFilter}
        />

        {ordersError ? (
          <ErrorState message={ordersError} onRetry={fetchOrders} />
        ) : isOrdersDisplayLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <ContextualLoader isLoading={ordersLoading} failed={Boolean(ordersError)} onComplete={handleOrdersComplete} label="Loading Attribution Orders" minHeight="auto" />
            <Skeleton height="320px" />
          </div>
        ) : (
          <AttributionOrderTable
            orders={orders}
            pagination={ordersPagination}
            onPageChange={(newPage) => setPage(newPage)}
            onPageSizeChange={(newLimit) => {
              setLimit(newLimit);
              setPage(1);
            }}
            onSelectOrder={handleRowClick}
            currency={storeCurrency}
          />
        )}
      </div>

      {/* Order Details Slide-Over Drawer */}
      <AttributionOrderDrawer
        order={selectedOrder}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        currency={storeCurrency}
      />
    </div>
  );
};

export default AttributionOverview;
