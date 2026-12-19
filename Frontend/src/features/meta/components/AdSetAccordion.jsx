import React from "react";
import { ChevronDown } from "lucide-react";
import StatusBadge from "./StatusBadge.jsx";
import StatGroup from "../../../components/ui/stat-group.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";

/**
 * Metric Formatter displaying '—' for unavailable (null/undefined) metrics.
 */
const formatMetric = (val, type, currency = "INR") => {
  if (val === null || val === undefined || val === "" || isNaN(Number(val))) {
    return "—";
  }
  const num = Number(val);
  switch (type) {
    case "currency":
      return formatCurrency(num, currency);
    case "percentage":
      return formatPercentage(num);
    case "roas":
      return `${num.toFixed(2)}x`;
    case "number":
      return formatNumber(num);
    case "decimal":
      return num.toFixed(2);
    default:
      return num.toLocaleString();
  }
};

/**
 * AdSetAccordion Component.
 * Vytalis Light Theme Expandable Row for Meta Ad Set details.
 * Controlled externally by parent AdSetAccordionList component.
 */
export const AdSetAccordion = ({
  adset = {},
  isExpanded = false,
  onToggle,
  currency = "INR",
  dateParams: _dateParams = {},
}) => {
  const rawAddToCart = adset.actions_add_to_cart ?? adset.add_to_cart;
  const rawCheckout = adset.actions_initiate_checkout ?? adset.initiate_checkout;
  const rawUniqueCtr = adset.unique_outbound_clicks_ctr_outbound_click ?? adset.unique_outbound_clicks_ctr;

  const spendVal = adset.spend;
  const roasVal = adset.purchase_roas;

  // Calculate Average Purchase Value if purchases & purchase_conversion_value exist
  const purchasesVal = adset.purchases;
  const purchaseValueVal = adset.purchase_conversion_value;
  let avgPurchaseValue = null;
  if (
    purchasesVal &&
    Number(purchasesVal) > 0 &&
    purchaseValueVal &&
    Number(purchaseValueVal) > 0
  ) {
    avgPurchaseValue = Number(purchaseValueVal) / Number(purchasesVal);
  }

  const name = adset.name || adset.adset_name || "Unnamed ad set";
  return (
    <div className={`vi-acc${isExpanded ? " is-open" : ""}`}>
      <button type="button" className="vi-acc__head" onClick={onToggle} aria-expanded={isExpanded}>
        <span className="vi-acc__main">
          <span className="vi-acc__title vi-truncate" title={name}>
            {name}
          </span>
          <span className="vi-acc__sub">
            <StatusBadge status={adset.status || adset.effective_status || "ACTIVE"} />
            {adset.id && <span className="vi-mono vi-truncate">ID {adset.id}</span>}
          </span>
        </span>
        <span className="vi-acc__metric">
          <span>Spend</span>
          <b>{formatMetric(spendVal, "currency", currency)}</b>
        </span>
        <span className="vi-acc__metric">
          <span>ROAS</span>
          <b style={{ color: roasVal ? "var(--vi-positive)" : undefined }}>{formatMetric(roasVal, "roas")}</b>
        </span>
        <ChevronDown size={16} className="vi-acc__chev" aria-hidden="true" />
      </button>

      {isExpanded && (
        <div className="vi-acc__body" onClick={(e) => e.stopPropagation()}>
          <StatGroup
            title="Results"
            cols={3}
            items={[
              { label: "Amount spent", value: formatMetric(adset.spend, "currency", currency) },
              { label: "Purchases", value: formatMetric(adset.purchases, "number") },
              { label: "Purchase value", value: formatMetric(adset.purchase_conversion_value, "currency", currency) },
              { label: "Purchase ROAS", value: formatMetric(adset.purchase_roas, "roas"), tone: "accent" },
              { label: "Cost per result", value: formatMetric(adset.cost_per_result, "currency", currency) },
              { label: "Avg. order value", value: avgPurchaseValue !== null ? formatCurrency(avgPurchaseValue, currency) : "—" },
            ]}
          />
          <StatGroup
            title="Funnel"
            cols={3}
            items={[
              { label: "Add to cart", value: formatMetric(rawAddToCart, "number") },
              { label: "Checkout initiated", value: formatMetric(rawCheckout, "number") },
              { label: "Purchases", value: formatMetric(adset.purchases, "number") },
            ]}
          />
          <StatGroup
            title="Delivery and efficiency"
            cols={3}
            items={[
              { label: "Reach", value: formatMetric(adset.reach, "number") },
              { label: "Impressions", value: formatMetric(adset.impressions, "number") },
              { label: "Frequency", value: formatMetric(adset.frequency, "decimal") },
              { label: "CTR", value: formatMetric(adset.ctr, "percentage") },
              { label: "Unique outbound CTR", value: formatMetric(rawUniqueCtr, "percentage") },
              { label: "CPC", value: formatMetric(adset.cpc, "currency", currency) },
              { label: "CPM", value: formatMetric(adset.cpm, "currency", currency) },
            ]}
          />
        </div>
      )}
    </div>
  );
};

export default AdSetAccordion;
