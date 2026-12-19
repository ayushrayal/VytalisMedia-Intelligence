import React from "react";
import { CircleDot } from "lucide-react";
import ViSelect from "../../../components/ui/vi-select.jsx";

/** Delivery-status filter for Meta tables (values unchanged). */
export const StatusFilter = ({ value, onChange }) => {
  const isFiltered = value !== "all";
  const options = [
    { value: "all", label: "Any status" },
    { value: "ACTIVE", label: "Active" },
    { value: "PAUSED", label: "Paused" },
    { value: "ADSET_PAUSED", label: "Ad set paused" },
    { value: "CAMPAIGN_PAUSED", label: "Campaign paused" },
  ];
  return (
    <ViSelect
      value={value}
      onChange={(v) => onChange(v)}
      options={options}
      lead={<CircleDot size={15} />}
      active={isFiltered}
      ariaLabel="Delivery status"
      title="Delivery status"
    />
  );
};

export default StatusFilter;
