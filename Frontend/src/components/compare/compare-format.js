import { formatCurrency } from "../../utils/formatCurrency.js";
import { formatNumber } from "../../utils/formatNumber.js";

const CURRENCY_KEYS = ["spend", "purchase_conversion_value", "cost_per_result", "cpc", "cpm", "gross_sales", "net_sales", "discounts", "prepaid_orders", "cod_orders", "cancelled_orders", "aov"];
const PERCENT_KEYS = ["ctr", "unique_outbound_ctr", "cancellation_rate", "cod_share", "prepaid_share"];

/** Formats a compare metric value (rules unchanged from the previous card / table helpers). */
export const formatCompareValue = (val, metricKey, formatType, currency = null) => {
  if (val === null || val === undefined) return "—";
  const num = Number(val);
  if (isNaN(num)) return "—";
  if (formatType === "currency" || CURRENCY_KEYS.includes(metricKey)) return formatCurrency(num, currency || "INR");
  if (formatType === "roas" || metricKey === "purchase_roas") return `${num.toFixed(2)}x`;
  if (formatType === "percentage" || PERCENT_KEYS.includes(metricKey)) return `${num.toFixed(1)}%`;
  if (metricKey === "frequency") return `${num.toFixed(2)}`;
  return formatNumber(num);
};

/**
 * Presentation status of one compared metric.
 *
 * - direction: where the number moved ("up" | "down" | "flat" | "new" | "none"), from Period A vs Period B.
 * - tone: whether that movement is good, taken from the backend's metric definitions (compare-calculator
 *   METRIC_DIRECTIONS via `performance`): "Improved" -> positive, "Declined" -> negative. Contextual metrics such as
 *   spend, discounts or AOV ("Increased" / "Decreased") stay neutral: a higher spend is not good or bad by itself.
 *   So a higher CPA or CPC shows as negative and a higher ROAS as positive. No calculation is changed here.
 */
export const getCompareStatus = (metric) => {
  const { valueA, valueB, percentageChange, performance } = metric || {};
  const hasA = valueA !== null && valueA !== undefined;
  const hasB = valueB !== null && valueB !== undefined;

  if (performance === "New") return { direction: "new", tone: "neutral", label: "New", change: "New" };
  if (!hasB || performance === "No Previous Data") return { direction: "none", tone: "muted", label: "No previous data", change: "—" };
  if (!hasA || performance === "No Current Data") return { direction: "none", tone: "muted", label: "No current data", change: "—" };

  const numA = Number(valueA) || 0;
  const numB = Number(valueB) || 0;
  const direction = numA > numB ? "up" : numA < numB ? "down" : "flat";
  if (direction === "flat" || performance === "No Change") return { direction: "flat", tone: "muted", label: "No change", change: "0%" };

  let tone = "neutral";
  let label = direction === "up" ? "Increased" : "Decreased";
  if (performance === "Improved") {
    tone = "positive";
    label = "Improved";
  } else if (performance === "Declined") {
    tone = "negative";
    label = "Declined";
  }

  const change =
    percentageChange !== null && percentageChange !== undefined ? `${percentageChange > 0 ? "+" : ""}${percentageChange}%` : "—";
  return { direction, tone, label, change };
};
