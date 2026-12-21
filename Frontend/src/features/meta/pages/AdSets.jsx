import React, { useState, useEffect, useCallback, useMemo } from "react";
import ColumnCustomizer from "../../../components/table/ColumnCustomizer.jsx";
import useColumnPreferences from "../../../hooks/useColumnPreferences.js";
import { ADSET_COLUMNS } from "../../../config/tableColumns.js";
import { getAdsets } from "../services/meta.api.js";
import { ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import AccountSwitcher from "../components/AccountSwitcher.jsx";
import DateFilter from "../components/DateFilter.jsx";
import SpendFilter from "../components/SpendFilter.jsx";
import StatusFilter from "../components/StatusFilter.jsx";
import StatusBadge, { getNormalizedStatus } from "../components/StatusBadge.jsx";
import AdSetDetailsDrawer from "../components/AdSetDetailsDrawer.jsx";
import CreativeDetailsDrawer from "../components/CreativeDetailsDrawer.jsx";
import Pagination from "../../../components/ui/Pagination.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import Button from "../../../components/ui/Button.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";
import { getErrorMessage } from "../../../utils/error.js";
import { aggregateAdSetsData } from "../utils/adsetAggregator.js";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

/**
 * AdSets Page Component.
 * Features:
 * - Reusable Column Customization System with localStorage persistence
 * - Ad set audience delivery and performance table
 * - Global dataset sorting (Ad Set Name, Campaign, Status, Spend, Impressions, Reach, Clicks, CTR, CPC)
 * - Sticky first column for Ad Set Name
 * - Client-side pagination (Default: 10 per page, options: 10, 25, 50)
 */
export const AdSets = () => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);
  const [dateParams, setDateParams] = useState({ datePreset: "last_7d" });

  // Column Preference Hook for Ad Sets
  const {
    allColumns,
    orderedKeys,
    visibleKeys,
    visibleColumns,
    savePreferences,
    resetToDefaults,
  } = useColumnPreferences("vytalis_adset_columns", ADSET_COLUMNS);

  // Local Filter State
  const [spendFilter, setSpendFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Sorting State
  const [sortField, setSortField] = useState("spend");
  const [sortOrder, setSortOrder] = useState("desc");

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Hover state for sticky cell background styling

  // Drawer States
  const [selectedAdSet, setSelectedAdSet] = useState(null);
  const [isAdSetDrawerOpen, setIsAdSetDrawerOpen] = useState(false);

  const [selectedCreative, setSelectedCreative] = useState(null);
  const [isCreativeDrawerOpen, setIsCreativeDrawerOpen] = useState(false);

  const handleRowClick = (row) => {
    setSelectedAdSet(row);
    setIsAdSetDrawerOpen(true);
  };

  const handleSelectCreative = (creative) => {
    setSelectedCreative(creative);
    setIsCreativeDrawerOpen(true);
  };

  const startDataRequest = useLatestRequest(["meta"]);

  const fetchData = useCallback(async () => {
    const request = startDataRequest();
    try {
      if (request.needsLoader) setLoading(true);
      setError(null);
      const res = await getAdsets(dateParams, { signal: request.signal });
      if (!request.isCurrent()) return;
      if (res.data) {
        setData(Array.isArray(res.data) ? res.data : []);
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
  }, [dateParams, startDataRequest]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Aggregated Unique Ad Sets Dataset (grouped by adset_id)
  const aggregatedData = useMemo(() => {
    return aggregateAdSetsData(data);
  }, [data]);

  // Derived Filtered Array
  const filteredData = useMemo(() => {
    return aggregatedData.filter((row) => {
      const numericSpend = Number(row.spend || 0);
      const matchesSpend = spendFilter === "all" || numericSpend >= Number(spendFilter);

      const rawStatus = row.effective_status || row.adset_status || row.status || "ACTIVE";
      const normStatus = getNormalizedStatus(rawStatus);
      const matchesStatus = statusFilter === "all" || normStatus === statusFilter;

      return matchesSpend && matchesStatus;
    });
  }, [aggregatedData, spendFilter, statusFilter]);

  // 1. Sort complete dataset FIRST before pagination
  const sortedData = useMemo(() => {
    return [...filteredData].sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];

      if (["spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm", "frequency", "purchases", "purchase_conversion_value", "cost_per_result", "purchase_roas", "actions_add_to_cart", "actions_initiate_checkout", "unique_outbound_clicks_ctr_outbound_click"].includes(sortField)) {
        valA = Number(valA || 0);
        valB = Number(valB || 0);
      } else {
        valA = String(valA || "").toLowerCase();
        valB = String(valB || "").toLowerCase();
      }

      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredData, sortField, sortOrder]);

  useEffect(() => {
    setCurrentPage(1);
  }, [data, spendFilter, statusFilter, sortField, sortOrder]);

  const totalPages = Math.ceil(sortedData.length / pageSize) || 1;
  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  // 2. Slice paginated subset for DOM rendering
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedData.slice(start, start + pageSize);
  }, [sortedData, currentPage, pageSize]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("desc");
    }
  };

  const renderSortIndicator = (field) => {
    if (sortField !== field) return <ArrowUpDown size={12} style={{ opacity: 0.45 }} aria-hidden="true" />;
    return sortOrder === "asc" ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />;
  };

  const handleClearFilters = () => {
    setSpendFilter("all");
    setStatusFilter("all");
  };

  // Cell Renderer function for ad set fields
  const renderCellContent = (row, colId) => {
    const rawAddToCart = row.actions_add_to_cart ?? row.add_to_cart;
    const rawCheckout = row.actions_initiate_checkout ?? row.initiate_checkout;
    const rawUniqueCtr = row.unique_outbound_clicks_ctr_outbound_click ?? row.unique_outbound_clicks_ctr;
    const rawStatus = row.effective_status || row.adset_status || row.status || "ACTIVE";
    const adsetId = row.adset_id || row.id;

    switch (colId) {
      case "adset_name":
        return (
          <>
            <div className="vi-table__primary vi-truncate" style={{ maxWidth: 320 }} title={row.adset_name || row.adset || "—"}>
              {row.adset_name || row.adset || "—"}
            </div>
            {adsetId && <div className="vi-table__secondary vi-mono">ID {adsetId}</div>}
          </>
        );
      case "campaign":
        return <span className="vi-truncate" style={{ display: "inline-block", maxWidth: 260, color: "var(--vi-text-2)" }} title={row.campaign || ""}>{row.campaign || "—"}</span>;
      case "status":
        return <StatusBadge status={rawStatus} />;
      case "spend":
        return formatCurrency(row.spend, row.currency);
      case "cost_per_result":
        return row.cost_per_result !== null && row.cost_per_result !== undefined
          ? formatCurrency(row.cost_per_result, row.currency)
          : "—";
      case "purchases":
        return row.purchases !== null && row.purchases !== undefined
          ? formatNumber(row.purchases)
          : "—";
      case "purchase_conversion_value":
        return row.purchase_conversion_value !== null && row.purchase_conversion_value !== undefined
          ? formatCurrency(row.purchase_conversion_value, row.currency)
          : "—";
      case "purchase_roas":
        return row.purchase_roas !== null && row.purchase_roas !== undefined ? (
          <span style={{ color: "var(--vi-positive)", fontWeight: 600 }}>
            {`${Number(row.purchase_roas).toFixed(2)}x`}
          </span>
        ) : (
          "—"
        );
      case "actions_add_to_cart":
        return rawAddToCart !== null && rawAddToCart !== undefined
          ? formatNumber(rawAddToCart)
          : "—";
      case "actions_initiate_checkout":
        return rawCheckout !== null && rawCheckout !== undefined
          ? formatNumber(rawCheckout)
          : "—";
      case "reach":
        return formatNumber(row.reach);
      case "impressions":
        return formatNumber(row.impressions);
      case "clicks":
        return formatNumber(row.clicks);
      case "ctr":
        return formatPercentage(row.ctr);
      case "unique_outbound_clicks_ctr_outbound_click":
        return rawUniqueCtr !== null && rawUniqueCtr !== undefined
          ? formatPercentage(rawUniqueCtr)
          : "—";
      case "cpc":
        return formatCurrency(row.cpc, row.currency);
      case "cpm":
        return row.cpm !== null && row.cpm !== undefined
          ? formatCurrency(row.cpm, row.currency)
          : "—";
      case "frequency":
        return row.frequency !== null && row.frequency !== undefined
          ? Number(row.frequency).toFixed(2)
          : "—";
      default:
        return row[colId] !== undefined && row[colId] !== null ? String(row[colId]) : "—";
    }
  };

  return (
    <div className="vi-page">
      <PageHeader
        title="Ad sets"
        subtitle="Audience-level delivery and results for every ad set in the selected period."
        actions={
          <ColumnCustomizer
            allColumns={allColumns}
            orderedKeys={orderedKeys}
            visibleKeys={visibleKeys}
            onApply={savePreferences}
            onReset={resetToDefaults}
          />
        }
        filters={
          <>
            <DateFilter onChange={(params) => setDateParams(params)} />
            <AccountSwitcher onAccountSwitched={fetchData} />
            <SpendFilter value={spendFilter} onChange={setSpendFilter} />
            <StatusFilter value={statusFilter} onChange={setStatusFilter} />
          </>
        }
      />

      {isDisplayLoading ? (
        <div className="vi-stack vi-stack--lg">
          <ContextualLoader isLoading={loading} failed={Boolean(error)} onComplete={handleComplete} section="meta-adsets" minHeight="auto" />
          <Skeleton height="360px" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={fetchData} />
      ) : data.length === 0 ? (
        <EmptyState title="No Ad Sets Found" description="No ad set records were found for the selected date range." />
      ) : filteredData.length === 0 ? (
        <EmptyState
          title="No matching results found"
          description="No ad set records match your selected spend or status filters."
          action={
            <Button variant="secondary" onClick={handleClearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="vi-card vi-card--flush">
          <div className="vi-table-wrap vi-table-wrap--flat">
            <table className="vi-table">
              <thead>
                <tr>
                  {visibleColumns.map((col, colIdx) => (
                    <th
                      key={col.id}
                      className={`${colIdx === 0 ? "is-sticky" : ""}${col.align === "right" ? " is-num" : ""}`}
                      style={{ textAlign: col.align }}
                      aria-sort={sortField === col.id ? (sortOrder === "asc" ? "ascending" : "descending") : undefined}
                    >
                      <button type="button" className={`vi-th-sort${sortField === col.id ? " is-sorted" : ""}`} onClick={() => handleSort(col.id)}>
                        {col.label}
                        {renderSortIndicator(col.id)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paginatedData.map((row, idx) => (
                  <tr
                    key={idx}
                    className="is-clickable"
                    tabIndex={0}
                    onClick={() => handleRowClick(row)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRowClick(row);
                    }}
                  >
                    {visibleColumns.map((col, colIdx) => (
                      <td key={col.id} className={`${colIdx === 0 ? "is-sticky" : ""}${col.align === "right" ? " is-num" : ""}`} style={{ textAlign: col.align }}>
                        {renderCellContent(row, col.id)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={sortedData.length}
            onPageChange={setCurrentPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
            pageSizeOptions={[10, 25, 50]}
          />
        </div>
      )}

      {/* Ad Set Details Drawer */}
      <AdSetDetailsDrawer
        adset={selectedAdSet}
        isOpen={isAdSetDrawerOpen}
        onClose={() => setIsAdSetDrawerOpen(false)}
        dateParams={dateParams}
        onSelectCreative={handleSelectCreative}
        spendFilter={spendFilter}
        statusFilter={statusFilter}
      />

      {/* Nested Creative Details Drawer */}
      <CreativeDetailsDrawer
        creative={selectedCreative}
        isOpen={isCreativeDrawerOpen}
        onClose={() => setIsCreativeDrawerOpen(false)}
      />
    </div>
  );
};

export default AdSets;

