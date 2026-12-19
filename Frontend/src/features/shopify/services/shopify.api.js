import { http } from "../../../lib/http.js";
import { fetchCached, STALE_TIMES } from "../../../lib/query-client.js";

// Responses are cached per active Shopify store and request (lib/query-client.js, Phase 2 - P2.1).
// Every function accepts an optional `{ signal }` for cancelling obsolete requests (P2.5).
const cachedShopifyGet = (path, { signal, fresh } = {}) =>
  fetchCached("shopify", path, (requestSignal) => http.get(path, { signal: requestSignal }), {
    staleTime: STALE_TIMES.standard,
    signal,
    fresh,
  });

/**
 * Builds normalized query string for Shopify Analytics API requests.
 * STRICT CONTRACT: Never sends date_preset together with date_from/date_to.
 */
export const buildShopifyQueryString = (params = {}) => {
  const query = new URLSearchParams();
  if (params.datePreset || params.date_preset) {
    query.append("date_preset", params.datePreset || params.date_preset);
  } else if ((params.dateFrom || params.date_from) && (params.dateTo || params.date_to)) {
    query.append("date_from", params.dateFrom || params.date_from);
    query.append("date_to", params.dateTo || params.date_to);
  }
  const str = query.toString();
  return str ? `?${str}` : "";
};

export const getShopifyOverview = (params = {}, options) => {
  const q = buildShopifyQueryString(params);
  return cachedShopifyGet(`/shopify/overview${q}`, options);
};

export const getShopifyOrders = (params = {}, options) => {
  const q = buildShopifyQueryString(params);
  return cachedShopifyGet(`/shopify/orders${q}`, options);
};

export const getShopifyProducts = (params = {}, options) => {
  const q = buildShopifyQueryString(params);
  return cachedShopifyGet(`/shopify/products${q}`, options);
};

export const getShopifyCustomers = (params = {}, options) => {
  const q = buildShopifyQueryString(params);
  return cachedShopifyGet(`/shopify/customers${q}`, options);
};

export const getShopifyLocation = (params = {}, options) => {
  const q = buildShopifyQueryString(params);
  return cachedShopifyGet(`/shopify/location${q}`, options);
};

export const getShopifyInventory = (params = {}, options) => {
  const q = buildShopifyQueryString(params);
  return cachedShopifyGet(`/shopify/inventory${q}`, options);
};

export const getShopifyCohorts = (params = {}, options) => {
  const query = new URLSearchParams();
  if (params.retentionWindow || params.retention_window) {
    query.append("retentionWindow", params.retentionWindow || params.retention_window);
  }
  if (params.periodType || params.period_type) {
    query.append("periodType", params.periodType || params.period_type);
  }
  if (params.datePreset || params.date_preset) {
    query.append("date_preset", params.datePreset || params.date_preset);
  } else if ((params.dateFrom || params.date_from) && (params.dateTo || params.date_to)) {
    query.append("date_from", params.dateFrom || params.date_from);
    query.append("date_to", params.dateTo || params.date_to);
  }
  const str = query.toString();
  return cachedShopifyGet(`/shopify/cohorts${str ? `?${str}` : ""}`, options);
};

export const getShopifyCompare = (params = {}, options) => {
  const query = new URLSearchParams();
  if (params.datePreset || params.preset) {
    query.append("datePreset", params.datePreset || params.preset);
  } else if (params.dateFrom1 || params.dateTo1 || params.dateFrom2 || params.dateTo2) {
    if (params.dateFrom1) query.append("dateFrom1", params.dateFrom1);
    if (params.dateTo1) query.append("dateTo1", params.dateTo1);
    if (params.dateFrom2) query.append("dateFrom2", params.dateFrom2);
    if (params.dateTo2) query.append("dateTo2", params.dateTo2);
  } else if (params.dateFrom && params.dateTo) {
    // Today / Yesterday / Custom on the overview pages: the backend compares the range with the equal-length period
    // immediately before it (Phase 3 - P3.3). Previously no dates were sent and the comparison failed.
    query.append("dateFrom", params.dateFrom);
    query.append("dateTo", params.dateTo);
  }
  const str = query.toString();
  return cachedShopifyGet(`/shopify/compare${str ? `?${str}` : ""}`, options);
};

export const getShopifyOverviewBundle = async (params = {}, options) => {
  const [overviewRes, ordersRes, customersRes] = await Promise.allSettled([
    getShopifyOverview(params, options),
    getShopifyOrders(params, options),
    getShopifyCustomers(params, options),
  ]);
  // A cancelled bundle must not be reported as an empty result.
  if (options?.signal?.aborted) {
    const err = new Error("The request was cancelled.");
    err.name = "AbortError";
    throw err;
  }

  return {
    overviewData: overviewRes.status === "fulfilled" && Array.isArray(overviewRes.value?.data) ? overviewRes.value.data : [],
    ordersData: ordersRes.status === "fulfilled" && Array.isArray(ordersRes.value?.data) ? ordersRes.value.data : [],
    customersData: customersRes.status === "fulfilled" && Array.isArray(customersRes.value?.data) ? customersRes.value.data : [],
  };
};

