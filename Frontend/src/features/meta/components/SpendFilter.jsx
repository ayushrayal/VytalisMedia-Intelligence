import React from "react";
import { Wallet } from "lucide-react";
import ViSelect from "../../../components/ui/vi-select.jsx";

const SPEND_OPTIONS = [
  { value: "all", label: "Any spend" },
  { value: "1000", label: "Spend ₹1,000+" },
  { value: "5000", label: "Spend ₹5,000+" },
  { value: "10000", label: "Spend ₹10,000+" },
  { value: "20000", label: "Spend ₹20,000+" },
];

/** Minimum-spend filter for Meta tables (values unchanged: "all" or a numeric threshold). */
export const SpendFilter = ({ value, onChange }) => (
  <ViSelect
    value={String(value)}
    onChange={(v) => onChange(v)}
    options={SPEND_OPTIONS}
    lead={<Wallet size={15} />}
    active={value !== "all"}
    ariaLabel="Minimum spend"
    title="Minimum spend"
    menuMinWidth={180}
  />
);

export default SpendFilter;
