import React from "react";
import ViSelect from "../../../components/ui/vi-select.jsx";
import { Search, ChevronDown } from "lucide-react";

/**
 * AttributionFilters Component.
 * Search and Filter bar for the Attributed Orders table.
 */
export const AttributionFilters = ({
  searchTerm = "",
  onSearchChange,
  groupFilter = "",
  onGroupFilterChange,
  channelFilter = "",
  onChannelFilterChange,
  financialStatusFilter = "",
  onFinancialStatusFilterChange,
}) => {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        flexWrap: "wrap",
        marginBottom: "16px",
      }}
    >
      {/* Search Input Box */}
      <div style={{ position: "relative", minWidth: "240px", flex: 1 }}>
        <Search
          size={16}
          style={{
            position: "absolute",
            left: "12px",
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--vi-text-3)",
            pointerEvents: "none",
          }}
        />
        <input className="vi-input vi-input--search"
          type="text"
          placeholder="Search Order ID or UTM Source..."
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      {/* Filter Dropdowns Container */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        {/* Top-Level Group Filter */}
        <ViSelect
          value={groupFilter}
          onChange={(v) => onGroupFilterChange(v)}
          options={[{ value: "", label: "All Groups" }, { value: "meta", label: "Meta" }, { value: "google", label: "Google" }, { value: "not_attribution", label: "Not Attribution" }]}
          active={Boolean(groupFilter)}
          ariaLabel="All Groups"
        />

        {/* Channel Filter */}
        <ViSelect
          value={channelFilter}
          onChange={(v) => onChannelFilterChange(v)}
          options={[{ value: "", label: "All Channels" }, { value: "Meta Ads", label: "Meta Ads" }, { value: "Google Ads", label: "Google Ads" }, { value: "Google Organic", label: "Google Organic" }, { value: "CRM / WhatsApp / Email", label: "CRM / WhatsApp / Email" }, { value: "AI / LLM Referral", label: "AI / LLM Referral" }, { value: "Other (Tagged)", label: "Other (Tagged)" }, { value: "Not Attributed", label: "Not Attributed" }]}
          active={Boolean(channelFilter)}
          ariaLabel="All Channels"
        />

        {/* Financial Status Filter */}
        <ViSelect
          value={financialStatusFilter}
          onChange={(v) => onFinancialStatusFilterChange(v)}
          options={[{ value: "", label: "All Statuses" }, { value: "paid", label: "Paid" }, { value: "pending", label: "Pending" }, { value: "refunded", label: "Refunded" }, { value: "partially_paid", label: "Partially Paid" }]}
          active={Boolean(financialStatusFilter)}
          ariaLabel="All Statuses"
        />
      </div>
    </div>
  );
};

export default AttributionFilters;
