import React, { useState, useEffect, useCallback } from "react";
import BreakdownView from "../../../components/ui/breakdown-view.jsx";
import { getCampaignBreakdowns } from "../services/meta.api.js";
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
 * CampaignBreakdownsTab Component.
 * Campaign-scoped breakdown viewer supporting Age, Gender, and Placement.
 */
export const CampaignBreakdownsTab = ({ campaignId, dateParams = {}, currency = "INR" }) => {
  const [activeCategory, setActiveCategory] = useState("age"); // "age" | "gender" | "placement"
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const startBreakdownDataRequest = useLatestRequest(["meta"]);

  const fetchBreakdownData = useCallback(async () => {
    if (!campaignId) return;
    const request = startBreakdownDataRequest();
    try {
      setLoading(true);
      setError(null);
      const res = await getCampaignBreakdowns(campaignId, {
        ...dateParams,
        breakdown: activeCategory,
      }, { signal: request.signal });
      if (!request.isCurrent()) return;

      if (res && res.data && Array.isArray(res.data.rows)) {
        setRows(res.data.rows);
      } else {
        setRows([]);
      }
      request.markLoaded();
    } catch (err) {
      if (!request.isCurrent() || isAbortError(err)) return;
      setError(getErrorMessage(err));
      setRows([]);
    } finally {
      if (request.isCurrent()) {
        setLoading(false);
      }
    }
  }, [campaignId, activeCategory, dateParams, startBreakdownDataRequest]);

  useEffect(() => {
    fetchBreakdownData();
  }, [fetchBreakdownData]);

  // Sort breakdown data by Spend HIGH -> LOW by default
  const sortedRows = React.useMemo(() => {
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
      entityLabel="campaign"
      renderMetricValue={renderMetricValue}
      currency={currency}
    />
  );
};



export default CampaignBreakdownsTab;
