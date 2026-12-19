import React, { useState, useEffect, useMemo } from "react";
import ViSelect from "../../../components/ui/vi-select.jsx";
import CreativeCard from "./CreativeCard.jsx";
import Pagination from "../../../components/ui/Pagination.jsx";
import { Trophy, Filter, Check } from "lucide-react";

import { extractNumericValue } from "../utils/creativeAggregator.js";

export const extractCreativeRoas = (creative) => {
  if (!creative) return null;

  // 1. Explicit purchase_roas / roas metric (nullish coalescing preserves 0)
  const raw = creative.purchase_roas ?? creative.purchase_roas_omni_purchase ?? creative.roas;
  const numericRoas = extractNumericValue(raw);
  if (numericRoas !== null && !isNaN(numericRoas) && isFinite(numericRoas)) {
    return numericRoas;
  }

  // 2. Evidence-based calculation using nullish coalescing for metric fallback
  const spend = extractNumericValue(creative.spend ?? creative.amount_spent);
  if (spend === null || spend <= 0) return null;

  const purchases = extractNumericValue(creative.purchases ?? creative.actions_omni_purchase);
  const purchaseValue = extractNumericValue(
    creative.purchase_conversion_value ??
    creative.action_values_omni_purchase ??
    creative.purchaseValue ??
    creative.purchase_value
  );

  if (purchaseValue !== null && purchaseValue > 0) {
    return purchaseValue / spend;
  }

  if (purchaseValue === 0 || purchases === 0) {
    return 0;
  }

  return null;
};

const PREDEFINED_WINNING_OPTIONS = [
  { label: "Above 1x", value: 1.0 },
  { label: "Above 1.5x", value: 1.5 },
  { label: "Above 2x", value: 2.0 },
  { label: "Above 2.5x", value: 2.5 },
  { label: "Above 3x", value: 3.0 },
  { label: "Above 3.5x", value: 3.5 },
  { label: "Above 4x", value: 4.0 },
  { label: "Above 4.5x", value: 4.5 },
  { label: "Above 5x", value: 5.0 },
  { label: "Custom", value: "custom" },
];

export const WinningCreativesSection = ({ creatives, preferences, onCardClick, onThresholdChange }) => {
  const thresholdVal = Number(preferences?.winningRoasThreshold ?? 1.0);
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [customInputValue, setCustomInputValue] = useState(String(thresholdVal));

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  // Determine current dropdown select value
  const matchedOption = PREDEFINED_WINNING_OPTIONS.find(
    (opt) => opt.value !== "custom" && Number(opt.value) === thresholdVal
  );

  const selectedSelectVal = isCustomMode ? "custom" : matchedOption ? String(matchedOption.value) : "custom";

  // Filter dataset by ROAS > thresholdVal (Strictly greater than) and sort Descending (highest first)
  const winningCreatives = useMemo(() => {
    if (!Array.isArray(creatives)) return [];
    return [...creatives]
      .filter((item) => {
        const roas = extractCreativeRoas(item);
        return roas !== null && roas > thresholdVal;
      })
      .sort((a, b) => (extractCreativeRoas(b) ?? 0) - (extractCreativeRoas(a) ?? 0));
  }, [creatives, thresholdVal]);

  // Reset pagination to page 1 whenever filter, threshold, or underlying dataset changes
  useEffect(() => {
    setCurrentPage(1);
  }, [creatives, thresholdVal]);

  const totalPages = Math.ceil(winningCreatives.length / pageSize) || 1;
  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  // Slice paginated subset ONLY AFTER filtering and sorting
  const paginatedWinningCreatives = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return winningCreatives.slice(start, start + pageSize);
  }, [winningCreatives, currentPage, pageSize]);

  const handleDropdownChange = (e) => {
    const val = e.target.value;
    if (val === "custom") {
      setIsCustomMode(true);
    } else {
      setIsCustomMode(false);
      const num = Number(val);
      if (!isNaN(num)) {
        onThresholdChange(num);
      }
    }
  };

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    const num = Number(customInputValue);
    if (!isNaN(num) && num >= 0) {
      onThresholdChange(num);
    }
  };

  return (
    <section className="vi-section">
      <div className="vi-banner">
        <span className="vi-icon-tile vi-icon-tile--green" style={{ width: 40, height: 40, borderRadius: 12 }}>
          <Trophy size={20} />
        </span>
        <div className="vi-banner__text">
          <div className="vi-banner__title">
            {winningCreatives.length} {winningCreatives.length === 1 ? "creative" : "creatives"}
          </div>
          <div className="vi-banner__desc">
            ROAS above <b>{thresholdVal.toFixed(2)}x</b>, sorted highest first
          </div>
        </div>
        <div className="vi-row" style={{ gap: 8 }}>
          <ViSelect
            value={selectedSelectVal}
            onChange={(v) => handleDropdownChange({ target: { value: v } })}
            options={PREDEFINED_WINNING_OPTIONS.map((opt) => ({ value: String(opt.value), label: opt.label }))}
            lead={<Filter size={14} />}
            ariaLabel="ROAS threshold"
            align="end"
            menuMinWidth={200}
          />
          {isCustomMode && (
            <form onSubmit={handleCustomSubmit} className="vi-row" style={{ gap: 6 }}>
              <input
                type="number"
                step="0.05"
                min="0"
                value={customInputValue}
                onChange={(e) => setCustomInputValue(e.target.value)}
                placeholder="e.g. 4.25"
                aria-label="Custom ROAS threshold"
                className="vi-input"
                style={{ width: 96, height: 36 }}
              />
              <button type="submit" className="vi-btn vi-btn--primary vi-btn--sm" style={{ height: 36 }}>
                <Check size={14} /> Apply
              </button>
            </form>
          )}
        </div>
      </div>

      {winningCreatives.length === 0 ? (
        <div className="vi-state">
          <span className="vi-state__icon">
            <Trophy size={20} />
          </span>
          <p className="vi-state__title">No winning creatives</p>
          <p className="vi-state__text">
            No creative has a ROAS above {thresholdVal.toFixed(2)}x in this period.
          </p>
        </div>
      ) : (
        <>
          <div className="vi-grid vi-grid--creatives">
            {paginatedWinningCreatives.map((row, idx) => (
              <CreativeCard
                key={`winning-${row.ad_id || row.id || "creative"}-${row.date || ""}-${idx}`}
                creative={row}
                preferences={preferences}
                variant="winning"
                onClick={() => onCardClick(row)}
              />
            ))}
          </div>
          <div className="vi-card vi-card--flush">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              pageSize={pageSize}
              totalItems={winningCreatives.length}
              onPageChange={setCurrentPage}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setCurrentPage(1);
              }}
              pageSizeOptions={[12, 24, 36, 48]}
            />
          </div>
        </>
      )}
    </section>
  );
};

export default WinningCreativesSection;
