/**
 * Attribution Service for Vytalis Intelligence.
 * Handles Shopify account validation, date range normalization, Redis caching,
 * Windsor adapter invocation, order custom attributes parsing, 7-rule classification,
 * top-level UI group aggregation, and paginated order-level attribution data.
 */

const attributionAdapter = require("../adapters/attribution.adapter");
const cacheUtil = require("../utils/cache.util");
const { parseOrderCustomAttributes } = require("../utils/attribution-parser.util");
const { classifyAttributionOrder, normalizeReferrer } = require("../utils/attribution-classifier.util");
const { normalizeDateParams, getLocalDateString, getReportingTimezone } = require("../utils/date-normalizer.util");
const { getShopifyRowOrderCount, resolveShopifyCurrency } = require("../utils/formulas/shopify-formulas.util");
const { calculateJitteredTtl } = require("../config/cache.config");
const ATTRIBUTION_CONSTANTS = require("../config/attribution-constants.config");
const { executeFormula } = require("../config/formula-registry.config");
const logger = require("../utils/logger.util");

const { getEffectiveIntegrationContext } = require("../utils/integration-context.util");
const { canonicalRangeKey, buildAnalyticsCacheKey, getOrFetch } = require("../utils/analytics-cache.util");

/**
 * Canonical attribution cache key (Phase 2 - P2.2): scoped to the organisation and store, not to the caller,
 * so the client and every member of the organisation share one entry (and one Windsor call).
 */
const attributionKey = ({ integrationUser, organization, activeShopifyAccount, resolved, resource, params }) =>
  buildAnalyticsCacheKey({
    provider: "attribution",
    organization,
    integrationUser,
    account: activeShopifyAccount,
    resource,
    rangeKey: canonicalRangeKey({
      datePreset: resolved.datePreset,
      dateFrom: resolved.dateFrom,
      dateTo: resolved.dateTo,
      timezone: resolved.timezone || getReportingTimezone(),
    }),
    params,
  });

/**
 * Extracts verified merchant domains from authenticated user object.
 */
const extractMerchantDomains = (user) => {
  const domains = [];
  if (user && user.integrations && Array.isArray(user.integrations.shopify)) {
    for (const item of user.integrations.shopify) {
      if (item.accountName) domains.push(item.accountName.trim());
      if (item.shopName) domains.push(item.shopName.trim());
    }
  }
  return [...new Set(domains)].filter(Boolean);
};

/**
 * Safely computes percentage guarded against division by zero.
 */
const safePercentage = (numerator, denominator) => {
  const res = executeFormula("formula.shopify.share_of_sales", { entity_sales: numerator, total_sales: denominator });
  if (res.value === null || res.value === undefined) return 0;
  return Number(res.value.toFixed(2));
};

/**
 * Resolves the date range with the shared contract (Phase 3 - P3.4): reporting timezone, "today" / "yesterday" /
 * "this_month" resolved to explicit dates exactly as for Meta and Shopify, explicit range wins over a preset.
 */
const resolveAttributionDateParams = (query = {}) => {
  const rawPreset = (query.datePreset || query.date_preset || "").trim();
  const rawFrom = (query.dateFrom || query.date_from || "").trim();
  const rawTo = (query.dateTo || query.date_to || "").trim();

  return normalizeDateParams({
    datePreset: rawFrom && rawTo ? null : rawPreset || null,
    dateFrom: rawFrom || null,
    dateTo: rawTo || null,
    timezone: getReportingTimezone(),
  });
};

/** Calendar date of an order timestamp in the reporting timezone (daily buckets use the same days as the filters). */
const toReportingDate = (timestamp) => {
  if (!timestamp) return "unknown";
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return String(timestamp).split("T")[0];
  return getLocalDateString(parsed, getReportingTimezone());
};

const parseAmount = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Fetches and classifies raw Windsor Shopify orders for a user and date range.
 * Shared helper to avoid fetching Windsor multiple times for identical date ranges.
 */
const getProcessedAttributionOrders = async ({ integrationUser, organization, activeShopifyAccount, datePreset, dateFrom, dateTo }) => {
  const resolved = resolveAttributionDateParams({ datePreset, dateFrom, dateTo });

  const result = await getOrFetch({
    key: attributionKey({ integrationUser, organization, activeShopifyAccount, resolved, resource: "raw_processed" }),
    baseTtl: ATTRIBUTION_CONSTANTS.BASE_TTL,
    fetcher: async () => {
      const rawData = await attributionAdapter.fetchAttributionOrders({
        activeShopifyAccount,
        datePreset: resolved.datePreset,
        dateFrom: resolved.dateFrom,
        dateTo: resolved.dateTo,
      });

      // Merchant domains come from the organisation's integration owner (previously the caller).
      const merchantDomains = extractMerchantDomains(integrationUser);

      return (rawData || []).map((row) => {
        const orderId = String(row.order_id || row.id || "");
        const createdAt = row.order_created_at || null;
        // Shopify gross sales / net sales (same definitions as the Shopify dashboards). A gross value of 0 is a real
        // value; total price (which includes tax and shipping) is only used when gross sales is absent.
        const grossRevenue = parseAmount(row.order_gross_sales ?? row.gross_sales) ?? parseAmount(row.order_total_price) ?? 0;
        const netRevenue = parseAmount(row.order_net_sales ?? row.net_sales) ?? 0;
        // Refund rows (order_count 0) carry returns: they reduce net revenue but are not orders.
        const orderCount = getShopifyRowOrderCount(row);
        const paymentStatus = (row.order_financial_status || "unknown").toLowerCase();

        const parsedAttr = parseOrderCustomAttributes(row.order_custom_attributes);
        const classification = classifyAttributionOrder(parsedAttr, merchantDomains);

        return {
          orderId,
          createdAt,
          reportingDate: toReportingDate(createdAt),
          orderCount,
          currency: row.order_currency || null,
          grossRevenue,
          netRevenue,
          paymentStatus,
          channel: classification.channel,
          topLevelGroup: classification.topLevelGroup,
          hadClickId: classification.hadClickId,
          utmSource: parsedAttr.utm_source,
          utmMedium: parsedAttr.utm_medium,
          utmCampaign: parsedAttr.utm_campaign,
          utmContent: parsedAttr.utm_content,
          referrerHost: normalizeReferrer(parsedAttr.orig_referrer),
        };
      });
    },
  });

  return Array.isArray(result.data) ? result.data : [];
};

/**
 * GET /api/attribution/overview
 * Returns overall totals, top-level UI groups, 7 channels breakdown, and daily breakdown.
 */
const getAttributionOverview = async ({ user, query = {} }) => {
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

  const resolvedRange = resolveAttributionDateParams(query);
  const { datePreset, dateFrom, dateTo } = resolvedRange;

  // Canonical organisation/store/range key (Phase 2)
  const overviewCacheKey = attributionKey({
    integrationUser: targetUser,
    organization,
    activeShopifyAccount,
    resolved: resolvedRange,
    resource: "overview",
  });

  try {
    const cached = await cacheUtil.get(overviewCacheKey);
    if (cached && cached.data) {
      return {
        data: cached.data,
        meta: {
          cachedAt: cached.cachedAt,
          expiresAt: cached.expiresAt,
          source: "redis",
        },
      };
    }
  } catch (cacheErr) {
    logger.warn(`[Redis ERROR] Cache lookup failed for ${overviewCacheKey}: ${cacheErr.message}`);
  }

  const orders = await getProcessedAttributionOrders({
    integrationUser: targetUser,
    organization,
    activeShopifyAccount,
    datePreset,
    dateFrom,
    dateTo,
  });

  // A. Overall Totals (orders = placed orders; refund rows add 0 orders but their returns reduce net revenue)
  const orderCountOf = (o) => (o.orderCount === undefined ? 1 : o.orderCount);
  const totalOrders = orders.reduce((n, o) => n + orderCountOf(o), 0);
  let rawGrossRevenue = 0;
  let rawNetRevenue = 0;

  // B. Top-level Groups Totals (meta, google, not_attribution)
  const groupStats = {
    [ATTRIBUTION_CONSTANTS.GROUPS.META]: { orders: 0, grossRevenue: 0, netRevenue: 0 },
    [ATTRIBUTION_CONSTANTS.GROUPS.GOOGLE]: { orders: 0, grossRevenue: 0, netRevenue: 0 },
    [ATTRIBUTION_CONSTANTS.GROUPS.NOT_ATTRIBUTION]: { orders: 0, grossRevenue: 0, netRevenue: 0 },
  };

  // C. Channel-level Breakdown (7 Raw Channels)
  const channelStats = {};
  for (const chName of Object.values(ATTRIBUTION_CONSTANTS.CHANNELS)) {
    channelStats[chName] = {
      channel: chName,
      topLevelGroup: ATTRIBUTION_CONSTANTS.CHANNEL_TO_GROUP_MAP[chName],
      orderCount: 0,
      grossRevenue: 0,
      netRevenue: 0,
    };
  }

  // D. Daily Breakdown
  const dailyMap = {};

  for (const o of orders) {
    rawGrossRevenue += o.grossRevenue;
    rawNetRevenue += o.netRevenue;

    // Accumulate Groups
    const groupKey = o.topLevelGroup || ATTRIBUTION_CONSTANTS.GROUPS.NOT_ATTRIBUTION;
    const oc = orderCountOf(o);
    if (groupStats[groupKey]) {
      groupStats[groupKey].orders += oc;
      groupStats[groupKey].grossRevenue += o.grossRevenue;
      groupStats[groupKey].netRevenue += o.netRevenue;
    }

    // Accumulate Channels
    const chName = o.channel || ATTRIBUTION_CONSTANTS.CHANNELS.NOT_ATTRIBUTED;
    if (channelStats[chName]) {
      channelStats[chName].orderCount += oc;
      channelStats[chName].grossRevenue += o.grossRevenue;
      channelStats[chName].netRevenue += o.netRevenue;
    }

    // Accumulate Daily
    const dateStr = o.reportingDate || (o.createdAt ? toReportingDate(o.createdAt) : "unknown");
    if (!dailyMap[dateStr]) {
      dailyMap[dateStr] = {
        date: dateStr,
        totalOrders: 0,
        grossRevenue: 0,
        netRevenue: 0,
        channels: {},
      };
      for (const c of Object.values(ATTRIBUTION_CONSTANTS.CHANNELS)) {
        dailyMap[dateStr].channels[c] = { orderCount: 0, grossRevenue: 0, netRevenue: 0 };
      }
    }

    dailyMap[dateStr].totalOrders += oc;
    dailyMap[dateStr].grossRevenue += o.grossRevenue;
    dailyMap[dateStr].netRevenue += o.netRevenue;

    if (dailyMap[dateStr].channels[chName]) {
      dailyMap[dateStr].channels[chName].orderCount += oc;
      dailyMap[dateStr].channels[chName].grossRevenue += o.grossRevenue;
      dailyMap[dateStr].channels[chName].netRevenue += o.netRevenue;
    }
  }

  const grossRevenue = Number(rawGrossRevenue.toFixed(2));
  const netRevenue = Number(rawNetRevenue.toFixed(2));

  // Format Top-Level Groups with Percentages
  const formattedGroups = {};
  for (const [gKey, gVal] of Object.entries(groupStats)) {
    const gGross = Number(gVal.grossRevenue.toFixed(2));
    const gNet = Number(gVal.netRevenue.toFixed(2));
    formattedGroups[gKey] = {
      orders: gVal.orders,
      grossRevenue: gGross,
      netRevenue: gNet,
      percentageOfOrders: safePercentage(gVal.orders, totalOrders),
      percentageOfGrossRevenue: safePercentage(gGross, grossRevenue),
      percentageOfNetRevenue: safePercentage(gNet, netRevenue),
      percentageOfRevenue: safePercentage(gNet, netRevenue),
    };
  }

  // Format Channels with Percentages
  const formattedChannels = Object.values(channelStats).map((ch) => {
    const chGross = Number(ch.grossRevenue.toFixed(2));
    const chNet = Number(ch.netRevenue.toFixed(2));
    return {
      channel: ch.channel,
      topLevelGroup: ch.topLevelGroup,
      orderCount: ch.orderCount,
      grossRevenue: chGross,
      netRevenue: chNet,
      percentageOfOrders: safePercentage(ch.orderCount, totalOrders),
      percentageOfGrossRevenue: safePercentage(chGross, grossRevenue),
      percentageOfNetRevenue: safePercentage(chNet, netRevenue),
      percentageOfRevenue: safePercentage(chNet, netRevenue),
    };
  });

  // Format Daily Breakdown sorted chronologically
  const formattedDaily = Object.keys(dailyMap)
    .sort()
    .map((dateKey) => {
      const day = dailyMap[dateKey];
      const dayChannels = {};
      for (const [cKey, cVal] of Object.entries(day.channels)) {
        dayChannels[cKey] = {
          orderCount: cVal.orderCount,
          grossRevenue: Number(cVal.grossRevenue.toFixed(2)),
          netRevenue: Number(cVal.netRevenue.toFixed(2)),
        };
      }
      return {
        date: day.date,
        totalOrders: day.totalOrders,
        grossRevenue: Number(day.grossRevenue.toFixed(2)),
        netRevenue: Number(day.netRevenue.toFixed(2)),
        channels: dayChannels,
      };
    });

  const responseData = {
    overall: {
      totalOrders,
      grossRevenue,
      netRevenue,
      // Store currency (null when unknown or mixed; never converted)
      currency: resolveShopifyCurrency(orders).currency,
    },
    groups: formattedGroups,
    channels: formattedChannels,
    daily: formattedDaily,
  };

  const jitteredTtl = calculateJitteredTtl(ATTRIBUTION_CONSTANTS.BASE_TTL);
  const now = new Date();
  const cachedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + jitteredTtl * 1000).toISOString();

  await cacheUtil.set(
    overviewCacheKey,
    { data: responseData, cachedAt, expiresAt, source: "windsor" },
    jitteredTtl
  );

  return {
    data: responseData,
    meta: {
      cachedAt,
      expiresAt,
      source: "windsor",
    },
  };
};

/**
 * GET /api/attribution/orders
 * Returns paginated, filtered order attribution list.
 * Includes all response-affecting parameters in Redis cache key.
 */
const getAttributionOrders = async ({ user, query = {} }) => {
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

  const resolvedRange = resolveAttributionDateParams(query);
  const { datePreset, dateFrom, dateTo } = resolvedRange;

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const channelFilter = (query.channel || "").trim();
  const groupFilter = (query.group || "").trim();
  const financialStatusFilter = (query.financialStatus || query.paymentStatus || "").trim().toLowerCase();
  const searchFilter = (query.search || "").trim().toLowerCase();

  // Construct deterministic Redis key containing ALL response-affecting parameters
  const ordersCacheKey = attributionKey({
    integrationUser: targetUser,
    organization,
    activeShopifyAccount,
    resolved: resolvedRange,
    resource: "orders",
    params: {
      page,
      limit,
      channel: channelFilter,
      group: groupFilter,
      financialStatus: financialStatusFilter,
      search: searchFilter ? encodeURIComponent(searchFilter) : "",
    },
  });

  try {
    const cached = await cacheUtil.get(ordersCacheKey);
    if (cached && cached.data) {
      return {
        data: cached.data,
        meta: cached.meta,
      };
    }
  } catch (cacheErr) {
    logger.warn(`[Redis ERROR] Cache lookup failed for ${ordersCacheKey}: ${cacheErr.message}`);
  }

  const orders = await getProcessedAttributionOrders({
    integrationUser: targetUser,
    organization,
    activeShopifyAccount,
    datePreset,
    dateFrom,
    dateTo,
  });

  // The order list shows placed orders only; refund rows (order_count 0) are adjustments, not orders.
  const placedOrders = orders.filter((o) => o.orderCount === undefined || o.orderCount > 0);

  // Apply combined filters in a single pass if any filter is present
  const hasFilter = channelFilter || groupFilter || financialStatusFilter || searchFilter;
  const filtered = hasFilter
    ? placedOrders.filter((o) => {
        if (channelFilter && o.channel.toLowerCase() !== channelFilter.toLowerCase()) return false;
        if (groupFilter && o.topLevelGroup.toLowerCase() !== groupFilter.toLowerCase()) return false;
        if (financialStatusFilter && o.paymentStatus.toLowerCase() !== financialStatusFilter) return false;
        if (searchFilter) {
          const matchId = o.orderId.toLowerCase().includes(searchFilter);
          const matchSource = (o.utmSource || "").toLowerCase().includes(searchFilter);
          const matchCampaign = (o.utmCampaign || "").toLowerCase().includes(searchFilter);
          if (!matchId && !matchSource && !matchCampaign) return false;
        }
        return true;
      })
    : placedOrders;

  const totalItems = filtered.length;
  const totalPages = Math.ceil(totalItems / limit) || 1;
  const startIndex = (page - 1) * limit;
  const paginatedOrders = filtered.slice(startIndex, startIndex + limit).map((o) => ({
    orderId: o.orderId,
    createdAt: o.createdAt,
    grossRevenue: o.grossRevenue,
    netRevenue: o.netRevenue,
    paymentStatus: o.paymentStatus,
    channel: o.channel,
    topLevelGroup: o.topLevelGroup,
    subChannel: o.channel,
    utmSource: o.utmSource,
    utmMedium: o.utmMedium,
    utmCampaign: o.utmCampaign,
    utmContent: o.utmContent,
    referrerHost: o.referrerHost,
    hadClickId: o.hadClickId,
    currency: o.currency || null,
  }));

  const jitteredTtl = calculateJitteredTtl(ATTRIBUTION_CONSTANTS.BASE_TTL);
  const now = new Date();
  const cachedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + jitteredTtl * 1000).toISOString();

  const responsePayload = {
    data: paginatedOrders,
    meta: {
      pagination: {
        totalItems,
        totalPages,
        currentPage: page,
        limit,
      },
      cachedAt,
      expiresAt,
      source: "windsor",
    },
  };

  await cacheUtil.set(ordersCacheKey, responsePayload, jitteredTtl);

  return responsePayload;
};

module.exports = {
  getAttributionOverview,
  getAttributionOrders,
};
