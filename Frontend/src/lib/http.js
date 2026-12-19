/**
 * HTTP Client abstraction for Vytalis Intelligence frontend.
 * Built using native browser fetch API with HttpOnly cookie support, automatic token refresh,
 * and rate-limit header parsing.
 * 
 * - Credentials mode: 'same-origin' (or 'include') so cookies are automatically transmitted.
 * - Single-flight refresh lock prevents multiple simultaneous refresh calls on concurrent 401s.
 * - Parses RateLimit headers (RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, Retry-After).
 */

// `import.meta.env` is injected by Vite; it is undefined when this module runs under Node (unit tests).
const ENV = import.meta.env || {};
const BASE_URL = ENV.VITE_API_BASE_URL || "/api";
const CREDENTIALS_MODE = ENV.VITE_API_CREDENTIALS || "same-origin";

// Module-level single-flight refresh lock promise
let refreshPromise = null;

/**
 * Extracts and normalizes rate-limit headers from response.
 *
 * @param {Headers} headers - Fetch Response headers
 * @returns {Object|null} Rate limit info object or null
 */
const parseRateLimitHeaders = (headers) => {
  if (!headers) return null;

  const rawLimit = headers.get("RateLimit-Limit") || headers.get("ratelimit-limit");
  const rawRemaining = headers.get("RateLimit-Remaining") || headers.get("ratelimit-remaining");
  const rawReset = headers.get("RateLimit-Reset") || headers.get("ratelimit-reset");
  const rawRetryAfter = headers.get("Retry-After") || headers.get("retry-after");

  const limit = rawLimit !== null ? parseInt(rawLimit, 10) : null;
  const remaining = rawRemaining !== null ? parseInt(rawRemaining, 10) : null;
  const reset = rawReset !== null ? parseInt(rawReset, 10) : null;
  const retryAfter = rawRetryAfter !== null ? parseInt(rawRetryAfter, 10) : null;

  if (limit === null && remaining === null && reset === null && retryAfter === null) {
    return null;
  }

  return {
    limit,
    remaining,
    reset,
    retryAfter,
  };
};

/**
 * Performs a single token refresh request with in-flight deduplication.
 *
 * Outcomes:
 * - { ok: true }                     session refreshed, cookies rotated
 * - { ok: false, transient: false }  refresh rejected (expired / revoked session) -> user must sign in again
 * - { ok: false, transient: true }   refresh could not be completed right now (network error, 5xx such as
 *                                    503 while the session store is unavailable) -> keep the user signed in
 *
 * @returns {Promise<{ ok: boolean, transient: boolean, status: number|null }>}
 */
const executeTokenRefresh = async () => {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const refreshUrl = `${BASE_URL}/auth/refresh`;
        const res = await fetch(refreshUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: CREDENTIALS_MODE,
        });

        if (!res.ok) {
          return { ok: false, transient: res.status >= 500, status: res.status };
        }

        const data = await res.json();
        return { ok: data?.success === true, transient: false, status: res.status };
      } catch (err) {
        return { ok: false, transient: true, status: null };
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
};

const dispatchAuthExpired = () => {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    window.dispatchEvent(new CustomEvent("vytalis:auth-expired"));
  }
};

// Module-level single-flight request deduplication map for GET requests
const inFlightFrontendRequests = new Map();

// Account scope version (Phase 1 - P0.6).
// Analytics URLs do not contain the account: the backend reads the organisation's active account at request time.
// After an account switch, a GET started under the previous account must neither be joined by new requests
// (de-dup) nor deliver the previous account's data to the page. Bumping the version achieves both.
let accountScopeVersion = 0;
const MAX_SCOPE_REISSUES = 3;

/**
 * Call after the active Meta/Shopify account changes. In-flight GETs started before the change are
 * transparently re-issued, so every caller receives data for the newly active account.
 */
export const invalidateAccountScopedRequests = () => {
  accountScopeVersion += 1;
};

const request = async (endpoint, options = {}) => {
  const method = (options.method || "GET").toUpperCase();
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = `${BASE_URL}${cleanEndpoint}`;
  const scopeVersion = accountScopeVersion;

  // Only deduplicate idempotent GET requests (scoped to the current account version).
  // Requests carrying an AbortSignal are not shared here: one caller aborting must not cancel the request for
  // others. Analytics GETs with a signal are de-duplicated by the query cache (lib/query-client.js) instead.
  const dedupKey =
    method === "GET" && !options.skipDedup && !options.signal ? `${method}:${url}#${scopeVersion}` : null;
  if (dedupKey && inFlightFrontendRequests.has(dedupKey)) {
    return inFlightFrontendRequests.get(dedupKey);
  }

  const executeRequest = async () => {
    const requestId = options.requestId || `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const headers = {
      "Content-Type": "application/json",
      "X-Request-ID": requestId,
      ...options.headers,
    };

    const config = {
      method: options.method || "GET",
      headers,
      credentials: CREDENTIALS_MODE,
      ...options,
    };

    if (options.body && typeof options.body === "object" && !(options.body instanceof FormData)) {
      config.body = JSON.stringify(options.body);
    }

    const response = await fetch(url, config);

    // The active account changed while this GET was in flight: its response may belong to the previous
    // account. Re-issue it under the current account scope (joins an identical newer request if one exists).
    const scopeReissues = options._scopeReissues || 0;
    if (method === "GET" && scopeVersion !== accountScopeVersion && scopeReissues < MAX_SCOPE_REISSUES) {
      return request(endpoint, {
        ...options,
        skipDedup: false,
        _scopeReissues: scopeReissues + 1,
      });
    }

    const contentType = response.headers.get("content-type");
    const rateLimit = parseRateLimitHeaders(response.headers);

    let result = null;
    if (contentType && contentType.includes("application/json")) {
      result = await response.json();
    } else {
      const text = await response.text();
      result = { message: text };
    }

    // Handle 401 Unauthorized & Attempt Automatic Token Refresh
    if (response.status === 401) {
      const isAuthEndpoint =
        cleanEndpoint.startsWith("/auth/login") ||
        cleanEndpoint.startsWith("/auth/signup") ||
        cleanEndpoint.startsWith("/auth/refresh");

      // If not an auth route and has not been retried yet, attempt single refresh
      if (!isAuthEndpoint && !options._retry) {
        const refreshResult = await executeTokenRefresh();

        if (refreshResult.ok) {
          // Retry the original request ONCE with the new HttpOnly cookies.
          // skipDedup is required: this request's own pending promise is still registered in
          // inFlightFrontendRequests under the same key, so joining it would make the request
          // wait on itself forever. Callers that joined the original promise receive this retry's result.
          return request(endpoint, {
            ...options,
            _retry: true,
            skipDedup: true,
          });
        }

        if (refreshResult.transient) {
          // Session store or network temporarily unavailable: keep the user signed in and surface a retryable error.
          const transientError = new Error("Your session could not be refreshed right now. Please try again in a moment.");
          transientError.status = 503;
          transientError.code = "SESSION_REFRESH_UNAVAILABLE";
          transientError.errors = null;
          transientError.rateLimit = rateLimit;
          transientError.requestId = requestId;
          transientError.endpoint = cleanEndpoint;
          transientError.timestamp = new Date().toISOString();
          throw transientError;
        }

        // Refresh rejected: dispatch event so the Router can handle logout/redirection
        dispatchAuthExpired();
      } else if (!isAuthEndpoint && options._retry) {
        // Still unauthorized immediately after a successful refresh: the session is no longer valid.
        // Do not refresh again (prevents refresh/retry loops); sign the user out cleanly instead.
        dispatchAuthExpired();
      }

      const errorMessage = result?.message || "Authentication required";
      const error = new Error(errorMessage);
      error.status = 401;
      error.errors = result?.errors || null;
      error.rateLimit = rateLimit;
      error.requestId = requestId;
      error.endpoint = cleanEndpoint;
      error.timestamp = new Date().toISOString();
      throw error;
    }

    // Account disabled while signed in (Phase 5): sign out the same way as an expired session.
    if (response.status === 403 && result?.errors?.code === "ACCOUNT_DISABLED") {
      dispatchAuthExpired();
    }

    if (!response.ok) {
      const errorMessage = result?.message || result?.error || `HTTP error! Status: ${response.status}`;
      const error = new Error(errorMessage);
      error.status = response.status;
      error.errors = result?.errors || null;
      error.rateLimit = rateLimit;
      error.requestId = requestId;
      error.endpoint = cleanEndpoint;
      error.timestamp = new Date().toISOString();
      throw error;
    }

    return {
      success: result?.success ?? true,
      message: result?.message || "",
      data: result?.data !== undefined ? result.data : result,
      meta: result?.meta || null,
      status: response.status,
      rateLimit: rateLimit,
      requestId: requestId,
      endpoint: cleanEndpoint,
    };
  };

  const promise = executeRequest().finally(() => {
    if (dedupKey) {
      inFlightFrontendRequests.delete(dedupKey);
    }
  });

  if (dedupKey) {
    inFlightFrontendRequests.set(dedupKey, promise);
  }

  return promise;
};

export const http = {
  get: (endpoint, options = {}) => request(endpoint, { ...options, method: "GET" }),
  post: (endpoint, body, options = {}) => request(endpoint, { ...options, method: "POST", body }),
  put: (endpoint, body, options = {}) => request(endpoint, { ...options, method: "PUT", body }),
  patch: (endpoint, body, options = {}) => request(endpoint, { ...options, method: "PATCH", body }),
  delete: (endpoint, options = {}) => request(endpoint, { ...options, method: "DELETE" }),
};
