import { http } from "../../../lib/http.js";
import { fetchCached, STALE_TIMES } from "../../../lib/query-client.js";

/**
 * Builds URL search parameters string from a key-value params object.
 */
const buildQueryString = (params = {}) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      query.append(key, value);
    }
  }
  const str = query.toString();
  return str ? `?${str}` : "";
};

// Responses are cached per active Shopify store and request (lib/query-client.js, Phase 2 - P2.1).
const cachedAttributionGet = (path, { signal, fresh } = {}) =>
  fetchCached("attribution", path, (requestSignal) => http.get(path, { signal: requestSignal }), {
    staleTime: STALE_TIMES.standard,
    signal,
    fresh,
  });

/**
 * Fetches Attribution Overview metrics from backend.
 * GET /api/attribution/overview
 *
 * @param {Object} [params={}] - Date and query parameters
 * @param {{ signal?: AbortSignal }} [options] - Optional cancellation signal
 * @returns {Promise<Object>} API response object containing overview data and meta
 */
export const getAttributionOverview = (params = {}, options) =>
  cachedAttributionGet(`/attribution/overview${buildQueryString(params)}`, options);

/**
 * Fetches paginated Attribution Orders from backend.
 * GET /api/attribution/orders
 *
 * @param {Object} [params={}] - Query, pagination, and filter parameters
 * @param {{ signal?: AbortSignal }} [options] - Optional cancellation signal
 * @returns {Promise<Object>} API response object containing orders list and meta
 */
export const getAttributionOrders = (params = {}, options) =>
  cachedAttributionGet(`/attribution/orders${buildQueryString(params)}`, options);
