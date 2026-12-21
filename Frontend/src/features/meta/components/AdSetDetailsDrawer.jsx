import React, { useState, useEffect, useRef, useMemo } from "react";
import { getCreatives } from "../services/meta.api.js";
import StatusBadge, { getNormalizedStatus } from "./StatusBadge.jsx";
import CreativeCard from "./CreativeCard.jsx";
import AdSetBreakdowns from "./AdSetBreakdowns.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import { Image as ImageIcon, BarChart3, Layers, PieChart, Megaphone, Hash } from "lucide-react";
import Drawer from "../../../components/ui/drawer.jsx";
import Tabs from "../../../components/ui/tabs.jsx";
import StatGroup from "../../../components/ui/stat-group.jsx";
import CopyText from "../../../components/ui/copy-text.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";
import { getErrorMessage } from "../../../utils/error.js";
import { getCreativePreferences } from "../../../utils/creativePreferences.js";
import { checkIsSingleDay, aggregateCreativesData } from "../utils/creativeAggregator.js";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

/**
 * Metric Formatter displaying '—' for unavailable (null/undefined) metrics.
 */
const formatMetric = (val, type, currency = "INR") => {
  if (val === null || val === undefined || val === "" || isNaN(Number(val))) {
    return "—";
  }
  const num = Number(val);
  switch (type) {
    case "currency":
      return formatCurrency(num, currency);
    case "percentage":
      return formatPercentage(num);
    case "roas":
      return `${num.toFixed(2)}x`;
    case "number":
      return formatNumber(num);
    case "decimal":
      return num.toFixed(2);
    default:
      return num.toLocaleString();
  }
};

/**
 * AdSetDetailsDrawer Component.
 * Right-side detail drawer for Meta Ad Set drill-down showing creatives belonging to the Ad Set.
 * 
 * Features:
 * - Header: [Ad Set Name] [Status Badge], Campaign Name, Ad Set ID
 * - Tabs: Creatives (N) | Performance
 * - Reuses existing getCreatives(dateParams) API and filters strictly by adset_id
 * - Reuses aggregateCreativesData to deduplicate/aggregate multi-day records without metric loss
 * - Reuses exact CreativeCard component with saved user KPI card preferences
 * - Handles loading skeleton and proper empty state
 */
export const AdSetDetailsDrawer = ({
  adset = null,
  isOpen = false,
  onClose,
  dateParams = {},
  onSelectCreative,
  spendFilter = "all",
  statusFilter = "all",
}) => {
  const [rawCreatives, setRawCreatives] = useState([]);
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState("creatives"); // "creatives" | "performance"

  // User Creative Card Preferences for custom KPI cards
  const [cardPreferences, setCardPreferences] = useState(() => getCreativePreferences());

  const contentRef = useRef(null);

  const targetAdSetId = adset ? String(adset.adset_id || adset.id || "").trim() : "";
  const adsetName = adset ? adset.adset_name || adset.name || "Ad Set Details" : "Ad Set Details";
  const campaignName = adset ? adset.campaign || adset.campaign_name || "—" : "—";
  const adsetStatus = adset ? adset.effective_status || adset.adset_status || adset.status || "ACTIVE" : "ACTIVE";
  const currency = adset?.currency || "INR";

  // Fetch all creatives from existing getCreatives API when drawer opens
  const startCreativesDataRequest = useLatestRequest(["meta"]);
  const fetchCreativesData = async () => {
    if (!isOpen || !adset) return;
    const request = startCreativesDataRequest();
    try {
      setLoading(true);
      setError(null);
      const res = await getCreatives(dateParams, { signal: request.signal });
      if (!request.isCurrent()) return;
      if (res && res.data) {
        const dataArr = Array.isArray(res.data) ? res.data : [];
        setRawCreatives(dataArr);
      } else {
        setRawCreatives([]);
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
  };

  useEffect(() => {
    if (isOpen && adset) {
      setActiveTab("creatives");
      setCardPreferences(getCreativePreferences());
      fetchCreativesData();
    }
  }, [isOpen, adset, dateParams]);

  // Scroll content area to top on tab change
  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // 1. Determine if single day range
  const isSingleDay = useMemo(() => {
    return checkIsSingleDay(dateParams, rawCreatives);
  }, [dateParams, rawCreatives]);

  // 2. Aggregate raw creatives multi-day dataset using creative identity
  const aggregatedCreatives = useMemo(() => {
    return aggregateCreativesData(rawCreatives, isSingleDay);
  }, [rawCreatives, isSingleDay]);

  // 3. Filter creatives strictly by adset_id
  const adsetCreatives = useMemo(() => {
    if (!targetAdSetId) return [];
    return aggregatedCreatives.filter((cr) => {
      const crAdsetId = String(cr.adset_id || cr.adsetId || "").trim();
      return crAdsetId === targetAdSetId;
    });
  }, [aggregatedCreatives, targetAdSetId]);

  // 4. Apply current spend and status filters
  const filteredCreatives = useMemo(() => {
    return adsetCreatives.filter((row) => {
      const numericSpend = Number(row.spend || 0);
      const matchesSpend = spendFilter === "all" || numericSpend >= Number(spendFilter);

      const rawStatus = row.effective_status || row.ad_effective_status || row.ad_status || row.status || "ACTIVE";
      let matchesStatus = true;
      if (statusFilter !== "all") {
        const normStatus = getNormalizedStatus(rawStatus);
        matchesStatus = normStatus === statusFilter;
      }

      return matchesSpend && matchesStatus;
    });
  }, [adsetCreatives, spendFilter, statusFilter]);

  if (!isOpen || !adset) return null;

  const tabs = [
    { id: "creatives", label: "Creatives", icon: <ImageIcon size={14} />, count: loading ? "…" : filteredCreatives.length },
    { id: "performance", label: "Performance", icon: <BarChart3 size={14} /> },
    { id: "breakdowns", label: "Breakdowns", icon: <PieChart size={14} /> },
  ];

  return (
    <Drawer
      open={isOpen}
      onClose={onClose}
      ariaLabel="Ad set details"
      width={880}
      bodyRef={contentRef}
      eyebrow={
        <>
          <span className="vi-badge">
            <Layers size={12} /> Ad set
          </span>
          <StatusBadge status={adsetStatus} />
        </>
      }
      title={adsetName}
      meta={
        <>
          <span className="vi-drawer__meta-item" title={campaignName}>
            <Megaphone size={13} />
            <span className="vi-truncate">{campaignName}</span>
          </span>
          {targetAdSetId && (
            <span className="vi-drawer__meta-item vi-drawer__meta-item--id">
              <Hash size={13} />
              <CopyText value={targetAdSetId} label="Ad set ID" />
            </span>
          )}
        </>
      }
      tabs={<Tabs tabs={tabs} value={activeTab} onChange={setActiveTab} ariaLabel="Ad set details" />}
    >
      {isDisplayLoading ? (
        <>
          <ContextualLoader isLoading={loading} failed={Boolean(error)} onComplete={handleComplete} label="Loading ad set" minHeight="auto" />
          <div className="vi-grid vi-grid--creatives">
            <Skeleton height="340px" />
            <Skeleton height="340px" />
            <Skeleton height="340px" />
          </div>
        </>
      ) : error ? (
        <ErrorState message="Couldn't load creatives for this ad set." onRetry={fetchCreativesData} />
      ) : (
        <>
          {activeTab === "creatives" &&
            (filteredCreatives.length === 0 ? (
              <div className="vi-state">
                <span className="vi-state__icon">
                  <ImageIcon size={20} />
                </span>
                <p className="vi-state__title">No creatives</p>
                <p className="vi-state__text">This ad set has no creatives for the selected period and filters.</p>
              </div>
            ) : (
              <div className="vi-grid vi-grid--creatives">
                {filteredCreatives.map((cr, idx) => (
                  <CreativeCard
                    key={`adset-creative-${cr.ad_id || cr.creative_id || cr.id || idx}-${idx}`}
                    creative={cr}
                    preferences={cardPreferences}
                    onClick={() => {
                      if (onSelectCreative) onSelectCreative(cr);
                    }}
                  />
                ))}
              </div>
            ))}

          {activeTab === "performance" && (
            <>
              <StatGroup
                title="Results"
                note={`${adsetCreatives.length} ${adsetCreatives.length === 1 ? "creative" : "creatives"}`}
                cols={3}
                items={[
                  { label: "Amount spent", value: formatMetric(adset.spend, "currency", currency) },
                  { label: "Purchases", value: formatMetric(adset.purchases, "number") },
                  { label: "Purchase value", value: formatMetric(adset.purchase_conversion_value, "currency", currency) },
                  { label: "Purchase ROAS", value: formatMetric(adset.purchase_roas ?? adset.roas, "roas"), tone: "accent" },
                  { label: "Cost per result", value: formatMetric(adset.cost_per_result, "currency", currency) },
                  { label: "Frequency", value: formatMetric(adset.frequency, "decimal") },
                ]}
              />
              <StatGroup
                title="Conversion funnel"
                cols={3}
                items={[
                  { label: "Add to cart", value: formatMetric(adset.actions_add_to_cart ?? adset.add_to_cart, "number") },
                  { label: "Checkout initiated", value: formatMetric(adset.actions_initiate_checkout ?? adset.initiate_checkout, "number") },
                  { label: "Purchases", value: formatMetric(adset.purchases, "number") },
                ]}
              />
              <StatGroup
                title="Delivery and efficiency"
                cols={3}
                items={[
                  { label: "Impressions", value: formatMetric(adset.impressions, "number") },
                  { label: "Reach", value: formatMetric(adset.reach, "number") },
                  { label: "Clicks", value: formatMetric(adset.clicks, "number") },
                  { label: "CTR", value: formatMetric(adset.ctr, "percentage") },
                  { label: "Unique outbound CTR", value: formatMetric(adset.unique_outbound_clicks_ctr_outbound_click ?? adset.unique_outbound_clicks_ctr, "percentage") },
                  { label: "CPC", value: formatMetric(adset.cpc, "currency", currency) },
                  { label: "CPM", value: formatMetric(adset.cpm, "currency", currency) },
                ]}
              />
            </>
          )}

          {activeTab === "breakdowns" && <AdSetBreakdowns adSetId={targetAdSetId} dateParams={dateParams} currency={currency} titlePrefix="Ad Set" />}
        </>
      )}
    </Drawer>
  );
};

export default AdSetDetailsDrawer;
