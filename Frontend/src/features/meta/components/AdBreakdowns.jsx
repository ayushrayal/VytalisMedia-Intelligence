import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import BreakdownView from "../../../components/ui/breakdown-view.jsx";
import { getAdBreakdowns } from "../services/meta.api.js";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { getErrorMessage } from "../../../utils/error.js";
import { useLatestRequest } from "../../../hooks/useLatestRequest.js";
import { isAbortError } from "../../../lib/query-client.js";

/**
 * Metric formatter displaying '—' for null or undefined values.
 */
const renderMetricValue = (val, type, currency = "INR") => {
  if (val === null || val === undefined || val === "" || isNaN(Number(val))) {
    return "—";
  }
  const num = Number(val);
  switch (type) {
    case "currency":
      return formatCurrency(num, currency);
    case "roas":
      return `${num.toFixed(2)}x`;
    case "number":
      return formatNumber(num);
    default:
      return num.toLocaleString();
  }
};

/**
 * AdBreakdowns Component.
 * Ad-scoped breakdown viewer supporting Age, Gender, and Placement.
 * Scoped directly by adId to guarantee exact Creative / Ad metrics.
 * Prevents stale data when switching creatives via request-isolation refs.
 */
export const AdBreakdowns = ({ adId, dateParams = {}, currency = "INR" }) => {
  const [activeCategory, setActiveCategory] = useState("age"); // "age" | "gender" | "placement"
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Active ad ID ref to prevent out-of-order race conditions when switching creatives
  const activeAdIdRef = useRef(adId);

  useEffect(() => {
    activeAdIdRef.current = adId;
  }, [adId]);

  const startBreakdownDataRequest = useLatestRequest(["meta"]);

  const fetchBreakdownData = useCallback(async () => {
    const currentAdId = adId ? String(adId).trim() : "";
    if (!currentAdId) {
      setRows([]);
      setLoading(false);
      return;
    }

    const request = startBreakdownDataRequest();

    try {
      setLoading(true);
      setError(null);

      const res = await getAdBreakdowns(currentAdId, {
        ...dateParams,
        breakdown: activeCategory,
      }, { signal: request.signal });
      if (!request.isCurrent()) return;

      // Ignore out-of-order response if adId changed mid-flight
      if (activeAdIdRef.current !== currentAdId) return;

      if (res && res.data && Array.isArray(res.data.rows)) {
        setRows(res.data.rows);
      } else {
        setRows([]);
      }
      request.markLoaded();
    } catch (err) {
      if (!request.isCurrent() || isAbortError(err)) return;
      if (activeAdIdRef.current !== currentAdId) return;
      setError(getErrorMessage(err));
      setRows([]);
    } finally {
      if (request.isCurrent()) {
        if (activeAdIdRef.current === currentAdId) {
          setLoading(false);
        }
      }
    }
  }, [adId, activeCategory, dateParams, startBreakdownDataRequest]);

  // Reset state immediately on adId change to prevent stale data display
  useEffect(() => {
    setRows([]);
    fetchBreakdownData();
  }, [fetchBreakdownData]);

  // Sort breakdown data by Spend HIGH -> LOW by default
  const sortedRows = useMemo(() => {
    if (!Array.isArray(rows)) return [];
    return [...rows].sort((a, b) => (Number(b.spend) || 0) - (Number(a.spend) || 0));
  }, [rows]);

  const categories = [
    { key: "age", label: "Age" },
    { key: "gender", label: "Gender" },
    { key: "placement", label: "Placement" },
  ];

  const categoryColumnHeader =
    activeCategory === "age" ? "Age Bucket" : activeCategory === "gender" ? "Gender" : "Placement";

  const cleanAdId = adId ? String(adId).trim() : "";
  if (!cleanAdId) {
    return (
      <div
        style={{
          padding: "40px 24px",
          textAlign: "center",
          backgroundColor: "var(--vi-surface)",
          borderRadius: "var(--vi-r-lg)",
          border: "1px dashed var(--vi-border)",
          color: "var(--vi-text-2)",
          fontSize: "13.5px",
        }}
      >
        No valid Meta Ad ID available for this creative.
      </div>
    );
  }

  return (
    <BreakdownView
      categories={categories}
      activeCategory={activeCategory}
      onCategoryChange={setActiveCategory}
      loading={loading}
      error={error}
      onRetry={fetchBreakdownData}
      rows={sortedRows}
      columnHeader={categoryColumnHeader}
      entityLabel="ad"
      renderMetricValue={renderMetricValue}
      currency={currency}
    />
  );
};



export default AdBreakdowns;
