/**
 * Canonical Meta account totals for a date range (Phase 3 - P3.1 / P3.6).
 * Used by Meta Overview and the Business dashboard so both show the same numbers for the same account and period.
 *
 * Rules:
 * - Additive metrics (spend, impressions, clicks, purchases, purchase value, add to cart, checkouts) are summed over
 *   the daily rows.
 * - Ratios are computed from those sums, never averaged or taken from one day:
 *   CPM = spend / impressions x 1000, CTR = clicks / impressions x 100, CPC = spend / clicks,
 *   cost per purchase = spend / purchases, purchase ROAS = purchase value / spend.
 * - Reach, frequency and unique outbound CTR count people, so they cannot be added up across days. They come from
 *   the backend's period-level totals (`meta.periodTotals`, requested without the date dimension). When those are
 *   unavailable the values are null ("—"), not estimated.
 * - Purchases = Meta omni purchases (actions_omni_purchase), the same definition on every Meta view.
 */

const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const computeMetaOverviewTotals = (rows = [], periodTotals = null) => {
  const list = Array.isArray(rows) ? rows : [];
  const acc = {
    spend: 0,
    impressions: 0,
    clicks: 0,
    purchases: 0,
    purchaseValue: 0,
    addToCart: 0,
    checkoutInitiated: 0,
  };
  let hasAddToCart = false;
  let hasCheckoutInit = false;
  let currency = null;

  for (const row of list) {
    if (!row) continue;
    acc.spend += num(row.spend) ?? 0;
    acc.impressions += num(row.impressions) ?? 0;
    acc.clicks += num(row.clicks) ?? 0;
    acc.purchases += num(row.purchases ?? row.actions_omni_purchase) ?? 0;
    acc.purchaseValue += num(row.purchase_conversion_value ?? row.action_values_omni_purchase) ?? 0;
    const cart = num(row.actions_add_to_cart ?? row.add_to_cart);
    if (cart !== null) {
      hasAddToCart = true;
      acc.addToCart += cart;
    }
    const checkout = num(row.actions_initiate_checkout ?? row.initiate_checkout);
    if (checkout !== null) {
      hasCheckoutInit = true;
      acc.checkoutInitiated += checkout;
    }
    if (!currency && row.currency) currency = row.currency;
  }

  const pt = periodTotals && typeof periodTotals === "object" ? periodTotals : null;
  const reach = pt ? num(pt.reach) : null;
  let frequency = pt ? num(pt.frequency) : null;
  if (frequency === null && reach !== null && reach > 0 && acc.impressions > 0) frequency = acc.impressions / reach;

  return {
    ...acc,
    addToCart: hasAddToCart ? acc.addToCart : null,
    checkoutInitiated: hasCheckoutInit ? acc.checkoutInitiated : null,
    reach,
    frequency,
    uniqueOutboundCtr: pt ? num(pt.unique_outbound_ctr) : null,
    cpm: acc.impressions > 0 ? (acc.spend / acc.impressions) * 1000 : null,
    ctr: acc.impressions > 0 ? (acc.clicks / acc.impressions) * 100 : null,
    cpc: acc.clicks > 0 ? acc.spend / acc.clicks : null,
    costPerPurchase: acc.purchases > 0 ? acc.spend / acc.purchases : null,
    purchaseRoas: acc.spend > 0 ? acc.purchaseValue / acc.spend : null,
    currency: currency || (pt && pt.currency) || null,
  };
};

/**
 * Period-over-period change (%) for the overview KPI cards, from the comparison endpoint's metricsMap
 * (current period vs the equal-length previous period). null when there is no comparable previous value.
 */
export const pickPercentageChange = (metricsMap, key) => {
  const m = metricsMap && metricsMap[key];
  if (!m || m.percentageChange === null || m.percentageChange === undefined) return null;
  const n = Number(m.percentageChange);
  return Number.isFinite(n) ? Number(n.toFixed(1)) : null;
};
