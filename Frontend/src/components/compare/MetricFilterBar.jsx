import React from "react";
import { Search, X } from "lucide-react";

const STATUS_OPTIONS = [
  { key: "All", label: "All" },
  { key: "Increased", label: "Increased" },
  { key: "Decreased", label: "Decreased" },
  { key: "No Change", label: "No change" },
];

/**
 * MetricFilterBar Component: movement filter (by direction, so it is shown neutrally: an increase is not always good)
 * and metric search. Filter values are unchanged.
 */
export const MetricFilterBar = ({
  selectedStatus = "All",
  onSelectStatus,
  searchQuery = "",
  onSearchChange,
  totalMetricsCount = 0,
  filteredMetricsCount = 0,
  onClearFilters,
}) => {
  const hasActiveFilters = selectedStatus !== "All" || (searchQuery && searchQuery.trim() !== "");
  return (
    <div className="vi-cmp-filters">
      <div className="vi-segmented vi-cmp-filters__seg" role="tablist" aria-label="Filter by movement">
        {STATUS_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            role="tab"
            aria-selected={selectedStatus === opt.key}
            className="vi-segmented__item"
            onClick={() => onSelectStatus(opt.key)}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <div className="vi-search vi-cmp-filters__search">
        <Search size={15} aria-hidden="true" />
        <input type="text" placeholder="Search metrics" value={searchQuery} onChange={(e) => onSearchChange(e.target.value)} aria-label="Search metrics" />
        {searchQuery && (
          <button type="button" className="vi-cmp-filters__clear-input" onClick={() => onSearchChange("")} aria-label="Clear search">
            <X size={14} />
          </button>
        )}
      </div>
      <span className="vi-cmp-filters__count">
        {filteredMetricsCount} of {totalMetricsCount} metrics
      </span>
      {hasActiveFilters && (
        <button type="button" className="vi-btn vi-btn--ghost vi-btn--sm" onClick={onClearFilters}>
          Clear filters
        </button>
      )}
    </div>
  );
};

export default MetricFilterBar;
