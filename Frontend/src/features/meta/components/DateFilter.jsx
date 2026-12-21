import React, { useState } from "react";
import { buildDateParams, getTodayISO } from "../../../utils/date.js";
import { CalendarDays } from "lucide-react";
import ViSelect from "../../../components/ui/vi-select.jsx";
import DateRangePicker from "../../../components/ui/date-range-picker.jsx";

const PRESET_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last_7d", label: "Last 7 days" },
  { value: "last_30d", label: "Last 30 days" },
  { value: "this_month", label: "This month" },
  { value: "custom", label: "Custom range…" },
];

/**
 * Date range filter: preset list plus a themed calendar for custom ranges.
 *
 * STRICT CONTRACT: Never sends datePreset together with dateFrom/dateTo.
 */
export const DateFilter = ({ onChange, initialPreset = "last_7d" }) => {
  const [selectedPreset, setSelectedPreset] = useState(initialPreset);
  const [isCustom, setIsCustom] = useState(false);
  const [customFrom, setCustomFrom] = useState(getTodayISO());
  const [customTo, setCustomTo] = useState(getTodayISO());

  const handlePresetChange = (e) => {
    const val = e.target.value;
    setSelectedPreset(val);

    if (val === "custom") {
      setIsCustom(true);
      return;
    }

    setIsCustom(false);
    const params = buildDateParams({ type: "preset", value: val });
    if (onChange) {
      onChange(params);
    }
  };

  const handleApplyCustom = ({ from, to }) => {
    if (!from || !to) return;
    setCustomFrom(from);
    setCustomTo(to);
    const params = buildDateParams({
      type: "custom",
      dateFrom: from,
      dateTo: to,
    });

    if (onChange) {
      onChange(params);
    }
  };

  return (
    <span className={`vi-toolbar vi-filter-date${isCustom ? " is-expanded" : ""}`} style={{ gap: 6 }}>
      <ViSelect
        value={selectedPreset}
        onChange={(v) => handlePresetChange({ target: { value: v } })}
        options={PRESET_OPTIONS}
        lead={<CalendarDays size={15} />}
        active={isCustom}
        ariaLabel="Date range"
        title="Date range"
        menuMinWidth={180}
      />
      {isCustom && (
        <DateRangePicker from={customFrom} to={customTo} onApply={handleApplyCustom} defaultOpen ariaLabel="Custom date range" active />
      )}
    </span>
  );
};

export default DateFilter;
