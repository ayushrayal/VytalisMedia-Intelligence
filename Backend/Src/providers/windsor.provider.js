/**
 * Windsor Provider layer for Vytalis Intelligence.
 * Sole layer responsible for external Windsor API HTTP communications via axios.
 * 
 * Strictly isolated: Has zero knowledge of Express, MongoDB, Redis, User preferences, or Controllers.
 */

const axios = require("axios");
const { buildWindsorRequest } = require("../utils/request-builder.util");
const logger = require("../utils/logger.util");
const metrics = require("../utils/metrics.util");

// Phase 4 - P4.5: every Windsor call is timed ("windsor <connector>"), counted, and failures / timeouts are counted.
// The request URL is never logged (it contains the API key).
const SLOW_WINDSOR_MS = Number(process.env.SLOW_WINDSOR_MS) || 5000;
const PROVIDER_UNAVAILABLE_MESSAGE = "The analytics data provider is temporarily unavailable. Please try again shortly.";

/**
 * Executes an HTTP GET request to the Windsor API endpoint.
 *
 * @param {Object} options
 * @param {string} options.connector - Connector identifier (e.g. "facebook")
 * @param {Array<string>|string} options.fields - Provider field list
 * @param {string} [options.dateFrom] - Start date YYYY-MM-DD
 * @param {string} [options.dateTo] - End date YYYY-MM-DD
 * @param {string} [options.datePreset] - Windsor date preset identifier
 * @param {Array<Array<string>>} [options.filters] - Windsor filter tuples
 * @returns {Promise<Array<Object>>} Extracted data array from Windsor response
 */
const fetchData = async ({
  connector,
  fields,
  dateFrom,
  dateTo,
  datePreset,
  filters,
}) => {
  const url = buildWindsorRequest({
    connector,
    fields,
    dateFrom,
    dateTo,
    datePreset,
    filters,
  });

  const startTime = Date.now();
  const fieldCount = Array.isArray(fields) ? fields.length : String(fields || "").split(",").length;
  metrics.increment("windsor.requests");
  metrics.increment(`windsor.requests.${connector}`);

  try {
    const timeoutMs = parseInt(process.env.WINDSOR_API_TIMEOUT, 10) || 15000;
    const response = await axios.get(url, {
      timeout: timeoutMs,
    });

    const durationMs = Date.now() - startTime;
    metrics.observe(`windsor ${connector}`, durationMs);
    const rows =
      response.data && Array.isArray(response.data.data)
        ? response.data.data
        : response.data && response.data.data
          ? response.data.data
          : response.data || [];
    if (durationMs > SLOW_WINDSOR_MS) {
      logger.event("warn", "slow windsor request", {
        connector,
        durationMs,
        fields: fieldCount,
        rows: Array.isArray(rows) ? rows.length : undefined,
      });
    }
    return rows;
  } catch (error) {
    const responseTime = Date.now() - startTime;
    const isTimeout = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT" || /timeout/i.test(error.message || "");
    metrics.observe(`windsor ${connector}`, responseTime);
    metrics.increment("windsor.errors");
    if (isTimeout) metrics.increment("windsor.timeouts");
    logger.event("error", "windsor request failed", {
      connector,
      durationMs: responseTime,
      status: error.response ? error.response.status : undefined,
      timeout: isTimeout || undefined,
      errorMessage: error.message,
    });

    if (error.response) {
      const status = error.response.status;
      const errorMsg = error.response.data?.message || error.response.statusText;
      if (status >= 400 && status < 500) {
        const providerError = new Error(`Windsor Provider API failed with status ${status}: ${errorMsg}`);
        providerError.statusCode = 400;
        // Windsor refused the query itself (e.g. a field combination it cannot serve). Adapters use this code to
        // retry with a different field set or to replace the message with one written for the user.
        providerError.code = "PROVIDER_REJECTED_QUERY";
        providerError.providerStatus = status;
        throw providerError;
      }
      // Upstream 5xx: the detail is logged above; users get a safe, actionable message.
      const providerError = new Error(PROVIDER_UNAVAILABLE_MESSAGE);
      providerError.statusCode = 502;
      providerError.expose = true;
      providerError.code = "PROVIDER_UNAVAILABLE";
      throw providerError;
    }

    const networkError = new Error(PROVIDER_UNAVAILABLE_MESSAGE);
    networkError.statusCode = isTimeout ? 504 : 502;
    networkError.expose = true;
    networkError.code = isTimeout ? "PROVIDER_TIMEOUT" : "PROVIDER_UNAVAILABLE";
    throw networkError;
  }
};

module.exports = {
  fetchData,
};
