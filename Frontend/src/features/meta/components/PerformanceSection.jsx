import React from "react";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";
import { getActionValue, calculateCpm } from "../utils/actionParser.js";
import StatGroup from "../../../components/ui/stat-group.jsx";

export const PerformanceSection = ({ creative }) => {
  const currency = creative.currency || "INR";
  const spend = creative.spend;
  const impressions = creative.impressions;
  const reach = creative.reach;
  const clicks = creative.clicks;
  const linkClicks = getActionValue(creative.link_clicks || creative.link_click_actions || creative.inline_link_clicks);
  const ctr = creative.ctr;
  const cpc = creative.cpc;
  const cpm = creative.cpm || calculateCpm(spend || 0, impressions || 0);
  const frequency = creative.frequency;

  const costPerResult = creative.cost_per_result;
  const purchases = creative.purchases;
  const purchaseValue = creative.purchase_conversion_value;
  const purchaseRoas = creative.purchase_roas;

  const avgPurchaseValue =
    purchases > 0 && purchaseValue !== null && purchaseValue !== undefined
      ? purchaseValue / purchases
      : null;

  const addToCart = creative.actions_add_to_cart ?? creative.add_to_cart;
  const checkoutInitiated = creative.actions_initiate_checkout ?? creative.initiate_checkout;
  const uniqueOutboundCtr = creative.unique_outbound_clicks_ctr_outbound_click ?? creative.unique_outbound_clicks_ctr;

  const formatVal = (val, type) => {
    if (val === null || val === undefined || val === "" || (typeof val === "number" && isNaN(val))) {
      return "—";
    }
    const num = Number(val);
    if (type === "currency") return formatCurrency(num, currency);
    if (type === "percentage") return formatPercentage(num);
    if (type === "number") return formatNumber(num);
    if (type === "roas") return `${num.toFixed(2)}x`;
    if (type === "decimal") return num.toFixed(2);
    return num.toLocaleString();
  };

  return (
    <>
      <StatGroup
        title="Results"
        cols={3}
        items={[
          { label: "Spend", value: formatVal(spend, "currency") },
          { label: "Purchases", value: formatVal(purchases, "number") },
          { label: "Purchase value", value: formatVal(purchaseValue, "currency") },
          { label: "Purchase ROAS", value: formatVal(purchaseRoas, "roas"), tone: "accent" },
          { label: "Cost per result", value: formatVal(costPerResult, "currency") },
          { label: "Avg. order value", value: formatVal(avgPurchaseValue, "currency") },
        ]}
      />
      <StatGroup
        title="Conversion funnel"
        cols={3}
        items={[
          { label: "Add to cart", value: formatVal(addToCart, "number") },
          { label: "Checkout initiated", value: formatVal(checkoutInitiated, "number") },
          { label: "Purchases", value: formatVal(purchases, "number") },
        ]}
      />
      <StatGroup
        title="Delivery and efficiency"
        cols={3}
        items={[
          { label: "Reach", value: formatVal(reach, "number") },
          { label: "Impressions", value: formatVal(impressions, "number") },
          { label: "Frequency", value: formatVal(frequency, "decimal") },
          { label: "Clicks", value: formatVal(clicks, "number") },
          { label: "Link clicks", value: formatVal(linkClicks, "number"), hidden: !(linkClicks > 0) },
          { label: "CTR", value: formatVal(ctr, "percentage") },
          { label: "Unique outbound CTR", value: formatVal(uniqueOutboundCtr, "percentage") },
          { label: "CPC", value: formatVal(cpc, "currency") },
          { label: "CPM", value: formatVal(cpm, "currency") },
        ]}
      />
    </>
  );
};

export default PerformanceSection;
