/**
 * Validator middleware for Meta Analytics endpoint requests.
 * Validates request parameters and enforces architectural constraints.
 * 
 * Contains ZERO database, Redis, or external provider calls.
 */

const { ALLOWED_META_ENDPOINTS } = require("../config/meta-endpoints.config");
const { sendError } = require("../utils/api-response.util");
const { isValidCalendarDate } = require("../utils/query-input.util");

// Presets the app sends (Phase 5). Rolling last_Nd presets are bounded by Meta's 37-month insights retention.
const NAMED_META_PRESETS = ["today", "yesterday", "this_month", "last_year"];
const MAX_ROLLING_PRESET_DAYS = 1125;

const isSupportedMetaPreset = (preset) => {
  if (typeof preset !== "string") return false;
  const value = preset.trim();
  if (NAMED_META_PRESETS.includes(value)) return true;
  const match = /^last_(\d{1,4})d$/.exec(value);
  return !!match && Number(match[1]) >= 1 && Number(match[1]) <= MAX_ROLLING_PRESET_DAYS;
};

/** Error message for invalid Meta date parameters, or null when they are valid. */
const metaDateError = (datePreset, dateFrom, dateTo) => {
  if (datePreset !== undefined && datePreset !== "" && !isSupportedMetaPreset(datePreset)) {
    return `Unsupported datePreset '${String(datePreset).slice(0, 40)}'. Use today, yesterday, this_month, last_year or last_Nd (1-${MAX_ROLLING_PRESET_DAYS}).`;
  }
  if (dateFrom && !isValidCalendarDate(dateFrom)) return "dateFrom must be a valid date in YYYY-MM-DD format";
  if (dateTo && !isValidCalendarDate(dateTo)) return "dateTo must be a valid date in YYYY-MM-DD format";
  return null;
};

/**
 * Middleware validating Meta analytics endpoint requests.
 */
const validateAnalyticsRequest = (req, res, next) => {
  // 1. Explicitly reject any client-supplied accountId in query, body, or params
  if (
    (req.query && req.query.accountId !== undefined) ||
    (req.body && req.body.accountId !== undefined) ||
    (req.params && req.params.accountId !== undefined)
  ) {
    return sendError(res, 400, "Account ID must not be supplied by the client");
  }

  // 2. Validate endpoint parameter against allowed whitelist
  const endpoint = req.params.endpoint;
  if (!endpoint || !ALLOWED_META_ENDPOINTS.includes(endpoint.toLowerCase())) {
    return sendError(res, 400, `Unsupported analytics endpoint '${endpoint}'. Allowed endpoints: ${ALLOWED_META_ENDPOINTS.join(", ")}`);
  }

  // 3. Date parameters validation
  const { datePreset, dateFrom, dateTo } = req.query;

  // Reject ambiguous combination of datePreset AND custom date range
  if (datePreset && (dateFrom || dateTo)) {
    return sendError(res, 400, "Ambiguous date parameters. Cannot supply both datePreset and custom date range (dateFrom/dateTo)");
  }

  // Reject partial custom date range
  if ((dateFrom && !dateTo) || (!dateFrom && dateTo)) {
    return sendError(res, 400, "Both dateFrom and dateTo must be provided for a custom date range");
  }

  // Validate preset and ISO YYYY-MM-DD calendar dates
  const dateError = metaDateError(datePreset, dateFrom, dateTo);
  if (dateError) return sendError(res, 400, dateError);

  next();
};

/**
 * Middleware validating Meta campaign details request.
 */
const validateCampaignDetailsRequest = (req, res, next) => {
  // 1. Explicitly reject any client-supplied accountId in query, body, or params
  if (
    (req.query && req.query.accountId !== undefined) ||
    (req.body && req.body.accountId !== undefined) ||
    (req.params && req.params.accountId !== undefined)
  ) {
    return sendError(res, 400, "Account ID must not be supplied by the client");
  }

  // 2. Validate campaignId param
  const { campaignId } = req.params;
  if (!campaignId || !campaignId.trim()) {
    return sendError(res, 400, "Campaign ID parameter is required");
  }

  // 3. Date parameters validation
  const { datePreset, dateFrom, dateTo } = req.query;

  if (datePreset && (dateFrom || dateTo)) {
    return sendError(res, 400, "Ambiguous date parameters. Cannot supply both datePreset and custom date range (dateFrom/dateTo)");
  }

  if ((dateFrom && !dateTo) || (!dateFrom && dateTo)) {
    return sendError(res, 400, "Both dateFrom and dateTo must be provided for a custom date range");
  }

  const dateError = metaDateError(datePreset, dateFrom, dateTo);
  if (dateError) return sendError(res, 400, dateError);

  next();
};

/**
 * Middleware validating Meta campaign breakdowns request.
 */
const validateCampaignBreakdownsRequest = (req, res, next) => {
  // 1. Explicitly reject any client-supplied accountId
  if (
    (req.query && req.query.accountId !== undefined) ||
    (req.body && req.body.accountId !== undefined) ||
    (req.params && req.params.accountId !== undefined)
  ) {
    return sendError(res, 400, "Account ID must not be supplied by the client");
  }

  // 2. Validate campaignId param
  const { campaignId } = req.params;
  if (!campaignId || !campaignId.trim()) {
    return sendError(res, 400, "Campaign ID parameter is required");
  }

  // 3. Validate breakdown category parameter
  const breakdownRaw = (req.query.breakdown || "age").toString().toLowerCase().trim();
  const allowedBreakdowns = ["age", "gender", "placement"];
  if (!allowedBreakdowns.includes(breakdownRaw)) {
    return sendError(
      res,
      400,
      `Unsupported breakdown category '${breakdownRaw}'. Allowed categories: ${allowedBreakdowns.join(", ")}`
    );
  }

  // 4. Date parameters validation
  const { datePreset, dateFrom, dateTo } = req.query;

  if (datePreset && (dateFrom || dateTo)) {
    return sendError(
      res,
      400,
      "Ambiguous date parameters. Cannot supply both datePreset and custom date range (dateFrom/dateTo)"
    );
  }

  if ((dateFrom && !dateTo) || (!dateFrom && dateTo)) {
    return sendError(res, 400, "Both dateFrom and dateTo must be provided for a custom date range");
  }

  const dateError = metaDateError(datePreset, dateFrom, dateTo);
  if (dateError) return sendError(res, 400, dateError);

  req.query.breakdown = breakdownRaw;
  next();
};

/**
 * Middleware validating Meta ad set breakdowns request.
 */
const validateAdSetBreakdownsRequest = (req, res, next) => {
  // 1. Explicitly reject any client-supplied accountId
  if (
    (req.query && req.query.accountId !== undefined) ||
    (req.body && req.body.accountId !== undefined) ||
    (req.params && req.params.accountId !== undefined)
  ) {
    return sendError(res, 400, "Account ID must not be supplied by the client");
  }

  // 2. Validate adsetId param
  const { adsetId } = req.params;
  if (!adsetId || !adsetId.trim()) {
    return sendError(res, 400, "Ad Set ID parameter is required");
  }

  // 3. Validate breakdown category parameter
  const breakdownRaw = (req.query.breakdown || "age").toString().toLowerCase().trim();
  const allowedBreakdowns = ["age", "gender", "placement"];
  if (!allowedBreakdowns.includes(breakdownRaw)) {
    return sendError(
      res,
      400,
      `Unsupported breakdown category '${breakdownRaw}'. Allowed categories: ${allowedBreakdowns.join(", ")}`
    );
  }

  // 4. Date parameters validation
  const { datePreset, dateFrom, dateTo } = req.query;

  if (datePreset && (dateFrom || dateTo)) {
    return sendError(
      res,
      400,
      "Ambiguous date parameters. Cannot supply both datePreset and custom date range (dateFrom/dateTo)"
    );
  }

  if ((dateFrom && !dateTo) || (!dateFrom && dateTo)) {
    return sendError(res, 400, "Both dateFrom and dateTo must be provided for a custom date range");
  }

  const dateError = metaDateError(datePreset, dateFrom, dateTo);
  if (dateError) return sendError(res, 400, dateError);

  req.query.breakdown = breakdownRaw;
  next();
};

/**
 * Middleware validating Meta ad breakdowns request.
 */
const validateAdBreakdownsRequest = (req, res, next) => {
  // 1. Explicitly reject any client-supplied accountId
  if (
    (req.query && req.query.accountId !== undefined) ||
    (req.body && req.body.accountId !== undefined) ||
    (req.params && req.params.accountId !== undefined)
  ) {
    return sendError(res, 400, "Account ID must not be supplied by the client");
  }

  // 2. Validate adId param
  const { adId } = req.params;
  if (!adId || !adId.trim()) {
    return sendError(res, 400, "Ad ID parameter is required");
  }

  // 3. Validate breakdown category parameter
  const breakdownRaw = (req.query.breakdown || "age").toString().toLowerCase().trim();
  const allowedBreakdowns = ["age", "gender", "placement"];
  if (!allowedBreakdowns.includes(breakdownRaw)) {
    return sendError(
      res,
      400,
      `Unsupported breakdown category '${breakdownRaw}'. Allowed categories: ${allowedBreakdowns.join(", ")}`
    );
  }

  // 4. Date parameters validation
  const { datePreset, dateFrom, dateTo } = req.query;

  if (datePreset && (dateFrom || dateTo)) {
    return sendError(
      res,
      400,
      "Ambiguous date parameters. Cannot supply both datePreset and custom date range (dateFrom/dateTo)"
    );
  }

  if ((dateFrom && !dateTo) || (!dateFrom && dateTo)) {
    return sendError(res, 400, "Both dateFrom and dateTo must be provided for a custom date range");
  }

  const dateError = metaDateError(datePreset, dateFrom, dateTo);
  if (dateError) return sendError(res, 400, dateError);

  req.query.breakdown = breakdownRaw;
  next();
};

module.exports = {
  metaDateError,
  isSupportedMetaPreset,
  validateAnalyticsRequest,
  validateCampaignDetailsRequest,
  validateCampaignBreakdownsRequest,
  validateAdSetBreakdownsRequest,
  validateAdBreakdownsRequest,
};


