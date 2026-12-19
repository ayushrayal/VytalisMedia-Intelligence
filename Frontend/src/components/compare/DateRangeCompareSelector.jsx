import React, { useState, useEffect } from "react";
import Button from "../ui/Button.jsx";
import Tabs from "../ui/tabs.jsx";
import DateRangePicker from "../ui/date-range-picker.jsx";
import { ArrowRight, AlertCircle } from "lucide-react";
import { getReportingDateISO, shiftDateISO } from "../../utils/date.js";

/**
 * Calculates calendar days between two ISO date strings (inclusive).
 */
const calculateDays = (fromStr, toStr) => {
  if (!fromStr || !toStr) return 0;
  let d1 = new Date(`${fromStr}T00:00:00Z`);
  let d2 = new Date(`${toStr}T00:00:00Z`);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 0;
  if (d1 > d2) {
    const temp = d1;
    d1 = d2;
    d2 = temp;
  }
  const diffTime = Math.abs(d2 - d1);
  return Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
};

/**
 * Generates equal-length preset ranges (Phase 3 - P3.4): calendar dates in the reporting timezone, the same rule the
 * backend comparison uses (Period A = N complete days ending yesterday, Period B = the N days before it).
 */
const getPresetRanges = (presetKey) => {
  const match = /^last_(\d+)d$/.exec(String(presetKey || ""));
  const days = match ? Number(match[1]) : 7;
  const pATo = shiftDateISO(getReportingDateISO(), -1);
  const pAFrom = shiftDateISO(pATo, -(days - 1));
  const pBTo = shiftDateISO(pAFrom, -1);
  const pBFrom = shiftDateISO(pBTo, -(days - 1));
  return { pAFrom, pATo, pBFrom, pBTo };
};

export const DateRangeCompareSelector = ({ onCompare, loading = false, initialPreset = "last_7d" }) => {
  const [activePreset, setActivePreset] = useState(initialPreset);
  const [dateFromA, setDateFromA] = useState("");
  const [dateToA, setDateToA] = useState("");
  const [dateFromB, setDateFromB] = useState("");
  const [dateToB, setDateToB] = useState("");

  const [validationError, setValidationError] = useState(null);

  // Apply default preset on mount
  useEffect(() => {
    const ranges = getPresetRanges(initialPreset);
    setDateFromA(ranges.pAFrom);
    setDateToA(ranges.pATo);
    setDateFromB(ranges.pBFrom);
    setDateToB(ranges.pBTo);
  }, [initialPreset]);

  // Handle Preset Button Click
  const handleSelectPreset = (presetKey) => {
    setActivePreset(presetKey);
    setValidationError(null);
    const ranges = getPresetRanges(presetKey);
    setDateFromA(ranges.pAFrom);
    setDateToA(ranges.pATo);
    setDateFromB(ranges.pBFrom);
    setDateToB(ranges.pBTo);
  };

  // Perform client validation & submission
  const handleCompareClick = () => {
    setValidationError(null);

    if (!dateFromA || !dateToA || !dateFromB || !dateToB) {
      setValidationError("Please select start and end dates for both Period A and Period B.");
      return;
    }

    // Reversible date order normalization
    let normAFrom = dateFromA;
    let normATo = dateToA;
    if (new Date(normAFrom) > new Date(normATo)) {
      normAFrom = dateToA;
      normATo = dateFromA;
      setDateFromA(normAFrom);
      setDateToA(normATo);
    }

    let normBFrom = dateFromB;
    let normBTo = dateToB;
    if (new Date(normBFrom) > new Date(normBTo)) {
      normBFrom = dateToB;
      normBTo = dateFromB;
      setDateFromB(normBFrom);
      setDateToB(normBTo);
    }

    const daysA = calculateDays(normAFrom, normATo);
    const daysB = calculateDays(normBFrom, normBTo);

    if (daysA === 0 || daysB === 0) {
      setValidationError("Please enter valid calendar dates.");
      return;
    }

    if (daysA !== daysB) {
      setValidationError("Comparison periods must contain the same number of days.");
      return;
    }

    onCompare({
      dateFrom1: normAFrom,
      dateTo1: normATo,
      dateFrom2: normBFrom,
      dateTo2: normBTo,
      preset: activePreset,
    });
  };

  const daysA = calculateDays(dateFromA, dateToA);
  const daysB = calculateDays(dateFromB, dateToB);

  return (
    <div className="vi-card" style={{ marginBottom: 24 }}>
      <div className="vi-compare-bar">
        <Tabs
          size="sm"
          tabs={[
            { id: "last_7d", label: "7 days" },
            { id: "last_14d", label: "14 days" },
            { id: "last_30d", label: "30 days" },
            ...(activePreset === "custom" ? [{ id: "custom", label: "Custom" }] : []),
          ]}
          value={activePreset}
          onChange={(k) => k !== "custom" && handleSelectPreset(k)}
          ariaLabel="Comparison preset"
        />
        <span className="vi-caption">Each preset compares the latest complete days with the same number of days before them.</span>
      </div>

      <div className="vi-compare-grid">
        <div className="vi-compare-period">
          <div className="vi-compare-period__head">
            <span className="vi-compare-dot" style={{ background: "var(--vi-blue)" }} />
            Period A
            {daysA > 0 && <span className="vi-badge vi-badge--info">{daysA} {daysA === 1 ? "day" : "days"}</span>}
          </div>
          <DateRangePicker
            variant="field"
            from={dateFromA}
            to={dateToA}
            ariaLabel="Period A"
            onApply={({ from, to }) => {
              setDateFromA(from);
              setDateToA(to);
              setActivePreset("custom");
              setValidationError(null);
            }}
          />
        </div>
        <ArrowRight size={16} className="vi-compare-arrow" aria-hidden="true" />
        <div className="vi-compare-period">
          <div className="vi-compare-period__head">
            <span className="vi-compare-dot" style={{ background: "var(--vi-text-3)" }} />
            Period B
            {daysB > 0 && <span className="vi-badge">{daysB} {daysB === 1 ? "day" : "days"}</span>}
          </div>
          <DateRangePicker
            variant="field"
            from={dateFromB}
            to={dateToB}
            ariaLabel="Period B"
            onApply={({ from, to }) => {
              setDateFromB(from);
              setDateToB(to);
              setActivePreset("custom");
              setValidationError(null);
            }}
          />
        </div>
        <Button type="button" onClick={handleCompareClick} isLoading={loading} disabled={loading} size="lg" className="vi-compare-go">
          {loading ? "Comparing…" : "Compare"}
        </Button>
      </div>

      {validationError && (
        <div className="vi-alert vi-alert--error" role="alert" style={{ marginTop: 16 }}>
          <AlertCircle size={16} style={{ flexShrink: 0 }} />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  );
};

export default DateRangeCompareSelector;
