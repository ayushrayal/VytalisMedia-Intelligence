/**
 * Meta Feature API Service for Vytalis Intelligence frontend.
 * Centralized Meta account management & Meta analytics endpoints calls.
 * 
 * IMPORTANT:
 * Analytics request functions receive ONLY date parameters.
 * They MUST NEVER accept or send accountId.
 * Target account selection is handled strictly on backend from user.preferences.activeMetaAccount.
 */

import { http } from "../../../lib/http.js";
import { fetchCached, STALE_TIMES } from "../../../lib/query-client.js";

/**
 * Builds clean URL query string from parameter object.
 */
const buildQueryString = (params = {}) => {
  const query = new URLSearchParams();
  Object.keys(params).forEach((key) => {
    if (params[key] !== null && params[key] !== undefined && params[key] !== "") {
      query.append(key, params[key]);
    }
  });
  const str = query.toString();
  return str ? `?${str}` : "";
};

// ==========================================
// META ACCOUNT MANAGEMENT APIs
// ==========================================

export const getMetaAccounts = async () => {
  return await http.get("/meta/accounts");
};

export const addMetaAccount = async ({ accountId, accountName }) => {
  return await http.post("/meta/accounts", { accountId, accountName });
};

export const setActiveMetaAccount = async (accountId) => {
  return await http.patch("/meta/accounts/active", { accountId });
};

export const getMetaAccountById = async (accountId) => {
  return await http.get(`/meta/accounts/${accountId}`);
};

export const updateMetaAccount = async (accountId, data) => {
  return await http.patch(`/meta/accounts/${accountId}`, data);
};

export const deleteMetaAccount = async (accountId) => {
  return await http.delete(`/meta/accounts/${accountId}`);
};

// ==========================================
// META ANALYTICS APIs (No accountId allowed!)
// ==========================================
// Responses are cached per active Meta account and request (lib/query-client.js, Phase 2 - P2.1).
// Every function accepts an optional `{ signal }` so pages can cancel requests made obsolete by a filter or
// account change (P2.5).

const cachedMetaGet = (path, staleTime, { signal, fresh } = {}, transform) =>
  fetchCached(
    "meta",
    path,
    async (requestSignal) => {
      const res = await http.get(path, { signal: requestSignal });
      return transform ? transform(res) : res;
    },
    { staleTime, signal, fresh }
  );

const creativeRowKey = (row) => String(row?.creative_id || row?.ad_id || row?.id || "");

/**
 * The backend sends `object_story_spec` only once per creative (Phase 2 - P2.4, see
 * facebook.adapter.js#dedupeCreativeMetadata). Restore it onto every row of that creative so all existing consumers
 * keep receiving the same row structure. Rows share the same object reference, so no extra copies are made.
 */
export const restoreCreativeMetadata = (rows) => {
  if (!Array.isArray(rows)) return rows;
  const specByKey = new Map();
  rows.forEach((row) => {
    if (row && typeof row === "object" && "object_story_spec" in row) {
      const key = creativeRowKey(row);
      if (key && !specByKey.has(key)) specByKey.set(key, row.object_story_spec);
    }
  });
  if (specByKey.size === 0) return rows;
  return rows.map((row) => {
    if (!row || typeof row !== "object" || "object_story_spec" in row) return row;
    const key = creativeRowKey(row);
    return key && specByKey.has(key) ? { ...row, object_story_spec: specByKey.get(key) } : row;
  });
};

export const getMetaOverview = (params = {}, options) =>
  cachedMetaGet(`/meta/analytics/overview${buildQueryString(params)}`, STALE_TIMES.standard, options);

export const getCampaigns = (params = {}, options) =>
  cachedMetaGet(`/meta/analytics/campaigns${buildQueryString(params)}`, STALE_TIMES.standard, options);

export const getAdsets = (params = {}, options) =>
  cachedMetaGet(`/meta/analytics/adsets${buildQueryString(params)}`, STALE_TIMES.standard, options);

export const getCreatives = (params = {}, options) =>
  cachedMetaGet(`/meta/analytics/creatives${buildQueryString(params)}`, STALE_TIMES.creatives, options, (res) => ({
    ...res,
    data: restoreCreativeMetadata(res?.data),
  }));

export const getAudience = (params = {}, options) =>
  cachedMetaGet(`/meta/analytics/audience${buildQueryString(params)}`, STALE_TIMES.slow, options);

export const getCampaignDetails = (campaignId, params = {}, options) =>
  cachedMetaGet(
    `/meta/campaigns/${encodeURIComponent(campaignId)}/details${buildQueryString(params)}`,
    STALE_TIMES.standard,
    options
  );

export const getCampaignBreakdowns = (campaignId, params = {}, options) =>
  cachedMetaGet(
    `/meta/campaigns/${encodeURIComponent(campaignId)}/breakdowns${buildQueryString(params)}`,
    STALE_TIMES.standard,
    options
  );

export const getAdSetBreakdowns = (adSetId, params = {}, options) =>
  cachedMetaGet(
    `/meta/adsets/${encodeURIComponent(adSetId)}/breakdowns${buildQueryString(params)}`,
    STALE_TIMES.standard,
    options
  );

export const getAdBreakdowns = (adId, params = {}, options) =>
  cachedMetaGet(
    `/meta/ads/${encodeURIComponent(adId)}/breakdowns${buildQueryString(params)}`,
    STALE_TIMES.standard,
    options
  );

export const getPlaces = (params = {}, options) =>
  cachedMetaGet(`/meta/analytics/places${buildQueryString(params)}`, STALE_TIMES.slow, options);

export const getMetaCompare = (params = {}, options) =>
  cachedMetaGet(`/meta/compare${buildQueryString(params)}`, STALE_TIMES.standard, options);

// Preferences are user settings, not analytics: never cached.
export const getCreativeCardPreferences = async () => {
  return await http.get("/meta/preferences/creative-card");
};

export const updateCreativeCardPreferences = async (preferences) => {
  return await http.put("/meta/preferences/creative-card", preferences);
};


