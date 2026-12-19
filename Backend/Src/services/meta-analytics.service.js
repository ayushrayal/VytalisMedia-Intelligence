/**
 * Meta Analytics Service for Vytalis Intelligence.
 * Core orchestration service for user preference validation, date normalization,
 * Redis caching, and adapter invocation.
 *
 * Contains ZERO provider-specific field definitions, Windsor syntax, or Express req/res objects.
 *
 * Phase 2: all Windsor reads go through analytics-cache.util#getOrFetch (canonical organisation/account/range
 * keys, single-flight, cross-instance lock). Campaign details are composed from the cached account-level lists,
 * breakdowns are cache-first, and comparisons reuse the current period already fetched by the page.
 */

const facebookAdapter = require("../adapters/facebook.adapter");
const { normalizeDateParams } = require("../utils/date-normalizer.util");
const { META_ENDPOINTS } = require("../config/meta-endpoints.config");
const { executeFormula } = require("../config/formula-registry.config");
const { canonicalRangeKey, buildAnalyticsCacheKey, isRollingDayPreset, getOrFetch } = require("../utils/analytics-cache.util");

const { getEffectiveIntegrationContext } = require("../utils/integration-context.util");

const DETAIL_TTL_SECONDS = 300; // unchanged from the previous per-endpoint TTL for details/breakdowns

/**
 * Resolves the organisation context, active Meta account and canonical date range for a request.
 */
const resolveMetaRequest = async (user, query = {}) => {
  const { integrationUser, organization } = await getEffectiveIntegrationContext(user, query.organizationId);
  const targetUser = integrationUser || user;

  if (!targetUser || !targetUser.preferences || !targetUser.preferences.activeMetaAccount) {
    const error = new Error("No active Meta account selected for this Organization");
    error.statusCode = 400;
    throw error;
  }

  const range = normalizeDateParams({
    datePreset: query.datePreset,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
  });

  return {
    integrationUser: targetUser,
    organization: organization || null,
    activeMetaAccount: targetUser.preferences.activeMetaAccount,
    range,
    rangeKey: canonicalRangeKey(range),
  };
};

const cacheKeyFor = (ctx, resource, params) =>
  buildAnalyticsCacheKey({
    provider: "meta",
    organization: ctx.organization,
    integrationUser: ctx.integrationUser,
    account: ctx.activeMetaAccount,
    resource,
    rangeKey: ctx.rangeKey,
    params,
  });

/**
 * Reads one account-level Meta dataset (overview, campaigns, adsets, creatives, audience, places) through the
 * shared cache. Used by the analytics endpoint and reused by campaign details and comparisons.
 */
const getAccountDataset = (ctx, endpoint) => {
  const endpointConfig = META_ENDPOINTS[endpoint];
  if (!endpointConfig) {
    const error = new Error(`Unsupported analytics endpoint: '${endpoint}'`);
    error.statusCode = 400;
    throw error;
  }
  const adapterMethodName = endpointConfig.adapterMethod;
  if (typeof facebookAdapter[adapterMethodName] !== "function") {
    const error = new Error(`Adapter method '${adapterMethodName}' is not defined on Facebook Adapter`);
    error.statusCode = 500;
    throw error;
  }

  const { datePreset, dateFrom, dateTo } = ctx.range;
  return getOrFetch({
    key: cacheKeyFor(ctx, endpoint),
    baseTtl: endpointConfig.baseTtl || 300,
    fetcher: () =>
      facebookAdapter[adapterMethodName]({
        activeMetaAccount: ctx.activeMetaAccount,
        datePreset,
        dateFrom,
        dateTo,
      }),
  });
};

/**
 * Fetches Meta analytics data for a specific endpoint with Redis caching.
 *
 * @param {Object} options
 * @param {Object} options.user - Authenticated user object containing preferences
 * @param {string} options.endpoint - Analytics endpoint key (e.g. "overview", "campaigns")
 * @param {Object} options.query - Raw query parameters ({ datePreset, dateFrom, dateTo, organizationId })
 * @returns {Promise<Object>} Object containing data array and meta metadata
 */
const getAnalyticsData = async ({ user, endpoint, query = {} }) => {
  if (!META_ENDPOINTS[endpoint]) {
    const error = new Error(`Unsupported analytics endpoint: '${endpoint}'`);
    error.statusCode = 400;
    throw error;
  }
  const ctx = await resolveMetaRequest(user, query);
  return getAccountDataset(ctx, endpoint);
};

/**
 * Combines the cache metadata of several datasets: oldest cachedAt, earliest expiry, and "redis" only if all
 * inputs came from Redis.
 */
const combineMeta = (metas) => {
  const valid = metas.filter(Boolean);
  const cachedAt = valid.map((m) => m.cachedAt).filter(Boolean).sort()[0] || new Date().toISOString();
  const expiresAt = valid.map((m) => m.expiresAt).filter(Boolean).sort()[0] || null;
  const source = valid.every((m) => m.source === "redis") ? "redis" : "windsor";
  return { cachedAt, expiresAt, source };
};

/**
 * Fetches comprehensive campaign details (adsets, creatives, performance) for a specific campaign.
 * Composed from the cached account-level campaigns / adsets / creatives lists for the same range (Phase 2):
 * no campaign-specific Windsor calls and no sequential whole-account fallbacks.
 *
 * @param {Object} options
 * @param {Object} options.user - Authenticated user object containing preferences
 * @param {string} options.campaignId - Target campaign ID
 * @param {Object} options.query - Raw query parameters ({ datePreset, dateFrom, dateTo })
 * @returns {Promise<Object>} Object containing campaign details and meta metadata
 */
const getCampaignDetails = async ({ user, campaignId, query = {} }) => {
  const ctx = await resolveMetaRequest(user, query);

  const [campaignsRes, adsetsRes, creativesRes] = await Promise.all([
    getAccountDataset(ctx, "campaigns"),
    getAccountDataset(ctx, "adsets"),
    getAccountDataset(ctx, "creatives"),
  ]);

  const details = facebookAdapter.buildCampaignDetails({
    campaignId,
    campaignsList: campaignsRes.data,
    adsetsList: adsetsRes.data,
    creativesList: creativesRes.data,
  });

  return {
    data: details,
    meta: combineMeta([campaignsRes.meta, adsetsRes.meta, creativesRes.meta]),
  };
};

/**
 * Fetches Meta comparison data comparing Period A and Period B.
 *
 * Period A reuse (Phase 2 - P2.3): for Windsor rolling-day presets ("last_7d", "last_14d", "last_30d"),
 * Period A is exactly the provider preset (Windsor documents that presets exclude today unless suffixed "T",
 * which is the same 7/14/30 complete days ending yesterday that buildPresetDateRanges produces). It is therefore
 * read through the same cache entry the overview page uses instead of a second Windsor call.
 *
 * @param {Object} options
 * @param {Object} options.user - Authenticated user object
 * @param {Object} options.query - Date query params ({ dateFrom1, dateTo1, dateFrom2, dateTo2, datePreset })
 * @returns {Promise<Object>} Comparison payload with metrics, summary, key changes, and insights
 */
const getMetaComparison = async ({ user, query = {} }) => {
  const compareCalc = require("../utils/compare-calculator.util");

  let pAFrom = query.dateFrom1 || query.date_from1 || query.dateFromA;
  let pATo = query.dateTo1 || query.date_to1 || query.dateToA;
  let pBFrom = query.dateFrom2 || query.date_from2 || query.dateFromB;
  let pBTo = query.dateTo2 || query.date_to2 || query.dateToB;
  let periodAPreset = null;

  // Handle Preset mode
  if ((query.datePreset || query.preset) && (!pAFrom || !pATo || !pBFrom || !pBTo)) {
    const preset = query.datePreset || query.preset;
    const presetRanges = compareCalc.buildPresetDateRanges(preset);
    pAFrom = presetRanges.dateFrom1;
    pATo = presetRanges.dateTo1;
    pBFrom = presetRanges.dateFrom2;
    pBTo = presetRanges.dateTo2;
    if (isRollingDayPreset(preset) && compareCalc.SUPPORTED_ROLLING_PRESETS.includes(preset)) {
      periodAPreset = preset;
    }
  }

  // 1. Normalize date order for each period
  const normA = compareCalc.normalizeDateOrder(pAFrom, pATo);
  const normB = compareCalc.normalizeDateOrder(pBFrom, pBTo);

  pAFrom = normA.dateFrom;
  pATo = normA.dateTo;
  pBFrom = normB.dateFrom;
  pBTo = normB.dateTo;

  // 2. Authoritatively validate equal calendar day counts
  compareCalc.validateEqualPeriodLengths(pAFrom, pATo, pBFrom, pBTo);

  // 3. Fetch Period A and Period B overview data concurrently (organisation context preserved)
  const periodAQuery = periodAPreset
    ? { datePreset: periodAPreset, organizationId: query.organizationId }
    : { dateFrom: pAFrom, dateTo: pATo, organizationId: query.organizationId };
  const [resA, resB] = await Promise.all([
    getAnalyticsData({ user, endpoint: "overview", query: periodAQuery }),
    getAnalyticsData({ user, endpoint: "overview", query: { dateFrom: pBFrom, dateTo: pBTo, organizationId: query.organizationId } }),
  ]);

  const rowsA = Array.isArray(resA?.data) ? resA.data : [];
  const rowsB = Array.isArray(resB?.data) ? resB.data : [];

  // Helper to aggregate Meta overview rows using exact same overview rules
  const aggregateMetaRows = (rows) => {
    let rawUniqueCtr = null;
    let rawCpm = null;
    let currency = "INR";

    // Reach across overlapping breakdown rows is non-additive and cannot be summed or Math.max'd.
    // If a single row exists, use its reach; if multiple breakdown rows exist, reach is set to null (unavailable).
    const singleRowReach = rows.length === 1 && rows[0].reach !== undefined && rows[0].reach !== null
      ? Number(rows[0].reach)
      : null;

    const sums = rows.reduce(
      (acc, row) => {
        acc.spend += Number(row.spend || 0);
        acc.impressions += Number(row.impressions || 0);
        acc.clicks += Number(row.clicks || 0);
        acc.purchases += Number(row.purchases ?? row.actions_omni_purchase ?? 0);
        acc.purchaseValue += Number(row.purchase_conversion_value ?? row.action_values_omni_purchase ?? 0);
        acc.addToCart += Number(row.actions_add_to_cart ?? row.add_to_cart ?? 0);
        acc.checkoutInitiated += Number(row.actions_initiate_checkout ?? row.initiate_checkout ?? 0);

        if (row.unique_outbound_clicks_ctr_outbound_click !== undefined && row.unique_outbound_clicks_ctr_outbound_click !== null) {
          rawUniqueCtr = Number(row.unique_outbound_clicks_ctr_outbound_click);
        }
        if (row.cpm !== undefined && row.cpm !== null) {
          rawCpm = Number(row.cpm);
        }

        if (row.currency) currency = row.currency;
        return acc;
      },
      { spend: 0, impressions: 0, clicks: 0, purchases: 0, purchaseValue: 0, addToCart: 0, checkoutInitiated: 0 }
    );

    const effectiveReach = singleRowReach;
    const roasRes = executeFormula("formula.meta.roas", { purchase_value: sums.purchaseValue, spend: sums.spend });
    const cpaRes = executeFormula("formula.meta.cpa", { spend: sums.spend, purchases: sums.purchases });
    const ctrRes = executeFormula("formula.meta.ctr", { clicks: sums.clicks, impressions: sums.impressions });
    const cpcRes = executeFormula("formula.meta.cpc", { spend: sums.spend, clicks: sums.clicks });
    const cpmRes = rawCpm !== null ? { value: rawCpm } : executeFormula("formula.meta.cpm", { spend: sums.spend, impressions: sums.impressions });
    const freqRes = executeFormula("formula.meta.frequency", { impressions: sums.impressions, reach: effectiveReach });

    return {
      spend: sums.spend,
      impressions: sums.impressions,
      reach: effectiveReach,
      clicks: sums.clicks,
      purchases: sums.purchases,
      purchaseValue: sums.purchaseValue,
      roas: roasRes.value,
      cpa: cpaRes.value,
      ctr: ctrRes.value,
      cpc: cpcRes.value,
      cpm: cpmRes.value,
      addToCart: sums.addToCart,
      checkoutInitiated: sums.checkoutInitiated,
      frequency: freqRes.value,
      currency,
    };
  };

  const totalsA = aggregateMetaRows(rowsA);
  const totalsB = aggregateMetaRows(rowsB);

  // Compute 7-status metric comparison map
  const metricsMap = {
    spend: compareCalc.computeMetricComparison({ metricKey: "spend", label: "Amount Spent", valueA: totalsA.spend, valueB: totalsB.spend, formatType: "currency" }),
    impressions: compareCalc.computeMetricComparison({ metricKey: "impressions", label: "Impressions", valueA: totalsA.impressions, valueB: totalsB.impressions, formatType: "number" }),
    reach: compareCalc.computeMetricComparison({ metricKey: "reach", label: "Reach", valueA: totalsA.reach, valueB: totalsB.reach, formatType: "number" }),
    purchases: compareCalc.computeMetricComparison({ metricKey: "purchases", label: "Purchases", valueA: totalsA.purchases, valueB: totalsB.purchases, formatType: "number" }),
    purchase_conversion_value: compareCalc.computeMetricComparison({ metricKey: "purchase_conversion_value", label: "Purchase Value", valueA: totalsA.purchaseValue, valueB: totalsB.purchaseValue, formatType: "currency" }),
    purchase_roas: compareCalc.computeMetricComparison({ metricKey: "purchase_roas", label: "Purchase ROAS", valueA: totalsA.roas, valueB: totalsB.roas, formatType: "roas" }),
    clicks: compareCalc.computeMetricComparison({ metricKey: "clicks", label: "Clicks", valueA: totalsA.clicks, valueB: totalsB.clicks, formatType: "number" }),
    ctr: compareCalc.computeMetricComparison({ metricKey: "ctr", label: "CTR", valueA: totalsA.ctr, valueB: totalsB.ctr, formatType: "percentage" }),
    cpc: compareCalc.computeMetricComparison({ metricKey: "cpc", label: "CPC", valueA: totalsA.cpc, valueB: totalsB.cpc, formatType: "currency" }),
    cost_per_result: compareCalc.computeMetricComparison({ metricKey: "cost_per_result", label: "Cost per Purchase (CPA)", valueA: totalsA.cpa, valueB: totalsB.cpa, formatType: "currency" }),
    cpm: compareCalc.computeMetricComparison({ metricKey: "cpm", label: "CPM", valueA: totalsA.cpm, valueB: totalsB.cpm, formatType: "currency" }),
    actions_add_to_cart: compareCalc.computeMetricComparison({ metricKey: "actions_add_to_cart", label: "Add to Cart", valueA: totalsA.addToCart, valueB: totalsB.addToCart, formatType: "number" }),
    actions_initiate_checkout: compareCalc.computeMetricComparison({ metricKey: "actions_initiate_checkout", label: "Checkout Initiated", valueA: totalsA.checkoutInitiated, valueB: totalsB.checkoutInitiated, formatType: "number" }),
    frequency: compareCalc.computeMetricComparison({ metricKey: "frequency", label: "Frequency", valueA: totalsA.frequency, valueB: totalsB.frequency, formatType: "decimal" }),
  };

  const metricsList = Object.values(metricsMap);
  const summaryText = compareCalc.generateMetaSummary(metricsMap);
  const keyChanges = compareCalc.generateKeyChanges(metricsList);
  const insights = compareCalc.generateMetaInsights(metricsMap);

  return {
    periodA: { dateFrom: pAFrom, dateTo: pATo },
    periodB: { dateFrom: pBFrom, dateTo: pBTo },
    summary: summaryText,
    keyChanges,
    insights,
    metrics: metricsList,
    metricsMap,
  };
};

/**
 * Shared implementation for campaign / ad set / ad breakdowns (Phase 2: cache-first).
 *
 * Tenant isolation: every breakdown query is filtered by the organisation's active account_id in the adapter,
 * so an id that does not belong to the account returns no rows. The previous campaign "ownership check" issued
 * one or two uncached Windsor calls BEFORE the cache lookup on every request; it is no longer needed and has
 * been removed (ad set and ad breakdowns never had it).
 */
const getBreakdown = async ({ user, query, breakdown, scope, id, adapterMethod, adapterIdParam, payloadIdKeys }) => {
  const ctx = await resolveMetaRequest(user, query);
  const cleanBreakdown = (breakdown || "age").toLowerCase().trim();
  const { datePreset, dateFrom, dateTo } = ctx.range;

  const result = await getOrFetch({
    key: cacheKeyFor(ctx, `${scope}_breakdowns`, { id, breakdown: cleanBreakdown }),
    baseTtl: DETAIL_TTL_SECONDS,
    fetcher: async () => {
      const rows = await facebookAdapter[adapterMethod]({
        activeMetaAccount: ctx.activeMetaAccount,
        [adapterIdParam]: id,
        breakdown: cleanBreakdown,
        datePreset,
        dateFrom,
        dateTo,
      });
      const payload = { breakdown: cleanBreakdown, rows: rows || [] };
      for (const k of payloadIdKeys) payload[k] = id;
      return payload;
    },
  });

  return result;
};

/**
 * Fetches campaign-scoped breakdown insights (age, gender, placement).
 */
const getCampaignBreakdowns = ({ user, campaignId, breakdown = "age", query = {} }) =>
  getBreakdown({
    user,
    query,
    breakdown,
    scope: "campaign",
    id: campaignId,
    adapterMethod: "fetchCampaignBreakdowns",
    adapterIdParam: "campaignId",
    payloadIdKeys: ["campaignId"],
  });

/**
 * Fetches adset-scoped breakdown insights (age, gender, placement).
 */
const getAdSetBreakdowns = ({ user, adsetId, breakdown = "age", query = {} }) =>
  getBreakdown({
    user,
    query,
    breakdown,
    scope: "adset",
    id: adsetId,
    adapterMethod: "fetchAdSetBreakdowns",
    adapterIdParam: "adSetId",
    payloadIdKeys: ["adSetId", "adsetId"],
  });

/**
 * Fetches ad-scoped breakdown insights (age, gender, placement).
 */
const getAdBreakdowns = ({ user, adId, breakdown = "age", query = {} }) =>
  getBreakdown({
    user,
    query,
    breakdown,
    scope: "ad",
    id: adId,
    adapterMethod: "fetchAdBreakdowns",
    adapterIdParam: "adId",
    payloadIdKeys: ["adId"],
  });

module.exports = {
  getAnalyticsData,
  getCampaignDetails,
  getCampaignBreakdowns,
  getAdSetBreakdowns,
  getAdBreakdowns,
  getMetaComparison,
};
