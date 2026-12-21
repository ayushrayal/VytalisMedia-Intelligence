import React, { useState, useEffect, useRef, useMemo } from "react";
import { getCampaignDetails } from "../services/meta.api.js";
import StatusBadge from "./StatusBadge.jsx";
import AdSetAccordionList from "./AdSetAccordionList.jsx";
import AdSetBreakdowns from "./AdSetBreakdowns.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import { Image as ImageIcon, Layers, BarChart3, PieChart, Megaphone, Hash, Target } from "lucide-react";
import Drawer from "../../../components/ui/drawer.jsx";
import Tabs from "../../../components/ui/tabs.jsx";
import StatGroup from "../../../components/ui/stat-group.jsx";
import CopyText from "../../../components/ui/copy-text.jsx";
import ViSelect from "../../../components/ui/vi-select.jsx";
import CreativeCard from "./CreativeCard.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";
import { getErrorMessage } from "../../../utils/error.js";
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
 * Normalizes effective status string to determine if creative is 'active' or 'inactive'.
 */
const normalizeCreativeStatus = (cr) => {
  const raw = (cr.effective_status || cr.status || cr.creative_status || "").toString().toLowerCase();
  return raw === "active" ? "active" : "inactive";
};

/**
 * CampaignDetailsDrawer Component.
 * Vytalis Intelligence Light-Theme Drawer for Meta Campaign details.
 */
export const CampaignDetailsDrawer = ({
  campaignId,
  isOpen,
  onClose,
  dateParams = {},
  onSelectCreative,
}) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState("adsets"); // "adsets" | "creatives" | "performance" | "breakdowns"
  const [selectedAdSetId, setSelectedAdSetId] = useState(null);

  // Creatives Tab State: Status Filter & Single-Open Expansion
  const [creativeStatusFilter, setCreativeStatusFilter] = useState("all"); // "all" | "active" | "inactive"
  const [expandedCreativeId, setExpandedCreativeId] = useState(null);

  const contentRef = useRef(null);

  // Fetch campaign details on drawer open or campaignId / dateParams change
  const startDetailsRequest = useLatestRequest(["meta"]);
  const fetchDetails = async () => {
    if (!campaignId) return;
    const request = startDetailsRequest();
    try {
      setLoading(true);
      setError(null);
      const res = await getCampaignDetails(campaignId, dateParams, { signal: request.signal });
      if (!request.isCurrent()) return;
      if (res && res.data) {
        setData(res.data);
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
    if (isOpen && campaignId) {
      setActiveTab("adsets");
      setCreativeStatusFilter("all");
      setExpandedCreativeId(null);
      setSelectedAdSetId(null);
      fetchDetails();
    }
  }, [isOpen, campaignId, dateParams]);

  // Default selectedAdSetId to first ad set when data loads
  useEffect(() => {
    if (data?.adSets && data.adSets.length > 0 && !selectedAdSetId) {
      const firstId = data.adSets[0].id || data.adSets[0].adset_id;
      if (firstId) setSelectedAdSetId(firstId);
    }
  }, [data?.adSets, selectedAdSetId]);

  // Scroll content area to top on tab change
  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  const campaign = data?.campaign || {};
  const adSets = data?.adSets || [];
  const rawCreatives = data?.creatives || [];
  const performance = data?.performance || {};
  const currency = campaign.currency || performance.currency || "INR";

  // 1. Determine if single day range
  const isSingleDay = useMemo(() => {
    return checkIsSingleDay(dateParams, rawCreatives);
  }, [dateParams, rawCreatives]);

  // 2. Aggregate raw creatives multi-day dataset using unique creative identity hierarchy
  const creatives = useMemo(() => {
    return aggregateCreativesData(rawCreatives, isSingleDay);
  }, [rawCreatives, isSingleDay]);

  // Filtered creatives list based on selected status filter
  const filteredCreatives = useMemo(() => {
    if (creativeStatusFilter === "all") return creatives;
    return creatives.filter((cr) => {
      const status = normalizeCreativeStatus(cr);
      if (creativeStatusFilter === "active") return status === "active";
      if (creativeStatusFilter === "inactive") return status !== "active";
      return true;
    });
  }, [creatives, creativeStatusFilter]);

  // Auto-collapse expanded creative if it disappears from filtered results
  useEffect(() => {
    if (
      expandedCreativeId &&
      !filteredCreatives.some((cr) => (cr.ad_id || cr.id) === expandedCreativeId)
    ) {
      setExpandedCreativeId(null);
    }
  }, [filteredCreatives, expandedCreativeId]);

  const handleCreativeToggle = (id) => {
    setExpandedCreativeId((currentId) => (currentId === id ? null : id));
  };

  if (!isOpen) return null;

  const tabs = [
    { id: "adsets", label: "Ad sets", icon: <Layers size={14} />, count: adSets.length || undefined },
    { id: "creatives", label: "Creatives", icon: <ImageIcon size={14} />, count: creatives.length || undefined },
    { id: "performance", label: "Performance", icon: <BarChart3 size={14} /> },
    { id: "breakdowns", label: "Breakdowns", icon: <PieChart size={14} /> },
  ];

  return (
    <Drawer
      open={isOpen}
      onClose={onClose}
      ariaLabel="Campaign details"
      width={880}
      bodyRef={contentRef}
      eyebrow={
        <>
          <span className="vi-badge">
            <Megaphone size={12} /> Campaign
          </span>
          {!loading && <StatusBadge status={campaign.status || "ACTIVE"} />}
        </>
      }
      title={loading ? <Skeleton height="22px" width="60%" /> : campaign.name || "Campaign details"}
      meta={
        !loading && (
          <>
            {campaign.objective && (
              <span className="vi-drawer__meta-item">
                <Target size={13} />
                {formatObjective(campaign.objective)}
              </span>
            )}
            <span className="vi-drawer__meta-item vi-drawer__meta-item--id">
              <Hash size={13} />
              <CopyText value={String(campaign.id || campaignId || "")} label="Campaign ID" />
            </span>
          </>
        )
      }
      tabs={<Tabs tabs={tabs} value={activeTab} onChange={setActiveTab} ariaLabel="Campaign details" />}
    >
      {isDisplayLoading ? (
        <>
          <ContextualLoader isLoading={loading} failed={Boolean(error)} onComplete={handleComplete} label="Loading campaign" minHeight="auto" />
          <Skeleton height="100px" />
          <Skeleton height="180px" />
        </>
      ) : error ? (
        <ErrorState message="Couldn't load this campaign." onRetry={fetchDetails} />
      ) : (
        <>
          {activeTab === "adsets" && <AdSetAccordionList adSets={adSets} currency={currency} dateParams={dateParams} />}

          {activeTab === "creatives" && (
            <section className="vi-group">
              <div className="vi-row vi-row--between">
                <h3 className="vi-group__title">
                  Creatives <span className="vi-group__title-note">{filteredCreatives.length} shown</span>
                </h3>
                <Tabs
                  size="sm"
                  tabs={[
                    { id: "all", label: "All" },
                    { id: "active", label: "Active" },
                    { id: "inactive", label: "Inactive" },
                  ]}
                  value={creativeStatusFilter}
                  onChange={setCreativeStatusFilter}
                  ariaLabel="Creative status"
                />
              </div>
              {filteredCreatives.length === 0 ? (
                <div className="vi-card vi-empty-inline">No creatives match this status.</div>
              ) : (
                <div className="vi-grid vi-grid--creatives">
                  {filteredCreatives.map((cr, idx) => {
                    const creativeId = cr.ad_id || cr.id || `cr-${idx}`;
                    return (
                      <CreativeCard
                        key={`${cr.ad_id || cr.id || "cr"}-${cr.date || ""}-${idx}`}
                        creative={cr}
                        preferences={{ primaryMetrics: ["spend", "cost_per_result", "purchase_roas"] }}
                        onClick={() => {
                          handleCreativeToggle(creativeId);
                          if (onSelectCreative) onSelectCreative(cr);
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === "performance" && (
            <>
              <StatGroup
                title="Results"
                note={`${adSets.length} ad sets · ${creatives.length} creatives`}
                cols={3}
                items={[
                  { label: "Total spend", value: formatMetric(performance.spend, "currency", currency) },
                  { label: "Purchases", value: formatMetric(performance.purchases, "number") },
                  { label: "Purchase value", value: formatMetric(performance.purchase_conversion_value, "currency", currency) },
                  { label: "Purchase ROAS", value: formatMetric(performance.purchase_roas, "roas"), tone: "accent" },
                  { label: "Add to cart", value: formatMetric(performance.actions_add_to_cart, "number") },
                  { label: "Checkout initiated", value: formatMetric(performance.actions_initiate_checkout, "number") },
                ]}
              />
              <StatGroup
                title="Delivery and efficiency"
                cols={3}
                items={[
                  { label: "Impressions", value: formatMetric(performance.impressions, "number") },
                  { label: "Reach", value: formatMetric(performance.reach, "number") },
                  { label: "Frequency", value: formatMetric(performance.frequency, "decimal") },
                  { label: "Clicks", value: formatMetric(performance.clicks, "number") },
                  { label: "CTR", value: formatMetric(performance.ctr, "percentage") },
                  { label: "Unique outbound CTR", value: formatMetric(performance.unique_outbound_clicks_ctr_outbound_click, "percentage") },
                  { label: "CPC", value: formatMetric(performance.cpc, "currency", currency) },
                  { label: "CPM", value: formatMetric(performance.cpm, "currency", currency) },
                ]}
              />
            </>
          )}

          {activeTab === "breakdowns" && (
            <>
              {adSets.length > 0 && (
                <div className="vi-banner vi-banner--select">
                  <span className="vi-banner__icon" style={{ width: 34, height: 34, borderRadius: 10 }}>
                    <Layers size={16} />
                  </span>
                  <div className="vi-banner__text">
                    <div className="vi-banner__title">Ad set</div>
                    <div className="vi-banner__desc">Breakdowns are shown for one ad set at a time.</div>
                  </div>
                  <ViSelect
                    value={selectedAdSetId || ""}
                    onChange={(v) => setSelectedAdSetId(v)}
                    options={adSets.map((adset) => {
                      const id = adset.id || adset.adset_id;
                      return { value: id, label: adset.name || adset.adset_name || "Unnamed ad set" };
                    })}
                    ariaLabel="Ad set"
                    align="end"
                    menuMinWidth={280}
                    className="vi-banner__select"
                  />
                </div>
              )}
              <AdSetBreakdowns adSetId={selectedAdSetId} dateParams={dateParams} currency={currency} />
            </>
          )}
        </>
      )}
    </Drawer>
  );
};

const formatObjective = (o) =>
  String(o)
    .replace(/^OUTCOME_/, "")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());

export default CampaignDetailsDrawer;
