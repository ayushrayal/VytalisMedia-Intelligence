/**
 * Daily Meta series for trend charts and KPI sparklines, from the overview endpoint's daily rows.
 * Same fields the Meta Overview trend uses; rows sharing a date are summed. Only additive metrics are offered
 * (reach is not additive across days and is never charted from daily rows).
 */
const FIELDS = {
  spend: (r) => r.spend,
  impressions: (r) => r.impressions,
  clicks: (r) => r.clicks,
  purchases: (r) => r.purchases ?? r.actions_omni_purchase,
  purchaseValue: (r) => r.purchase_conversion_value ?? r.action_values_omni_purchase,
};

export const META_DAILY_METRICS = Object.keys(FIELDS);

/** @returns {Array<{ date: string, spend: number, impressions: number, clicks: number, purchases: number, purchaseValue: number }>} */
export const buildMetaDailySeries = (rows = []) => {
  const byDate = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || !row.date) continue;
    const key = String(row.date).slice(0, 10);
    const day = byDate.get(key) || { date: key, spend: 0, impressions: 0, clicks: 0, purchases: 0, purchaseValue: 0 };
    for (const [metric, read] of Object.entries(FIELDS)) {
      const n = Number(read(row));
      if (Number.isFinite(n)) day[metric] += n;
    }
    byDate.set(key, day);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
};
