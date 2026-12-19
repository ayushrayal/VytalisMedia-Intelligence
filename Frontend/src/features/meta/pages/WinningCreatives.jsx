import React, { useState, useEffect, useCallback, useMemo } from "react";
import { getCreatives, getCreativeCardPreferences, updateCreativeCardPreferences } from "../services/meta.api.js";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import AccountSwitcher from "../components/AccountSwitcher.jsx";
import DateFilter from "../components/DateFilter.jsx";
import SpendFilter from "../components/SpendFilter.jsx";
import StatusFilter from "../components/StatusFilter.jsx";
import { getNormalizedStatus } from "../components/StatusBadge.jsx";
import CreativeDetailsDrawer from "../components/CreativeDetailsDrawer.jsx";
import CustomizeCardsModal from "../components/CustomizeCardsModal.jsx";
import WinningCreativesSection from "../components/WinningCreativesSection.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import Button from "../../../components/ui/Button.jsx";
import { getErrorMessage } from "../../../utils/error.js";
import { Sliders } from "lucide-react";
import { getCreativePreferences, saveCreativePreferences } from "../../../utils/creativePreferences.js";
import { checkIsSingleDay, aggregateCreativesData } from "../utils/creativeAggregator.js";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

/**
 * Dedicated Winning Creatives Page Component.
 * Route: /meta/winning-creatives
 * Features:
 * - Displays creatives performing above the selected ROAS threshold (sorted highest ROAS first)
 * - Shared account, date range, spend, and status filter controls
 * - Dynamic ROAS threshold selector with frame-1 persistence across reloads
 * - Reuses existing CreativeCard, CustomizeCardsModal, and CreativeDetailsDrawer
 */
export const WinningCreatives = () => {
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

  // Drawer Detail State
  const [selectedCreative, setSelectedCreative] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Fetch creative performance records using existing getCreatives API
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

  // Sync preferences on mount if no local storage preference exists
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
      // Keep local storage state
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    fetchPreferences();
  }, [fetchPreferences]);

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
      const rawStatus = row.effective_status || row.ad_effective_status || row.ad_status || row.status || row.adset_status || row.campaign_status;
      let matchesStatus = true;
      if (statusFilter !== "all") {
        const normStatus = getNormalizedStatus(rawStatus);
        matchesStatus = normStatus === statusFilter;
      }

      const numericSpend = Number(row.spend || 0);
      const matchesSpend = spendFilter === "all" || numericSpend >= Number(spendFilter);

      return matchesStatus && matchesSpend;
    });
  }, [aggregatedData, statusFilter, spendFilter]);

  const handleClearFilters = () => {
    setSpendFilter("all");
    setStatusFilter("all");
  };

  const handleCardClick = (creative) => {
    setSelectedCreative(creative);
    setIsDrawerOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Winning Creatives"
        subtitle="Creatives performing above the selected ROAS threshold."
        actions={
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => setIsCustomizeModalOpen(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "8px 14px",
                borderRadius: "8px",
                border: "1px solid var(--color-border, #E5E7EB)",
                backgroundColor: "#FFFFFF",
                color: "var(--color-text-primary, #0F172A)",
                fontSize: "0.825rem",
                fontWeight: "600",
                cursor: "pointer",
                boxShadow: "0 1px 2px rgba(0, 0, 0, 0.05)",
                transition: "all 0.15s ease",
              }}
            >
              <Sliders size={14} color="#0A84FF" />
              <span>Customize Cards</span>
            </button>
            <AccountSwitcher onAccountSwitched={fetchData} />
            <DateFilter onChange={(params) => setDateParams(params)} />
            <SpendFilter value={spendFilter} onChange={setSpendFilter} />
            <StatusFilter value={statusFilter} onChange={setStatusFilter} />
          </div>
        }
      />

      {isDisplayLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <ContextualLoader isLoading={loading} onComplete={handleComplete} section="meta-winning" minHeight="auto" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "20px" }}>
            <Skeleton height="360px" />
            <Skeleton height="360px" />
            <Skeleton height="360px" />
            <Skeleton height="360px" />
          </div>
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={fetchData} />
      ) : data.length === 0 ? (
        <EmptyState title="No Ad Creatives Found" description="No ad creative performance records were found for the selected date range." />
      ) : filteredData.length === 0 ? (
        <EmptyState
          title="No creatives found"
          description="Try changing your filters."
          action={
            <Button variant="outline" onClick={handleClearFilters}>
              Clear Filters
            </Button>
          }
        />
      ) : (
        <WinningCreativesSection
          creatives={filteredData}
          preferences={cardPreferences}
          onCardClick={handleCardClick}
          onThresholdChange={handleWinningThresholdChange}
        />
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

export default WinningCreatives;
