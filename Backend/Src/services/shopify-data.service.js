/**
 * Shopify Data Service for Vytalis Intelligence.
 * Core orchestration service for active Shopify account validation, date range normalization,
 * Redis caching, and adapter invocation.
 *
 * Contains ZERO provider-specific field definitions or Express req/res objects.
 */

const shopifyAdapter = require("../adapters/shopify.adapter");
const { SHOPIFY_ENDPOINTS } = require("../config/shopify-endpoints.config");
const { canonicalRangeKey, buildAnalyticsCacheKey, getOrFetch } = require("../utils/analytics-cache.util");

const { getEffectiveIntegrationContext } = require("../utils/integration-context.util");
const { normalizeDateParams, getReportingTimezone } = require("../utils/date-normalizer.util");
const shopifyFormulas = require("../utils/formulas/shopify-formulas.util");

// Phase 3 - P3.4: Shopify dates follow the shared reporting-timezone contract (date-normalizer.util). Previously
// "this_month" was computed in UTC here while Attribution used IST.
const shopifyTimezone = () => getReportingTimezone();

/**
 * Fetches Shopify analytics data for a specific endpoint with Redis caching.
 *
 * @param {Object} options
 * @param {Object} options.user - Authenticated user object containing preferences
 * @param {string} options.endpoint - Analytics endpoint key (e.g. "overview", "orders")
 * @param {Object} options.query - Raw query parameters ({ datePreset, date_preset, dateFrom, date_from, dateTo, date_to })
 * @returns {Promise<Object>} Object containing data array and meta metadata
 */
const getShopifyData = async ({ user, endpoint, query = {} }) => {
  const { integrationUser, organization } = await getEffectiveIntegrationContext(user, query.organizationId);
  const targetUser = integrationUser || user;

  // 1. Validate authenticated user & activeShopifyAccount preference
  if (!targetUser || !targetUser.preferences || !targetUser.preferences.activeShopifyAccount) {
    const error = new Error("No active Shopify account configured for this Organization");
    error.statusCode = 404;
    throw error;
  }

  const activeShopifyAccount = targetUser.preferences.activeShopifyAccount.trim();
  if (!activeShopifyAccount) {
    const error = new Error("No active Shopify account configured for this Organization");
    error.statusCode = 404;
    throw error;
  }

  // 2. Validate endpoint configuration
  const endpointConfig = SHOPIFY_ENDPOINTS[endpoint];
  if (!endpointConfig) {
    const error = new Error(`Unsupported Shopify data endpoint: '${endpoint}'`);
    error.statusCode = 400;
    throw error;
  }

  // 3. Normalise the date range with the shared contract (reporting timezone; today / yesterday / this_month resolved
  //    to explicit dates; explicit range wins over a preset; default last_7d).
  const rawPreset = (query.datePreset || query.date_preset || "").trim();
  const rawFrom = (query.dateFrom || query.date_from || "").trim();
  const rawTo = (query.dateTo || query.date_to || "").trim();
  const timezone = shopifyTimezone();
  const range = normalizeDateParams({
    datePreset: rawFrom && rawTo ? null : rawPreset || null,
    dateFrom: rawFrom || null,
    dateTo: rawTo || null,
    timezone,
  });

  const explicit = Boolean(range.dateFrom && range.dateTo);
  const datePreset = explicit ? null : range.datePreset;
  const dateFrom = explicit ? range.dateFrom : null;
  const dateTo = explicit ? range.dateTo : null;
  const dateRangeMeta =
    rawPreset && !(rawFrom && rawTo)
      ? { type: "preset", value: rawPreset, ...(explicit ? { dateFrom, dateTo } : {}), timezone }
      : explicit
        ? { type: "custom", dateFrom, dateTo, timezone }
        : { type: "preset", value: datePreset, timezone };

  // 4. Canonical cache key (organisation + store + endpoint + canonical range).
  //    "this_month" is already resolved to explicit dates above, so it shares entries with the equivalent
  //    explicit range (e.g. the comparison's current period).
  const cacheKey = buildAnalyticsCacheKey({
    provider: "shopify",
    organization,
    integrationUser: targetUser,
    account: activeShopifyAccount,
    resource: endpoint,
    rangeKey: canonicalRangeKey({ datePreset, dateFrom, dateTo, timezone }),
  });

  // 5. Cache-aside with single-flight + cross-instance lock (shared helper)
  const adapterMethodName = endpointConfig.adapterMethod;
  if (typeof shopifyAdapter[adapterMethodName] !== "function") {
    const error = new Error(`Adapter method '${adapterMethodName}' is not defined on Shopify Adapter`);
    error.statusCode = 500;
    throw error;
  }

  const result = await getOrFetch({
    key: cacheKey,
    baseTtl: endpointConfig.baseTtl || 300,
    fetcher: () =>
      shopifyAdapter[adapterMethodName]({
        activeShopifyAccount,
        datePreset,
        dateFrom,
        dateTo,
      }),
  });
  // dateRange describes THIS request (an entry may be shared with an equivalent explicit range).
  return { data: result.data, meta: { ...result.meta, dateRange: dateRangeMeta } };
};

/**
 * Fetches Shopify comparison data comparing Period A and Period B.
 *
 * @param {Object} options
 * @param {Object} options.user - Authenticated user object
 * @param {Object} options.query - Date query params ({ dateFrom1, dateTo1, dateFrom2, dateTo2, datePreset })
 * @returns {Promise<Object>} Comparison payload with metrics, summary, key changes, and insights
 */
const getShopifyComparison = async ({ user, query = {} }) => {
  const compareCalc = require("../utils/compare-calculator.util");

  // 1-2. Period A / Period B (explicit periods, a preset, or a single range compared with the period before it), in
  //      the reporting timezone, equal length. Period A of last_7d/14d/30d is read through the page's own preset cache
  //      entries (Windsor presets exclude today), as in Phase 2.
  const { pAFrom, pATo, pBFrom, pBTo, periodAPreset } = compareCalc.resolveComparisonPeriods(query, {
    timezone: shopifyTimezone(),
  });

  // 3. Fetch Period A and Period B bundles concurrently
  const orgId = query.organizationId;
  const periodAQuery = periodAPreset
    ? { datePreset: periodAPreset, organizationId: orgId }
    : { dateFrom: pAFrom, dateTo: pATo, organizationId: orgId };
  const periodBQuery = { dateFrom: pBFrom, dateTo: pBTo, organizationId: orgId };
  const [overviewA, ordersA, customersA, overviewB, ordersB, customersB] = await Promise.all([
    getShopifyData({ user, endpoint: "overview", query: periodAQuery }),
    getShopifyData({ user, endpoint: "orders", query: periodAQuery }),
    getShopifyData({ user, endpoint: "customers", query: periodAQuery }),
    getShopifyData({ user, endpoint: "overview", query: periodBQuery }),
    getShopifyData({ user, endpoint: "orders", query: periodBQuery }),
    getShopifyData({ user, endpoint: "customers", query: periodBQuery }),
  ]);

  // Aggregate Shopify metrics with the canonical order-row rules (utils/formulas/shopify-formulas.util.js), the same
  // rules the Shopify Overview and Business dashboard use in the browser (Phase 3 - P3.2 / P3.6).
  const aggregateShopifyBundle = (ovRes, ordRes, custRes) => {
    const ovRows = Array.isArray(ovRes?.data) ? ovRes.data : [];
    const ordRows = Array.isArray(ordRes?.data) ? ordRes.data : [];
    const custRows = Array.isArray(custRes?.data) ? custRes.data : [];

    const t = shopifyFormulas.aggregateShopifyTotals(ovRows.length > 0 ? ovRows : ordRows);
    const b = shopifyFormulas.aggregateShopifyOrderBreakdown(ordRows);
    const grossSales = t.grossSales;
    const netSales = t.netSales;
    const discounts = t.discounts;
    const totalOrders = t.orders;
    const { prepaidCount, prepaidValue, codCount, codValue, cancelledCount, cancelledValue } = b;

    const customerSet = new Set();
    custRows.forEach((c) => {
      const id = c.customer_id || c.customer_email || c.order_email || c.email;
      if (id) customerSet.add(String(id).trim().toLowerCase());
    });
    const uniqueCustomers = customerSet.size;

    const totals = { grossSales, netSales, orders: totalOrders, discounts };
    const breakdown = { prepaidCount, prepaidValue, codCount, codValue, cancelledCount, cancelledValue };
    // Shares and the cancellation rate use the orders dataset as denominator (the same orders that were classified).
    const derived = compareCalc.computeShopifyDerivedMetrics({ orders: b.orders }, breakdown);

    return {
      totals,
      breakdown,
      derived,
      uniqueCustomers,
      aov: t.aov,
      currency: shopifyFormulas.resolveShopifyCurrency([...ovRows, ...ordRows]).currency,
    };
  };

  const bundleA = aggregateShopifyBundle(overviewA, ordersA, customersA);
  const bundleB = aggregateShopifyBundle(overviewB, ordersB, customersB);

  // Compute 7-status metric comparison map strictly adhering to categories
  const metricsMap = {
    gross_sales: compareCalc.computeMetricComparison({ metricKey: "gross_sales", label: "Gross Sales", valueA: bundleA.totals.grossSales, valueB: bundleB.totals.grossSales, formatType: "currency" }),
    net_sales: compareCalc.computeMetricComparison({ metricKey: "net_sales", label: "Net Sales", valueA: bundleA.totals.netSales, valueB: bundleB.totals.netSales, formatType: "currency" }),
    orders: compareCalc.computeMetricComparison({ metricKey: "orders", label: "Total Orders", valueA: bundleA.totals.orders, valueB: bundleB.totals.orders, formatType: "number" }),
    discounts: compareCalc.computeMetricComparison({ metricKey: "discounts", label: "Total Discounts", valueA: bundleA.totals.discounts, valueB: bundleB.totals.discounts, formatType: "currency" }),
    customers: compareCalc.computeMetricComparison({ metricKey: "customers", label: "Total Customers", valueA: bundleA.uniqueCustomers, valueB: bundleB.uniqueCustomers, formatType: "number" }),
    prepaid_orders: compareCalc.computeMetricComparison({ metricKey: "prepaid_orders", label: "Prepaid Orders", valueA: bundleA.breakdown.prepaidValue, valueB: bundleB.breakdown.prepaidValue, formatType: "currency" }),
    cod_orders: compareCalc.computeMetricComparison({ metricKey: "cod_orders", label: "COD Orders", valueA: bundleA.breakdown.codValue, valueB: bundleB.breakdown.codValue, formatType: "currency" }),
    cancelled_orders: compareCalc.computeMetricComparison({ metricKey: "cancelled_orders", label: "Cancelled Orders", valueA: bundleA.breakdown.cancelledValue, valueB: bundleB.breakdown.cancelledValue, formatType: "currency" }),
    aov: compareCalc.computeMetricComparison({ metricKey: "aov", label: "Average Order Value", valueA: bundleA.aov, valueB: bundleB.aov, formatType: "currency" }),
    cancellation_rate: compareCalc.computeMetricComparison({ metricKey: "cancellation_rate", label: "Cancellation Rate", valueA: bundleA.derived.cancellationRate, valueB: bundleB.derived.cancellationRate, formatType: "percentage" }),
    cod_share: compareCalc.computeMetricComparison({ metricKey: "cod_share", label: "COD Share", valueA: bundleA.derived.codShare, valueB: bundleB.derived.codShare, formatType: "percentage" }),
    prepaid_share: compareCalc.computeMetricComparison({ metricKey: "prepaid_share", label: "Prepaid Share", valueA: bundleA.derived.prepaidShare, valueB: bundleB.derived.prepaidShare, formatType: "percentage" }),
  };

  const metricsList = Object.values(metricsMap);
  const summaryText = compareCalc.generateShopifySummary(metricsMap);
  const keyChanges = compareCalc.generateKeyChanges(metricsList);
  const insights = compareCalc.generateShopifyInsights(metricsMap);

  return {
    periodA: { dateFrom: pAFrom, dateTo: pATo },
    periodB: { dateFrom: pBFrom, dateTo: pBTo },
    // Store currency of the compared data (null when unknown or mixed; values are never converted).
    currency: bundleA.currency || bundleB.currency || null,
    timezone: shopifyTimezone(),
    summary: summaryText,
    keyChanges,
    insights,
    metrics: metricsList,
    metricsMap,
  };
};

/**
 * Fetches Shopify Customer Cohort Analysis analytics with Redis caching.
 *
 * @param {Object} options
 * @param {Object} options.user - Authenticated user object
 * @param {Object} options.query - Query params ({ periodType, datePreset, dateFrom, dateTo })
 * @returns {Promise<Object>} Aggregated cohort analytics payload
 */
const getShopifyCohorts = async ({ user, query = {} }) => {
  const cohortCalc = require("../utils/shopify-cohort-calculator.util");
  const { integrationUser, organization } = await getEffectiveIntegrationContext(user, query.organizationId);
  const targetUser = integrationUser || user;

  if (!targetUser || !targetUser.preferences || !targetUser.preferences.activeShopifyAccount) {
    const error = new Error("No active Shopify account configured for this Organization");
    error.statusCode = 404;
    throw error;
  }

  const activeShopifyAccount = targetUser.preferences.activeShopifyAccount.trim();
  if (!activeShopifyAccount) {
    const error = new Error("No active Shopify account configured for this Organization");
    error.statusCode = 404;
    throw error;
  }

  const periodType = (query.periodType || query.period_type || "monthly").toLowerCase() === "weekly" ? "weekly" : "monthly";
  const retentionWindow = (query.retentionWindow || query.retention_window || "30d").toLowerCase() === "90d" ? "90d" : "30d";

  const rawPreset = (query.datePreset || query.date_preset || "").trim();
  const rawFrom = (query.dateFrom || query.date_from || "").trim();
  const rawTo = (query.dateTo || query.date_to || "").trim();

  // The key now reflects exactly what is sent to Windsor (adapter rule: explicit range, else last_year for the
  // 90-day window, else the requested preset or last_90d). Previously a supplied preset was not in the key.
  const sourcePreset = rawFrom && rawTo ? null : retentionWindow === "90d" ? "last_year" : rawPreset || "last_90d";
  const cacheKey = buildAnalyticsCacheKey({
    provider: "shopify",
    organization,
    integrationUser: targetUser,
    account: activeShopifyAccount,
    resource: "cohorts",
    rangeKey: canonicalRangeKey({
      datePreset: sourcePreset,
      dateFrom: rawFrom || null,
      dateTo: rawTo || null,
      timezone: shopifyTimezone(),
    }),
    params: { window: retentionWindow, period: periodType },
  });

  return getOrFetch({
    key: cacheKey,
    baseTtl: 300,
    fetcher: async () => {
      // Fetch cohort order headers from Windsor matching target retention window & date parameters
      const rawOrders = await shopifyAdapter.fetchCohorts({
        activeShopifyAccount,
        retentionWindow,
        datePreset: rawPreset,
        dateFrom: rawFrom,
        dateTo: rawTo,
      });

      // Calculate aggregated cohort retention matrix and revenue
      return cohortCalc.calculateShopifyCohorts({
        ordersData: rawOrders,
        periodType,
        retentionWindow,
      });
    },
  });
};

module.exports = {
  getShopifyData,
  getShopifyComparison,
  getShopifyCohorts,
};

