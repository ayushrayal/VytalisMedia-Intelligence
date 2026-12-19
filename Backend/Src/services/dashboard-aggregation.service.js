/**
 * Dashboard Aggregation Service for Vytalis Intelligence (Phase 3 - Task #16).
 * Orchestrates parallel, error-isolated dashboard aggregation calls across Meta, Shopify,
 * and Attribution modules while reusing Task #14/15 context & permission caches.
 */

const metaAnalyticsService = require("./meta-analytics.service");
const shopifyDataService = require("./shopify-data.service");
const attributionService = require("./attribution.service");
const { calculateEffectivePermission } = require("../utils/permission-calculator.util");

// Each section needs the same permissions as its own route (Phase 5).
const SECTION_PERMISSIONS = {
  meta: ["meta.overview"],
  shopify: ["shopify.view", "shopify.overview"],
  attribution: ["attribution.view"],
};

const canView = async (user, section) => {
  if (user?.role === "root_admin" || user?.isRootAdmin === true) return true;
  for (const key of SECTION_PERMISSIONS[section]) {
    const result = await calculateEffectivePermission(user, key);
    if (!result?.allowed) return false;
  }
  return true;
};

const forbidden = () => {
  const err = new Error("You do not have permission to view this section.");
  err.forbidden = true;
  return err;
};

/**
 * Aggregates top-level Meta, Shopify, and Attribution overview analytics in parallel.
 *
 * @param {Object} options
 * @param {Object} options.user - Authenticated user object
 * @param {Object} options.query - Query parameters ({ datePreset, dateFrom, dateTo, organizationId })
 * @returns {Promise<Object>} Aggregated overview analytics payload
 */
const getDashboardOverviewAggregation = async ({ user, query = {} }) => {
  const [allowMeta, allowShopify, allowAttribution] = await Promise.all([
    canView(user, "meta"),
    canView(user, "shopify"),
    canView(user, "attribution"),
  ]);
  const [metaRes, shopifyRes, attributionRes] = await Promise.allSettled([
    allowMeta ? metaAnalyticsService.getAnalyticsData({ user, endpoint: "overview", query }) : Promise.reject(forbidden()),
    allowShopify ? shopifyDataService.getShopifyData({ user, endpoint: "overview", query }) : Promise.reject(forbidden()),
    allowAttribution ? attributionService.getAttributionOverview({ user, query }) : Promise.reject(forbidden()),
  ]);
  const failedStatus = (res) => (res.reason?.forbidden ? "forbidden" : "error");

  const metaPayload =
    metaRes.status === "fulfilled"
      ? { status: "success", data: metaRes.value.data, meta: metaRes.value.meta }
      : { status: failedStatus(metaRes), data: [], error: metaRes.reason?.message || "Meta analytics unavailable" };

  const shopifyPayload =
    shopifyRes.status === "fulfilled"
      ? { status: "success", data: shopifyRes.value.data, meta: shopifyRes.value.meta }
      : { status: failedStatus(shopifyRes), data: [], error: shopifyRes.reason?.message || "Shopify analytics unavailable" };

  const attributionPayload =
    attributionRes.status === "fulfilled"
      ? { status: "success", data: attributionRes.value.data, meta: attributionRes.value.meta }
      : { status: failedStatus(attributionRes), data: null, error: attributionRes.reason?.message || "Attribution analytics unavailable" };

  return {
    meta: metaPayload,
    shopify: shopifyPayload,
    attribution: attributionPayload,
  };
};

module.exports = {
  getDashboardOverviewAggregation,
};
