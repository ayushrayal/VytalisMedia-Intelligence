import React, { useState, useEffect, useCallback, useMemo } from "react";
import { getCreatives, getCreativeCardPreferences, updateCreativeCardPreferences } from "../services/meta.api.js";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import AccountSwitcher from "../components/AccountSwitcher.jsx";
import DateFilter from "../components/DateFilter.jsx";
import SpendFilter from "../components/SpendFilter.jsx";
import StatusFilter from "../components/StatusFilter.jsx";
import StatusBadge, { getNormalizedStatus } from "../components/StatusBadge.jsx";
import CreativeCard from "../components/CreativeCard.jsx";
import CreativeDetailsDrawer from "../components/CreativeDetailsDrawer.jsx";
import CustomizeCardsModal from "../components/CustomizeCardsModal.jsx";
import Pagination from "../../../components/ui/Pagination.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import Button from "../../../components/ui/Button.jsx";
import { getErrorMessage } from "../../../utils/error.js";
import { Sliders, LayoutGrid } from "lucide-react";
import { getCreativePreferences, saveCreativePreferences } from "../../../utils/creativePreferences.js";
import { checkIsSingleDay, aggregateCreativesData } from "../utils/creativeAggregator.js";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

/**
 * Creatives Page Component.
 * Features:
 * 1. Creative Gallery - main paginated visual ad creative breakdown grid
 * 2. Winning Creatives - filtered section for creatives with ROAS above threshold (highest ROAS first)
 * 3. Poor Performers - filtered section for creatives with ROAS below threshold (worst ROAS first)
 * - 100% Client-side derived dataset without redundant backend API calls
 * - Persistent threshold & KPI preferences across page reloads
 */
export const Creatives = () => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);
  const [dateParams, setDateParams] = useState({ datePreset: "last_7d" });

  // User Preference State - Lazy initialization directly from localStorage on Frame 1
  const [cardPreferences, setCardPreferences] = useState(() => getCreativePreferences());
  const [isCustomizeModalOpen, setIsCustomizeModalOpen] = useState(false);

  // Local Filter State
  const [spendFilter, setSpendFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  // Drawer Detail State
  const [selectedCreative, setSelectedCreative] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Fetch creative performance records
  const startDataRequest = useLatestRequest(["meta"]);
  const fetchData = useCallback(async () => {
    const request = startDataRequest();
    try {
      if (request.needsLoader) setLoading(true);
      setError(null);
      const res = await getCreatives(dateParams, { signal: request.signal });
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

  // Optionally sync customizable card KPI preferences from backend on mount ONLY if no local saved preference exists
  const fetchPreferences = useCallback(async () => {
    try {
      const hasLocalCustomization = localStorage.getItem("vytalis_creative_card_preferences");
      if (!hasLocalCustomization) {
        const res = await getCreativeCardPreferences();
        if (res.data && typeof res.data === "object" && res.data.primaryMetrics?.length > 0) {
          const saved = saveCreativePreferences(res.data);
          setCardPreferences(saved || res.data);
        }
      }
    } catch (err) {
      // Backend sync error fallback to local storage state
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    fetchPreferences();
  }, [fetchPreferences]);

  // Save updated preferences immediately to localStorage and React state, then sync to backend
  const handleSavePreferences = async (newPrefs) => {
    const saved = saveCreativePreferences(newPrefs);
    setCardPreferences(saved || newPrefs);

    try {
      await updateCreativeCardPreferences(newPrefs);
    } catch (err) {
      console.warn("Backend preference sync warning:", err);
    }
  };

  const handleWinningThresholdChange = (val) => {
    const updated = { ...cardPreferences, winningRoasThreshold: val };
    handleSavePreferences(updated);
  };

  const handlePoorThresholdChange = (val) => {
    const updated = { ...cardPreferences, poorRoasThreshold: val };
    handleSavePreferences(updated);
  };

  // Determine if selected date range represents a single calendar day
  const isSingleDay = useMemo(() => {
    return checkIsSingleDay(dateParams, data);
  }, [dateParams, data]);

  // Aggregate raw dataset based on date range (multi-day aggregates to 1 card per creative)
  const aggregatedData = useMemo(() => {
    return aggregateCreativesData(data, isSingleDay);
  }, [data, isSingleDay]);

  // Combined Single Filtered Dataset
  const filteredData = useMemo(() => {
    return aggregatedData.filter((row) => {
      // 1. Status Filter
      const rawStatus = row.effective_status || row.ad_effective_status || row.ad_status || row.status || row.adset_status || row.campaign_status;
      let matchesStatus = true;
      if (statusFilter !== "all") {
        const normStatus = getNormalizedStatus(rawStatus);
        matchesStatus = normStatus === statusFilter;
      }

      // 2. Spend Filter
      const numericSpend = Number(row.spend || 0);
      const matchesSpend = spendFilter === "all" || numericSpend >= Number(spendFilter);

      return matchesStatus && matchesSpend;
    });
  }, [aggregatedData, statusFilter, spendFilter]);

  // Reset pagination to page 1 whenever ANY filter or underlying dataset changes
  useEffect(() => {
    setCurrentPage(1);
  }, [data, statusFilter, spendFilter, dateParams]);

  // Calculate total pages based strictly on FILTERED dataset length
  const totalPages = Math.ceil(filteredData.length / pageSize) || 1;
  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  // Slice paginated subset ONLY AFTER filtering
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  }, [filteredData, currentPage, pageSize]);

  const handleClearFilters = () => {
    setSpendFilter("all");
    setStatusFilter("all");
  };

  const handleCardClick = (creative) => {
    setSelectedCreative(creative);
    setIsDrawerOpen(true);
  };

  return (
    <div className="vi-page">
      <PageHeader
        title="Creatives"
        subtitle="Every ad creative with its spend, results and engagement for the selected period."
        actions={
          <Button variant="secondary" onClick={() => setIsCustomizeModalOpen(true)}>
            <Sliders size={15} /> Customize cards
          </Button>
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
          <ContextualLoader isLoading={loading} failed={Boolean(error)} onComplete={handleComplete} section="meta-creatives" minHeight="auto" />
          <div className="vi-grid vi-grid--creatives">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} height="372px" />
            ))}
          </div>
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={fetchData} />
      ) : data.length === 0 ? (
        <EmptyState title="No creatives yet" description="No ad creative performance was found for the selected period." />
      ) : filteredData.length === 0 ? (
        <EmptyState
          title="No creatives match these filters"
          description="Try a different spend or status filter."
          action={
            <Button variant="secondary" onClick={handleClearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <section className="vi-section">
          <div className="vi-section__head">
            <h2 className="vi-section-title">
              <LayoutGrid size={17} style={{ color: "var(--vi-text-3)" }} />
              Gallery
              <span className="vi-section-title__count">
                {paginatedData.length} of {filteredData.length}
              </span>
            </h2>
          </div>

          <div className="vi-grid vi-grid--creatives">
            {paginatedData.map((row, idx) => {
              const creativeKey = `gallery-${row.ad_id || row.id || "creative"}-${row.date || ""}-${idx}`;
              return <CreativeCard key={creativeKey} creative={row} preferences={cardPreferences} onClick={() => handleCardClick(row)} />;
            })}
          </div>

          <div className="vi-card vi-card--flush">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              pageSize={pageSize}
              totalItems={filteredData.length}
              onPageChange={setCurrentPage}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setCurrentPage(1);
              }}
              pageSizeOptions={[12, 24, 48]}
            />
          </div>
        </section>
      )}

      {/* Customize Cards Preference Modal */}
      <CustomizeCardsModal
        isOpen={isCustomizeModalOpen}
        onClose={() => setIsCustomizeModalOpen(false)}
        currentPreferences={cardPreferences}
        onSave={handleSavePreferences}
      />

      {/* Right-Side Detail Drawer */}
      <CreativeDetailsDrawer
        creative={selectedCreative}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        dateParams={dateParams}
      />
    </div>
  );
};

export default Creatives;
