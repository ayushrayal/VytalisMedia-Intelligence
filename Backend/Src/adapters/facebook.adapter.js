/**
 * Facebook Adapter for Vytalis Intelligence.
 * Translates domain Meta analytics requests into Windsor Facebook connector queries.
 * 
 * SOLE OWNER of provider-specific Windsor field arrays and Facebook filter structures.
 */

const windsorProvider = require("../providers/windsor.provider");
const WINDSOR_CONSTANTS = require("../config/meta-constants.config");
const { calculateMetaFrequency, calculateMetaUniqueOutboundCtr } = require("../utils/formulas/meta-formulas.util");
const logger = require("../utils/logger.util");

/**
 * Builds standard equality filter array for activeMetaAccount.
 * Format: [["account_id", "eq", activeMetaAccount]]
 */
const buildAccountFilter = (activeMetaAccount) => {
  return [["account_id", "eq", activeMetaAccount]];
};

/**
 * Purchase fields for the demographic / placement queries (Audience page, campaign / ad set / ad breakdowns).
 *
 * Phase 3 (P3.2) made these queries request the omni AND the plain pixel purchase fields in the same Windsor request.
 * They were the only Meta queries combining both definitions, and all of them then failed in production with
 * "Windsor Provider API failed with status 400: BAD REQUEST", while every query requesting the omni fields alone
 * (Overview, Campaigns, Ad sets, Creatives) kept working, and the pre-Phase-3 plain-only version of these same
 * queries had worked.
 *
 * Fix: request the omni definition alone (the purchase definition used by every other Meta view). If Windsor still
 * refuses the query, retry ONCE with the plain pixel fields these queries used successfully before Phase 3.
 * Both field sets go through the same normalisers (omni ?? pixel), so the response shape is unchanged; the
 * definition actually used is reported as `purchase_definition` ("omni" | "pixel").
 * scripts/diagnose-windsor-breakdown-fields.js shows which combination Windsor rejects for a given account.
 */
const PURCHASE_FIELDS_OMNI = ["actions_omni_purchase", "action_values_omni_purchase"];
const PURCHASE_FIELDS_PIXEL = ["actions_purchase", "action_values_purchase"];

const isProviderRejection = (error) => Boolean(error) && error.code === "PROVIDER_REJECTED_QUERY";

/**
 * Runs a Windsor query with the omni purchase fields, falling back to the pixel purchase fields when Windsor rejects
 * the query. When both are rejected, throws a 422 with `unavailableMessage` (written for the user) instead of the
 * raw provider message. Network / 5xx errors are rethrown unchanged (they are not a field problem).
 *
 * @returns {Promise<{ rows: Array<Object>, purchaseDefinition: "omni"|"pixel" }>}
 */
const fetchWithPurchaseFieldFallback = async ({ baseFields, query, label, unavailableMessage }) => {
  try {
    const rows = await windsorProvider.fetchData({ ...query, fields: [...baseFields, ...PURCHASE_FIELDS_OMNI] });
    return { rows: rows || [], purchaseDefinition: "omni" };
  } catch (error) {
    if (!isProviderRejection(error)) throw error;
    logger.event("warn", "windsor rejected query with omni purchase fields; retrying with pixel purchase fields", {
      query: label,
      errorMessage: error.message,
    });
  }

  try {
    const rows = await windsorProvider.fetchData({ ...query, fields: [...baseFields, ...PURCHASE_FIELDS_PIXEL] });
    return { rows: rows || [], purchaseDefinition: "pixel" };
  } catch (error) {
    if (!isProviderRejection(error)) throw error;
    logger.event("warn", "windsor rejected query with pixel purchase fields too", { query: label, errorMessage: error.message });
    const unavailable = new Error(unavailableMessage);
    unavailable.statusCode = 422;
    unavailable.code = "PROVIDER_REJECTED_QUERY";
    unavailable.expose = true;
    throw unavailable;
  }
};

/**
 * Safely extracts a numeric value or returns null/fallback.
 */
const getNumericOrNull = (val) => {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") return isNaN(val) ? null : val;
  if (typeof val === "string") {
    const parsed = parseFloat(val);
    return isNaN(parsed) ? null : parsed;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return null;
    const first = val[0];
    if (first && first.value !== undefined) {
      const parsed = parseFloat(first.value);
      return isNaN(parsed) ? null : parsed;
    }
  }
  if (typeof val === "object" && val.value !== undefined) {
    const parsed = parseFloat(val.value);
    return isNaN(parsed) ? null : parsed;
  }
  return null;
};

/**
 * Normalizes provider metric fields for a single record.
 * Preserves all row properties while mapping raw provider fields to clean domain properties.
 */
const normalizeRowMetrics = (row) => {
  if (!row || typeof row !== "object") return row;
  const normalized = { ...row };

  const rawPurchases = row.actions_omni_purchase ?? row.actions_purchase ?? row.purchases;
  const rawValue = row.action_values_omni_purchase ?? row.action_values_purchase ?? row.purchase_conversion_value;
  const rawCost = row.cost_per_action_type_omni_purchase ?? row.cost_per_result;
  const rawRoas = row.purchase_roas_omni_purchase ?? row.purchase_roas;

  const rawAddToCart = row.actions_add_to_cart ?? row.add_to_cart;
  const rawInitiateCheckout = row.actions_initiate_checkout ?? row.initiate_checkout;
  const rawUniqueOutboundCtr = row.unique_outbound_clicks_ctr_outbound_click ?? row.unique_outbound_clicks_ctr;

  normalized.purchases = getNumericOrNull(rawPurchases);
  normalized.purchase_conversion_value = getNumericOrNull(rawValue);
  normalized.cost_per_result = getNumericOrNull(rawCost);
  normalized.purchase_roas = getNumericOrNull(rawRoas);

  normalized.actions_add_to_cart = getNumericOrNull(rawAddToCart);
  normalized.actions_initiate_checkout = getNumericOrNull(rawInitiateCheckout);
  normalized.unique_outbound_clicks_ctr_outbound_click = getNumericOrNull(rawUniqueOutboundCtr);
  normalized.cpm = getNumericOrNull(row.cpm);

  normalized.adset_id = row.adset_id ? String(row.adset_id) : row.adsetId ? String(row.adsetId) : null;
  normalized.adset_name = row.adset_name || row.adsetName || row.adset || null;
  normalized.campaign_id = row.campaign_id ? String(row.campaign_id) : row.campaignId ? String(row.campaignId) : null;
  normalized.campaign_name = row.campaign_name || row.campaign || null;
  normalized.creative_id = row.creative_id ? String(row.creative_id) : row.creativeId ? String(row.creativeId) : row.ad_id ? String(row.ad_id) : row.adId ? String(row.adId) : row.id ? String(row.id) : null;
  normalized.creative_name = row.creative_name || row.ad_name || row.name || null;

  return normalized;
};

/**
 * Normalizes raw Windsor overview response data array.
 */
const normalizeOverviewData = (rawData) => {
  if (!Array.isArray(rawData)) return [];
  return rawData.map(normalizeRowMetrics);
};

/**
 * Fetches Facebook Account Overview metrics from Windsor.
 */
const fetchOverview = async ({ activeMetaAccount, datePreset, dateFrom, dateTo }) => {
  const fields = [
    "date",
    "currency",
    "spend",
    "impressions",
    "reach",
    "clicks",
    "ctr",
    "cpc",
    "cpm",
    "frequency",
    "actions_omni_purchase",
    "action_values_omni_purchase",
    "cost_per_action_type_omni_purchase",
    "purchase_roas_omni_purchase",
    "actions_add_to_cart",
    "actions_initiate_checkout",
    "unique_outbound_clicks_ctr_outbound_click",
  ];

  const rawData = await windsorProvider.fetchData({
    connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
    fields,
    datePreset,
    dateFrom,
    dateTo,
    filters: buildAccountFilter(activeMetaAccount),
  });

  return normalizeOverviewData(rawData);
};

/**
 * Period-level (de-duplicated) delivery metrics for the whole date range (Phase 3 - P3.1).
 *
 * Reach, frequency and unique outbound clicks count PEOPLE, so they cannot be added up across days: a person reached
 * on 7 days is one person. They are therefore requested WITHOUT the `date` dimension, which returns one aggregated
 * row for the range (Windsor: non-additive fields must be read again without the breakdown to get their total).
 *
 * Returns null when Windsor returns no row. If Windsor unexpectedly returns several rows, additive fields are summed
 * and the non-additive ones are left null rather than estimated.
 *
 * @returns {Promise<Object|null>} { spend, impressions, clicks, reach, frequency, unique_outbound_clicks,
 *   unique_outbound_ctr, currency, rows }
 */
const summarizePeriodRows = (rows) => {
  const list = Array.isArray(rows) ? rows.filter((r) => r && typeof r === "object") : [];
  if (list.length === 0) return null;
  const sum = (field) => {
    const vals = list.map((r) => getNumericOrNull(r[field])).filter((v) => v !== null);
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const single = list.length === 1 ? list[0] : null;
  const reach = single ? getNumericOrNull(single.reach) : null;
  const impressions = sum("impressions");
  const uniqueOutboundClicks = single ? getNumericOrNull(single.unique_outbound_clicks_outbound_click) : null;

  // Prefer Meta's own period values; derive from the same period's totals only when Meta omits them.
  let frequency = single ? getNumericOrNull(single.frequency) : null;
  if (frequency === null) frequency = calculateMetaFrequency({ impressions, reach }).value;
  let uniqueOutboundCtr = single ? getNumericOrNull(single.unique_outbound_clicks_ctr_outbound_click) : null;
  if (uniqueOutboundCtr === null) {
    uniqueOutboundCtr = calculateMetaUniqueOutboundCtr({ unique_outbound_clicks: uniqueOutboundClicks, reach }).value;
  }

  return {
    spend: sum("spend"),
    impressions,
    clicks: sum("clicks"),
    reach,
    frequency,
    unique_outbound_clicks: uniqueOutboundClicks,
    unique_outbound_ctr: uniqueOutboundCtr,
    currency: list.find((r) => r.currency)?.currency || null,
    rows: list.length,
  };
};

const PERIOD_TOTAL_FIELDS = [
  "currency",
  "spend",
  "impressions",
  "clicks",
  "reach",
  "frequency",
  "unique_outbound_clicks_outbound_click",
  "unique_outbound_clicks_ctr_outbound_click",
];

const fetchOverviewPeriodTotals = async ({ activeMetaAccount, datePreset, dateFrom, dateTo }) => {
  const rawData = await windsorProvider.fetchData({
    connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
    fields: PERIOD_TOTAL_FIELDS,
    datePreset,
    dateFrom,
    dateTo,
    filters: buildAccountFilter(activeMetaAccount),
  });
  return summarizePeriodRows(rawData);
};

/**
 * Period-level reach / frequency / unique outbound metrics per ad for the whole range (no `date` dimension).
 * @returns {Promise<Map<string, Object>>} ad_id -> summarizePeriodRows() result
 */
const fetchCreativePeriodTotals = async ({ activeMetaAccount, datePreset, dateFrom, dateTo }) => {
  const rawData = await windsorProvider.fetchData({
    connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
    fields: ["ad_id", ...PERIOD_TOTAL_FIELDS],
    datePreset,
    dateFrom,
    dateTo,
    filters: buildAccountFilter(activeMetaAccount),
  });
  const byAd = new Map();
  for (const row of rawData || []) {
    const adId = row && row.ad_id !== undefined && row.ad_id !== null ? String(row.ad_id) : "";
    if (!adId) continue;
    if (!byAd.has(adId)) byAd.set(adId, []);
    byAd.get(adId).push(row);
  }
  const result = new Map();
  for (const [adId, rows] of byAd.entries()) result.set(adId, summarizePeriodRows(rows));
  return result;
};

/**
 * Attaches an ad's period-level values to each of its daily rows as `period_*` fields, so multi-day creative views
 * use de-duplicated reach / frequency / unique outbound CTR instead of adding up daily values.
 */
const attachCreativePeriodTotals = (rows, totalsByAd) => {
  if (!(totalsByAd instanceof Map) || totalsByAd.size === 0) return rows;
  return rows.map((row) => {
    const adId = row && row.ad_id !== undefined && row.ad_id !== null ? String(row.ad_id) : "";
    const t = adId ? totalsByAd.get(adId) : null;
    if (!t) return row;
    return {
      ...row,
      period_reach: t.reach,
      period_frequency: t.frequency,
      period_unique_outbound_clicks: t.unique_outbound_clicks,
      period_unique_outbound_ctr: t.unique_outbound_ctr,
    };
  });
};

/**
 * Fetches Facebook Campaigns metrics from Windsor.
 */
const fetchCampaigns = async ({ activeMetaAccount, datePreset, dateFrom, dateTo, campaignId }) => {
  const fields = [
    "campaign",
    "campaign_id",
    "campaign_status",
    "campaign_effective_status",
    "campaign_objective",
    "spend",
    "impressions",
    "reach",
    "clicks",
    "ctr",
    "cpc",
    "cpm",
    "frequency",
    "currency",
    "actions_omni_purchase",
    "action_values_omni_purchase",
    "cost_per_action_type_omni_purchase",
    "purchase_roas_omni_purchase",
    "actions_add_to_cart",
    "actions_initiate_checkout",
    "unique_outbound_clicks_ctr_outbound_click",
  ];

  const filters = buildAccountFilter(activeMetaAccount);
  if (campaignId) {
    filters.push(["campaign_id", "eq", campaignId]);
  }

  const rawData = await windsorProvider.fetchData({
    connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
    fields,
    datePreset,
    dateFrom,
    dateTo,
    filters,
  });

  return normalizeOverviewData(rawData);
};

/**
 * Fetches Facebook Ad Sets metrics from Windsor.
 */
const fetchAdsets = async ({ activeMetaAccount, datePreset, dateFrom, dateTo, campaignId }) => {
  const fields = [
    "adset_name",
    "adset_id",
    "campaign",
    "campaign_id",
    "effective_status",
    "adset_status",
    "spend",
    "impressions",
    "reach",
    "clicks",
    "ctr",
    "cpc",
    "cpm",
    "frequency",
    "currency",
    "actions_omni_purchase",
    "action_values_omni_purchase",
    "cost_per_action_type_omni_purchase",
    "purchase_roas_omni_purchase",
    "actions_add_to_cart",
    "actions_initiate_checkout",
    "unique_outbound_clicks_ctr_outbound_click",
  ];

  const filters = buildAccountFilter(activeMetaAccount);
  if (campaignId) {
    filters.push(["campaign_id", "eq", campaignId]);
  }

  const rawData = await windsorProvider.fetchData({
    connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
    fields,
    datePreset,
    dateFrom,
    dateTo,
    filters,
  });

  const normalizedRows = (rawData || []).map(normalizeRowMetrics);
  return normalizeAndAggregateAdSets(normalizedRows, campaignId);
};

/**
 * Fetches Facebook Ad Creatives metrics from Windsor.
 */
const fetchCreatives = async ({ activeMetaAccount, datePreset, dateFrom, dateTo, campaignId }) => {
  const fields = [
    "date",
    "currency",
    "campaign",
    "campaign_id",
    "adset_name",
    "adset_id",
    "ad_name",
    "ad_id",
    "effective_status",
    "thumbnail_url",
    "image_url",
    "video_id",
    "object_story_spec",
    "facebook_permalink_url",
    "instagram_permalink_url",
    "spend",
    "impressions",
    "reach",
    "clicks",
    "link_clicks",
    "ctr",
    "cpc",
    "cpm",
    "frequency",
    "actions_video_view",
    "video_play_actions_video_view",
    "video_thruplay_watched_actions_video_view",
    "video_p25_watched_actions_video_view",
    "video_p50_watched_actions_video_view",
    "video_p75_watched_actions_video_view",
    "video_p95_watched_actions_video_view",
    "video_p100_watched_actions_video_view",
    "video_avg_time_watched_actions_video_view",
    "actions_omni_purchase",
    "action_values_omni_purchase",
    "cost_per_action_type_omni_purchase",
    "purchase_roas_omni_purchase",
    "actions_add_to_cart",
    "actions_initiate_checkout",
    "unique_outbound_clicks_ctr_outbound_click",
  ];

  const filters = buildAccountFilter(activeMetaAccount);
  if (campaignId) {
    filters.push(["campaign_id", "eq", campaignId]);
  }

  const rawData = await windsorProvider.fetchData({
    connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
    fields,
    datePreset,
    dateFrom,
    dateTo,
    filters,
  });

  return dedupeCreativeMetadata((rawData || []).map(normalizeRowMetrics));
};

/**
 * Creatives dataset: daily rows (unchanged) plus each ad's period-level reach / frequency / unique outbound values
 * (Phase 3 - P3.1). If the period request fails, the daily rows are still returned without `period_*` fields
 * (partial-failure behaviour) and the browser shows those metrics as unavailable instead of summing days.
 */
const fetchCreativesWithPeriodTotals = async (params) => {
  const [dailyRes, totalsRes] = await Promise.allSettled([fetchCreatives(params), fetchCreativePeriodTotals(params)]);
  if (dailyRes.status === "rejected") throw dailyRes.reason;
  if (totalsRes.status === "rejected") {
    logger.warn(`[Meta] Creative period totals unavailable: ${totalsRes.reason && totalsRes.reason.message}`);
    return dailyRes.value;
  }
  return attachCreativePeriodTotals(dailyRes.value, totalsRes.value);
};

/**
 * Returns the identity used to group creative rows (same order as the frontend creative aggregator:
 * creative_id, then ad_id). normalizeRowMetrics always derives creative_id from the ad id.
 */
const getCreativeRowKey = (row) => String(row?.creative_id || row?.ad_id || row?.id || "");

/**
 * Payload optimisation (Phase 2 - P2.4).
 * Creative rows are per ad per day, and Windsor repeats the large `object_story_spec` object on every day.
 * Keep it only on the first row of each creative; the frontend API layer (meta.api.js#getCreatives)
 * restores it onto the remaining rows, so every existing consumer sees the same structure as before.
 */
const dedupeCreativeMetadata = (rows) => {
  // creative key -> serialized spec of its first row. A later row's spec is dropped only when it is identical,
  // so a creative whose spec changed during the range keeps every distinct value.
  const firstSpec = new Map();
  return rows.map((row) => {
    if (!row || typeof row !== "object" || row.object_story_spec === undefined) return row;
    const key = getCreativeRowKey(row);
    if (!key) return row;
    const serialized = JSON.stringify(row.object_story_spec);
    if (!firstSpec.has(key)) {
      firstSpec.set(key, serialized);
      return row;
    }
    if (firstSpec.get(key) !== serialized) return row;
    const { object_story_spec, ...rest } = row; // eslint-disable-line no-unused-vars
    return rest;
  });
};

/**
 * Fetches Facebook Audience demographics metrics from Windsor.
 */
const fetchAudience = async ({ activeMetaAccount, datePreset, dateFrom, dateTo }) => {
  const baseFields = [
    "age",
    "gender",
    "spend",
    "impressions",
    "reach",
    "clicks",
    "ctr",
    "cpc",
    "cpm",
    "frequency",
    "currency",
    "actions_add_to_cart",
    "actions_initiate_checkout",
  ];

  const { rows, purchaseDefinition } = await fetchWithPurchaseFieldFallback({
    baseFields,
    query: {
      connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
      datePreset,
      dateFrom,
      dateTo,
      filters: buildAccountFilter(activeMetaAccount),
    },
    label: "audience",
    unavailableMessage: "Meta didn't return age and gender data for this account and period. Try a different date range.",
  });

  return rows.map((row) => ({ ...normalizeRowMetrics(row), purchase_definition: purchaseDefinition }));
};

/**
 * Fetches Facebook Places geographic metrics from Windsor.
 */
const fetchPlaces = async ({ activeMetaAccount, datePreset, dateFrom, dateTo }) => {
  const fields = [
    "country",
    "region",
    "spend",
    "impressions",
    "reach",
    "clicks",
    "ctr",
    "cpc",
    "cpm",
    "frequency",
    "currency",
  ];

  return await windsorProvider.fetchData({
    connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
    fields,
    datePreset,
    dateFrom,
    dateTo,
    filters: buildAccountFilter(activeMetaAccount),
  });
};

/**
 * Normalizes and aggregates raw Windsor ad set records for a specific campaign.
 * Groups records by canonical key `${campaign_id}_${adset_id}`, sums additive count/value metrics,
 * recalculates derived metrics (CTR, CPC, CPM, ROAS, Cost Per Result, Frequency),
 * handles reach as non-additive (using MAX non-null reach as a fallback estimate),
 * and resolves effective status consistently.
 *
 * @param {Array<Object>} rawAdSets - Array of raw ad set rows from Windsor
 * @param {string} targetCampaignId - Canonical ID of the campaign
 * @param {string} [defaultCurrency="INR"] - Fallback currency if not specified on row
 * @returns {Array<Object>} Array of normalized unique Ad Set objects
 */
const normalizeAndAggregateAdSets = (rawAdSets, targetCampaignId, defaultCurrency = "INR") => {
  if (!Array.isArray(rawAdSets) || rawAdSets.length === 0) return [];

  // Group records by canonical key `${campaign_id}_${adset_id}`
  const groupedMap = new Map();

  for (const row of rawAdSets) {
    if (!row || typeof row !== "object") continue;
    const adsetId = String(row.adset_id || row.id || "").trim();
    if (!adsetId) continue;

    const cId = String(row.campaign_id || targetCampaignId || "").trim();
    const groupKey = `${cId}_${adsetId}`;

    if (!groupedMap.has(groupKey)) {
      groupedMap.set(groupKey, []);
    }
    groupedMap.get(groupKey).push(row);
  }

  const helperSum = (rows, extractor) => {
    let hasVal = false;
    let total = 0;
    for (const r of rows) {
      const v = extractor(r);
      if (v !== null && v !== undefined && !isNaN(Number(v))) {
        hasVal = true;
        total += Number(v);
      }
    }
    return hasVal ? total : null;
  };

  const aggregatedAdSets = [];

  for (const [groupKey, rows] of groupedMap.entries()) {
    const firstRow = rows[0];
    const adsetId = String(firstRow.adset_id || firstRow.id || "");
    const adsetName =
      rows.find((r) => r.adset_name || r.name)?.adset_name ||
      rows.find((r) => r.adset_name || r.name)?.name ||
      "Unnamed Ad Set";

    // Resolve Status: prioritize "ACTIVE" if present in any row, else first non-empty status, or fallback to "ACTIVE"
    let status = "ACTIVE";
    const statuses = rows
      .map((r) => (r.adset_status || r.effective_status || r.status || "").toString().toUpperCase())
      .filter(Boolean);
    if (statuses.includes("ACTIVE")) {
      status = "ACTIVE";
    } else if (statuses.length > 0) {
      status = statuses[0];
    }

    const currency = rows.find((r) => r.currency)?.currency || defaultCurrency || "INR";

    // 1. Single-pass accumulator for additive count and currency metrics
    let hasSpend = false, spendSum = 0;
    let hasImpressions = false, impressionsSum = 0;
    let hasClicks = false, clicksSum = 0;
    let hasLinkClicks = false, linkClicksSum = 0;
    let hasPurchases = false, purchasesSum = 0;
    let hasPurchaseValue = false, purchaseValueSum = 0;
    let hasAddToCart = false, addToCartSum = 0;
    let hasInitiateCheckout = false, initiateCheckoutSum = 0;

    let unique_outbound_clicks_ctr_outbound_click = null;
    const reachVals = [];

    for (const r of rows) {
      const vSpend = getNumericOrNull(r.spend);
      if (vSpend !== null) { hasSpend = true; spendSum += vSpend; }

      const vImp = getNumericOrNull(r.impressions);
      if (vImp !== null) { hasImpressions = true; impressionsSum += vImp; }

      const vClk = getNumericOrNull(r.clicks);
      if (vClk !== null) { hasClicks = true; clicksSum += vClk; }

      const vLnk = getNumericOrNull(r.link_clicks);
      if (vLnk !== null) { hasLinkClicks = true; linkClicksSum += vLnk; }

      const vPur = getNumericOrNull(r.purchases ?? r.actions_omni_purchase);
      if (vPur !== null) { hasPurchases = true; purchasesSum += vPur; }

      const vVal = getNumericOrNull(r.purchase_conversion_value ?? r.action_values_omni_purchase);
      if (vVal !== null) { hasPurchaseValue = true; purchaseValueSum += vVal; }

      const vCart = getNumericOrNull(r.actions_add_to_cart ?? r.add_to_cart);
      if (vCart !== null) { hasAddToCart = true; addToCartSum += vCart; }

      const vChk = getNumericOrNull(r.actions_initiate_checkout ?? r.initiate_checkout);
      if (vChk !== null) { hasInitiateCheckout = true; initiateCheckoutSum += vChk; }

      if (unique_outbound_clicks_ctr_outbound_click === null) {
        const uCtr = getNumericOrNull(r.unique_outbound_clicks_ctr_outbound_click ?? r.unique_outbound_clicks_ctr);
        if (uCtr !== null) unique_outbound_clicks_ctr_outbound_click = uCtr;
      }

      const rReach = getNumericOrNull(r.reach);
      if (rReach !== null) reachVals.push(rReach);
    }

    const spend = hasSpend ? spendSum : null;
    const impressions = hasImpressions ? impressionsSum : null;
    const clicks = hasClicks ? clicksSum : null;
    const link_clicks = hasLinkClicks ? linkClicksSum : null;
    const purchases = hasPurchases ? purchasesSum : null;
    const purchase_conversion_value = hasPurchaseValue ? purchaseValueSum : null;
    const actions_add_to_cart = hasAddToCart ? addToCartSum : null;
    const actions_initiate_checkout = hasInitiateCheckout ? initiateCheckoutSum : null;

    // Reach is non-additive across breakdown/date records.
    // MAX(reach) is used as a fallback estimate without claiming to be an exact aggregate across disjoint breakdown segments.
    const reach = reachVals.length > 0 ? Math.max(...reachVals) : null;

    // 2. Recalculate derived metrics
    const ctr =
      impressions !== null && impressions > 0 && clicks !== null ? (clicks / impressions) * 100 : null;
    const cpc = clicks !== null && clicks > 0 && spend !== null ? spend / clicks : null;
    const cpm = impressions !== null && impressions > 0 && spend !== null ? (spend / impressions) * 1000 : null;
    const purchase_roas =
      spend !== null && spend > 0 && purchase_conversion_value !== null
        ? purchase_conversion_value / spend
        : null;
    const cost_per_result =
      purchases !== null && purchases > 0 && spend !== null ? spend / purchases : null;

    // Frequency: Do not sum. If reach and impressions available, frequency = impressions / reach
    const frequency = reach !== null && reach > 0 && impressions !== null ? impressions / reach : null;

    const campaignId = rows.find((r) => r.campaign_id || r.campaignId)?.campaign_id || targetCampaignId || "";
    const campaignName = rows.find((r) => r.campaign || r.campaign_name)?.campaign || rows.find((r) => r.campaign || r.campaign_name)?.campaign_name || "";

    aggregatedAdSets.push({
      ...firstRow,
      id: adsetId,
      adset_id: adsetId,
      name: adsetName,
      adset_name: adsetName,
      campaign_id: campaignId,
      campaign: campaignName,
      campaign_name: campaignName,
      status,
      effective_status: status,
      adset_status: status,
      spend,
      impressions,
      reach,
      clicks,
      link_clicks,
      ctr,
      cpc,
      cpm,
      frequency,
      actions_add_to_cart,
      actions_initiate_checkout,
      unique_outbound_clicks_ctr_outbound_click,
      purchases,
      purchase_conversion_value,
      cost_per_result,
      purchase_roas,
      roas: purchase_roas,
      currency,
    });
  }

  return aggregatedAdSets;
};

/**
 * Builds the campaign details payload (campaign, ad sets, creatives, performance) from ACCOUNT-LEVEL lists
 * for the same account and date range (Phase 2 - P2.3).
 *
 * The lists are the same datasets served by /analytics/campaigns, /analytics/adsets and /analytics/creatives,
 * so the service reads them from the shared cache instead of issuing three campaign-filtered Windsor calls
 * (plus up to three sequential whole-account fallbacks) per drawer. Filtering and aggregation are unchanged.
 *
 * @param {Object} options
 * @param {string} options.campaignId
 * @param {Array} options.campaignsList - Account campaigns for the range
 * @param {Array} options.adsetsList - Account ad sets for the range (already aggregated per ad set)
 * @param {Array} options.creativesList - Account creative rows for the range
 * @returns {Object} { campaign, adSets, creatives, performance }
 */
const buildCampaignDetails = ({ campaignId, campaignsList, adsetsList, creativesList }) => {
  // object_story_spec is sent once per creative (see dedupeCreativeMetadata); resolve it per creative here.
  const specByCreative = new Map();
  for (const row of creativesList || []) {
    const key = getCreativeRowKey(row);
    if (key && row.object_story_spec !== undefined && !specByCreative.has(key)) {
      specByCreative.set(key, row.object_story_spec);
    }
  }
  // A row without the field had a spec identical to its creative's first row (see dedupeCreativeMetadata).
  const specOf = (row) =>
    (row.object_story_spec !== undefined ? row.object_story_spec : specByCreative.get(getCreativeRowKey(row))) ?? null;

  const targetCampaign = (campaignsList || []).find(
    (c) => String(c.campaign_id || c.id) === String(campaignId) || String(c.campaign) === String(campaignId)
  );

  if (!targetCampaign) {
    const error = new Error(`Campaign '${campaignId}' not found for the active Meta account`);
    error.statusCode = 404;
    throw error;
  }

  const actualCampaignId = String(targetCampaign.campaign_id || targetCampaign.id || campaignId);
  const campaignName = targetCampaign.campaign || targetCampaign.campaign_name;

  const filteredAdSets = (adsetsList || []).filter(
    (a) => String(a.campaign_id) === actualCampaignId || (campaignName && String(a.campaign) === String(campaignName))
  );
  const filteredCreatives = (creativesList || []).filter(
    (cr) => String(cr.campaign_id) === actualCampaignId || (campaignName && String(cr.campaign) === String(campaignName))
  );

  const adSets = normalizeAndAggregateAdSets(filteredAdSets, actualCampaignId, targetCampaign.currency || "INR");

  const creatives = filteredCreatives.map((cr) => ({
    id: String(cr.ad_id || cr.creative_id || cr.id || ""),
    ad_name: cr.ad_name || cr.creative_name || "Unnamed Creative",
    ad_id: String(cr.ad_id || cr.creative_id || cr.id || ""),
    adset_id: cr.adset_id ? String(cr.adset_id) : cr.adsetId ? String(cr.adsetId) : null,
    adset_name: cr.adset_name || cr.adsetName || cr.adset || null,
    effective_status: cr.effective_status || cr.ad_status || cr.status || "ACTIVE",
    media_type: cr.media_type || cr.creative_type || ((
      (cr.video_id && String(cr.video_id).trim() !== "" && String(cr.video_id) !== "null" && String(cr.video_id) !== "0") ||
      (cr.video_url && String(cr.video_url).trim() !== "" && String(cr.video_url) !== "null") ||
      (specOf(cr) && typeof specOf(cr) === "object" && specOf(cr).video_data) ||
      (specOf(cr) && typeof specOf(cr) === "string" && specOf(cr).includes('"video_data"'))
    ) ? "VIDEO" : "IMAGE"),
    thumbnail_url: cr.thumbnail_url || null,
    image_url: cr.image_url || null,
    facebook_permalink_url: cr.facebook_permalink_url || null,
    instagram_permalink_url: cr.instagram_permalink_url || null,
    spend: getNumericOrNull(cr.spend),
    impressions: getNumericOrNull(cr.impressions),
    reach: getNumericOrNull(cr.reach),
    clicks: getNumericOrNull(cr.clicks),
    link_clicks: getNumericOrNull(cr.link_clicks),
    ctr: getNumericOrNull(cr.ctr),
    cpc: getNumericOrNull(cr.cpc),
    cpm: getNumericOrNull(cr.cpm),
    frequency: getNumericOrNull(cr.frequency),
    actions_add_to_cart: getNumericOrNull(cr.actions_add_to_cart ?? cr.add_to_cart),
    actions_initiate_checkout: getNumericOrNull(cr.actions_initiate_checkout ?? cr.initiate_checkout),
    unique_outbound_clicks_ctr_outbound_click: getNumericOrNull(cr.unique_outbound_clicks_ctr_outbound_click ?? cr.unique_outbound_clicks_ctr),
    purchases: getNumericOrNull(cr.purchases ?? cr.actions_omni_purchase),
    purchase_conversion_value: getNumericOrNull(cr.purchase_conversion_value ?? cr.action_values_omni_purchase),
    cost_per_result: getNumericOrNull(cr.cost_per_result ?? cr.cost_per_action_type_omni_purchase),
    purchase_roas: getNumericOrNull(cr.purchase_roas ?? cr.purchase_roas_omni_purchase),
    // Period-level (de-duplicated) values of the ad for the whole range (Phase 3 - P3.1)
    period_reach: getNumericOrNull(cr.period_reach),
    period_frequency: getNumericOrNull(cr.period_frequency),
    period_unique_outbound_clicks: getNumericOrNull(cr.period_unique_outbound_clicks),
    period_unique_outbound_ctr: getNumericOrNull(cr.period_unique_outbound_ctr),
    currency: cr.currency || targetCampaign.currency || "INR",
    video_id: cr.video_id || null,
    actions_video_view: getNumericOrNull(cr.actions_video_view ?? cr.video_3_sec_watched_actions),
    video_play_actions_video_view: getNumericOrNull(cr.video_play_actions_video_view ?? cr.video_play_actions ?? cr.video_views),
    video_thruplay_watched_actions_video_view: getNumericOrNull(cr.video_thruplay_watched_actions_video_view ?? cr.video_thruplay_watched_actions),
    video_p25_watched_actions_video_view: getNumericOrNull(cr.video_p25_watched_actions_video_view ?? cr.video_p25_watched_actions),
    video_p50_watched_actions_video_view: getNumericOrNull(cr.video_p50_watched_actions_video_view ?? cr.video_p50_watched_actions),
    video_p75_watched_actions_video_view: getNumericOrNull(cr.video_p75_watched_actions_video_view ?? cr.video_p75_watched_actions),
    video_p95_watched_actions_video_view: getNumericOrNull(cr.video_p95_watched_actions_video_view ?? cr.video_p95_watched_actions),
    video_p100_watched_actions_video_view: getNumericOrNull(cr.video_p100_watched_actions_video_view ?? cr.video_p100_watched_actions),
    video_avg_time_watched_actions_video_view: getNumericOrNull(cr.video_avg_time_watched_actions_video_view ?? cr.video_avg_time_watched_actions),
    // Standard aliases for frontend compatibility
    video_play_actions: getNumericOrNull(cr.video_play_actions_video_view ?? cr.video_play_actions ?? cr.video_views),
    video_3_sec_watched_actions: getNumericOrNull(cr.actions_video_view ?? cr.video_3_sec_watched_actions),
    video_thruplay_watched_actions: getNumericOrNull(cr.video_thruplay_watched_actions_video_view ?? cr.video_thruplay_watched_actions),
    video_p25_watched_actions: getNumericOrNull(cr.video_p25_watched_actions_video_view ?? cr.video_p25_watched_actions),
    video_p50_watched_actions: getNumericOrNull(cr.video_p50_watched_actions_video_view ?? cr.video_p50_watched_actions),
    video_p75_watched_actions: getNumericOrNull(cr.video_p75_watched_actions_video_view ?? cr.video_p75_watched_actions),
    video_p95_watched_actions: getNumericOrNull(cr.video_p95_watched_actions_video_view ?? cr.video_p95_watched_actions),
    video_p100_watched_actions: getNumericOrNull(cr.video_p100_watched_actions_video_view ?? cr.video_p100_watched_actions),
    video_avg_time_watched_actions: getNumericOrNull(cr.video_avg_time_watched_actions_video_view ?? cr.video_avg_time_watched_actions),
  }));

  const hasCreativeLinkClicks = creatives.some((c) => c.link_clicks !== null);
  const totalLinkClicks = hasCreativeLinkClicks
    ? creatives.reduce((acc, c) => acc + (c.link_clicks || 0), 0)
    : null;

  const performance = {
    spend: getNumericOrNull(targetCampaign.spend),
    impressions: getNumericOrNull(targetCampaign.impressions),
    reach: getNumericOrNull(targetCampaign.reach),
    clicks: getNumericOrNull(targetCampaign.clicks),
    link_clicks: totalLinkClicks !== null ? totalLinkClicks : getNumericOrNull(targetCampaign.link_clicks),
    ctr: getNumericOrNull(targetCampaign.ctr),
    cpc: getNumericOrNull(targetCampaign.cpc),
    cpm: getNumericOrNull(targetCampaign.cpm),
    frequency: getNumericOrNull(targetCampaign.frequency),
    purchases: getNumericOrNull(targetCampaign.purchases),
    purchase_conversion_value: getNumericOrNull(targetCampaign.purchase_conversion_value),
    cost_per_result: getNumericOrNull(targetCampaign.cost_per_result),
    purchase_roas: getNumericOrNull(targetCampaign.purchase_roas),
    actions_add_to_cart: getNumericOrNull(targetCampaign.actions_add_to_cart ?? targetCampaign.add_to_cart),
    actions_initiate_checkout: getNumericOrNull(targetCampaign.actions_initiate_checkout ?? targetCampaign.initiate_checkout),
    unique_outbound_clicks_ctr_outbound_click: getNumericOrNull(targetCampaign.unique_outbound_clicks_ctr_outbound_click ?? targetCampaign.unique_outbound_clicks_ctr),
    currency: targetCampaign.currency || "INR",
  };

  return {
    campaign: {
      id: actualCampaignId,
      name: campaignName || "Unnamed Campaign",
      status: targetCampaign.campaign_status || targetCampaign.campaign_effective_status || targetCampaign.effective_status || "ACTIVE",
      objective: targetCampaign.campaign_objective || "OUTCOME_SALES",
      currency: targetCampaign.currency || "INR",
    },
    adSets,
    creatives,
    performance,
  };
};

/**
 * Fetches campaign details directly from Windsor (account-level lists, then buildCampaignDetails).
 * Kept for compatibility; the service layer uses buildCampaignDetails with cached lists instead.
 */
const fetchCampaignDetails = async ({ activeMetaAccount, campaignId, datePreset, dateFrom, dateTo }) => {
  const [campaignsList, adsetsList, creativesList] = await Promise.all([
    fetchCampaigns({ activeMetaAccount, datePreset, dateFrom, dateTo }),
    fetchAdsets({ activeMetaAccount, datePreset, dateFrom, dateTo }),
    fetchCreatives({ activeMetaAccount, datePreset, dateFrom, dateTo }),
  ]);
  return buildCampaignDetails({ campaignId, campaignsList, adsetsList, creativesList });
};

/**
 * Format helper for Placement platform_position dimension.
 */
const formatPlacementLabel = (row) => {
  if (!row || typeof row !== "object") return "Unknown Placement";
  const pos = (row.platform_position || row.placement || "").toString().trim();
  const platform = (row.publisher_platform || "").toString().trim();

  if (pos) {
    const normPos = pos.toLowerCase();
    const map = {
      facebook_feed: "Facebook Feed",
      feed: platform.toLowerCase() === "instagram" ? "Instagram Feed" : "Facebook Feed",
      instagram_feed: "Instagram Feed",
      instagram_reels: "Instagram Reels",
      facebook_reels: "Facebook Reels",
      reels: platform.toLowerCase() === "instagram" ? "Instagram Reels" : "Facebook Reels",
      instagram_stories: "Instagram Stories",
      facebook_stories: "Facebook Stories",
      stories: platform.toLowerCase() === "instagram" ? "Instagram Stories" : "Facebook Stories",
      audience_network: "Audience Network",
      an_classic: "Audience Network",
      right_hand_column: "Facebook Right Column",
      instant_article: "Facebook Instant Articles",
      marketplace: "Facebook Marketplace",
      search: "Facebook Search Results",
      explore: "Instagram Explore",
    };

    if (map[normPos]) return map[normPos];

    return normPos
      .split("_")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }

  if (platform) {
    const pNorm = platform.toLowerCase();
    if (pNorm === "facebook") return "Facebook";
    if (pNorm === "instagram") return "Instagram";
    if (pNorm === "audience_network") return "Audience Network";
    if (pNorm === "messenger") return "Messenger";
    return platform.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }

  return "Unknown Placement";
};

const formatGenderLabel = (rawGender) => {
  if (!rawGender) return "Unknown";
  const g = String(rawGender).toLowerCase().trim();
  if (g === "male" || g === "m") return "Male";
  if (g === "female" || g === "f") return "Female";
  return "Unknown";
};

const formatAgeLabel = (rawAge) => {
  if (!rawAge) return "Unknown";
  return String(rawAge).trim();
};

/**
 * Breakdown dimensions (without purchase fields, which are added by fetchWithPurchaseFieldFallback).
 */
const BREAKDOWN_BASE_FIELDS = {
  age: ["age", "spend", "impressions", "reach", "clicks", "currency"],
  gender: ["gender", "spend", "impressions", "reach", "clicks", "currency"],
  placement: ["publisher_platform", "platform_position", "spend", "impressions", "reach", "clicks", "currency"],
};

const BREAKDOWN_LABELS = { age: "age", gender: "gender", placement: "placement" };

/**
 * Shared implementation for campaign / ad set / ad breakdowns (age, gender, placement), filtered by the active
 * account AND the entity id at the data-provider level.
 */
const fetchScopedBreakdown = async ({ activeMetaAccount, scopeField, scopeId, scopeLabel, breakdown, datePreset, dateFrom, dateTo }) => {
  const cleanBreakdown = (breakdown || "age").toLowerCase().trim();
  const dimension = BREAKDOWN_BASE_FIELDS[cleanBreakdown] ? cleanBreakdown : "age";

  const filters = buildAccountFilter(activeMetaAccount);
  if (scopeId) {
    filters.push([scopeField, "eq", scopeId]);
  }

  const { rows, purchaseDefinition } = await fetchWithPurchaseFieldFallback({
    baseFields: BREAKDOWN_BASE_FIELDS[dimension],
    query: {
      connector: WINDSOR_CONSTANTS.CONNECTOR_FACEBOOK,
      datePreset,
      dateFrom,
      dateTo,
      filters,
    },
    label: `${scopeLabel}_breakdown_${dimension}`,
    unavailableMessage: `Meta doesn't provide the ${BREAKDOWN_LABELS[dimension]} breakdown for this ${scopeLabel} and period.`,
  });

  return normalizeAndAggregateBreakdowns(rows, cleanBreakdown).map((row) => ({ ...row, purchaseDefinition }));
};

/**
 * Fetches campaign-scoped breakdown data (age, gender, placement) from Windsor.
 */
const fetchCampaignBreakdowns = ({ activeMetaAccount, campaignId, breakdown = "age", datePreset, dateFrom, dateTo }) =>
  fetchScopedBreakdown({ activeMetaAccount, scopeField: "campaign_id", scopeId: campaignId, scopeLabel: "campaign", breakdown, datePreset, dateFrom, dateTo });

/**
 * Fetches adset-scoped breakdown data (age, gender, placement) from Windsor.
 * Scoped directly to adset_id at the data-provider level.
 */
const fetchAdSetBreakdowns = ({ activeMetaAccount, adSetId, breakdown = "age", datePreset, dateFrom, dateTo }) =>
  fetchScopedBreakdown({ activeMetaAccount, scopeField: "adset_id", scopeId: adSetId, scopeLabel: "ad set", breakdown, datePreset, dateFrom, dateTo });

/**
 * Fetches ad-scoped breakdown data (age, gender, placement) from Windsor.
 * Scoped directly to ad_id at the data-provider level.
 */
const fetchAdBreakdowns = ({ activeMetaAccount, adId, breakdown = "age", datePreset, dateFrom, dateTo }) =>
  fetchScopedBreakdown({ activeMetaAccount, scopeField: "ad_id", scopeId: adId, scopeLabel: "ad", breakdown, datePreset, dateFrom, dateTo });

const normalizeAndAggregateBreakdowns = (rawData, breakdown) => {
  if (!Array.isArray(rawData) || rawData.length === 0) return [];

  const groupedMap = new Map();

  for (const row of rawData) {
    if (!row || typeof row !== "object") continue;

    let label = "Unknown";
    if (breakdown === "age") {
      label = formatAgeLabel(row.age);
    } else if (breakdown === "gender") {
      label = formatGenderLabel(row.gender);
    } else if (breakdown === "placement") {
      label = formatPlacementLabel(row);
    }

    if (!groupedMap.has(label)) {
      groupedMap.set(label, []);
    }
    groupedMap.get(label).push(row);
  }

  const results = [];

  for (const [label, rows] of groupedMap.entries()) {
    let hasSpend = false, spendSum = 0;
    let hasImpressions = false, impressionsSum = 0;
    let hasPurchases = false, purchasesSum = 0;
    let hasPurchaseValue = false, purchaseValueSum = 0;
    const reachVals = [];

    for (const r of rows) {
      const vSpend = getNumericOrNull(r.spend);
      if (vSpend !== null) { hasSpend = true; spendSum += vSpend; }

      const vImp = getNumericOrNull(r.impressions);
      if (vImp !== null) { hasImpressions = true; impressionsSum += vImp; }

      const vPur = getNumericOrNull(r.actions_omni_purchase ?? r.actions_purchase ?? r.purchases);
      if (vPur !== null) { hasPurchases = true; purchasesSum += vPur; }

      const vVal = getNumericOrNull(r.action_values_omni_purchase ?? r.action_values_purchase ?? r.purchase_conversion_value);
      if (vVal !== null) { hasPurchaseValue = true; purchaseValueSum += vVal; }

      const vReach = getNumericOrNull(r.reach);
      if (vReach !== null && !isNaN(vReach)) reachVals.push(vReach);
    }

    const spend = hasSpend ? spendSum : null;
    const impressions = hasImpressions ? impressionsSum : null;
    const purchases = hasPurchases ? purchasesSum : null;
    const purchaseValue = hasPurchaseValue ? purchaseValueSum : null;

    // Reach: Non-additive. NEVER fabricate or estimate. Return null if not provided by source.
    const reach = reachVals.length > 0 ? Math.max(...reachVals) : null;

    // ROAS: Must NEVER be summed. Always calculated from aggregated totals: purchaseValue / spend.
    // Same rule as every other view (Phase 3): 0 when there was spend but no purchase value, null only without spend.
    const roas =
      spend !== null && spend > 0 && purchaseValue !== null
        ? purchaseValue / spend
        : null;

    results.push({
      label,
      reach: reach !== null ? Math.round(reach) : null,
      impressions: impressions !== null ? Math.round(impressions) : 0,
      spend: spend !== null ? Number(spend.toFixed(2)) : 0,
      purchases: purchases !== null ? Math.round(purchases) : 0,
      purchaseValue: purchaseValue !== null ? Number(purchaseValue.toFixed(2)) : 0,
      roas: roas !== null ? Number(roas.toFixed(2)) : null,
    });
  }

  // Sort breakdown data by Spend HIGH -> LOW by default
  results.sort((a, b) => (b.spend || 0) - (a.spend || 0));

  return results;
};

module.exports = {
  fetchOverview,
  fetchOverviewPeriodTotals,
  summarizePeriodRows,
  fetchCampaigns,
  fetchAdsets,
  fetchCreatives,
  fetchCreativesWithPeriodTotals,
  fetchCreativePeriodTotals,
  attachCreativePeriodTotals,
  fetchAudience,
  fetchPlaces,
  fetchCampaignDetails,
  buildCampaignDetails,
  dedupeCreativeMetadata,
  fetchCampaignBreakdowns,
  fetchAdSetBreakdowns,
  fetchAdBreakdowns,
  normalizeAndAggregateAdSets,
};

