/**
 * Shared TanStack Query client and analytics request cache (Phase 2 - P2.1 / P2.5).
 * Replaces the earlier placeholder ("future TanStack Query integration") in this same module.
 *
 * The analytics API modules (features/<area>/services/*.api.js) route their GET requests through `fetchCached`:
 * - identical requests share one network call (de-duplication),
 * - responses are reused across page navigation for a per-dataset `staleTime`,
 * - a request is cancelled on the network once the last caller interested in it aborts (filter / account change,
 *   page unmount).
 *
 * Isolation rules:
 * - Query keys contain the active account(s) the request is scoped to: [provider, scope, path-with-query].
 *   The backend picks the account from the organisation's server-side selection, so the key mirrors it.
 * - While no active account is known, nothing is cached.
 * - During an account switch, requests for the affected provider wait for the switch to finish, in-flight ones are
 *   cancelled, and any response that was in flight across the switch is discarded and re-requested, so data from one
 *   account can never be stored under another account's key.
 * - The whole cache is cleared when the signed-in user changes or signs out.
 * - Authentication, account management and preference calls never go through this cache.
 */

import { QueryClient } from "@tanstack/react-query";

// Frontend freshness is kept below the backend Redis TTLs (5 / 10 / 15 min), so the browser never keeps
// data longer than the server would have served it from its own cache.
export const STALE_TIMES = {
  standard: 3 * 60 * 1000, // overview, campaigns, ad sets, details, breakdowns, compare, Shopify, attribution (server 5 min)
  creatives: 6 * 60 * 1000, // creatives (server 10 min)
  slow: 9 * 60 * 1000, // audience, places (server 15 min)
};

const GC_TIME = 15 * 60 * 1000;
const SCOPE_READY_TIMEOUT_MS = 10 * 1000;
const MAX_SCOPE_RETRIES = 3;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: GC_TIME,
      retry: false, // http.js already handles token refresh; provider errors surface immediately as before
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

// Which active accounts each cached provider's responses depend on.
const PROVIDER_SCOPES = {
  meta: ["meta"],
  shopify: ["shopify"],
  attribution: ["shopify"], // attribution is computed from the active Shopify store's orders
};

const accountScope = { meta: null, shopify: null };
const scopeEpoch = { meta: 0, shopify: 0 };
const pendingSwitch = { meta: null, shopify: null };
let cacheOwner = null;

const createDeferred = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

let scopeReady = createDeferred();
let scopeReadyMarked = false;

const abortError = () => {
  const err = new Error("The request was cancelled.");
  err.name = "AbortError";
  return err;
};

const staleScopeError = () => {
  const err = new Error("The active account changed while this request was in flight.");
  err.name = "StaleAccountScopeError";
  return err;
};

/** True for errors produced by request cancellation (AbortController or TanStack Query). */
export const isAbortError = (err) =>
  Boolean(err) && (err.name === "AbortError" || err.name === "CancelledError" || err.revert === true);

const scopesOf = (provider) => PROVIDER_SCOPES[provider] || [];

const providersUsing = (scope) => Object.keys(PROVIDER_SCOPES).filter((p) => PROVIDER_SCOPES[p].includes(scope));

const epochOf = (provider) => scopesOf(provider).map((s) => scopeEpoch[s]).join(".");

/** Returns the scope string for a provider, or null when one of its active accounts is unknown. */
const scopeOf = (provider) => {
  const values = scopesOf(provider).map((s) => accountScope[s]);
  if (values.length === 0 || values.some((v) => !v)) return null;
  return values.join("|");
};

/** Current account scope of a provider ("" while unknown); used by pages to detect account changes. */
export const getAccountScopeKey = (provider) => scopeOf(provider) || "";

/**
 * Clears every cached response when the signed-in user changes (or signs out: pass null).
 * Safe to call repeatedly with the same user.
 */
export const setCacheOwner = (userId) => {
  const owner = userId ? String(userId) : null;
  if (owner === cacheOwner) return;
  cacheOwner = owner;
  queryClient.cancelQueries();
  queryClient.clear();
  accountScope.meta = null;
  accountScope.shopify = null;
  scopeEpoch.meta += 1;
  scopeEpoch.shopify += 1;
  scopeReadyMarked = false;
  scopeReady.resolve(); // release anything waiting on the previous owner
  scopeReady = createDeferred();
};

/** Clears the cache on sign-out / session expiry. */
export const clearAnalyticsCache = () => setCacheOwner(null);

/**
 * Records the active accounts known to the UI (AccountContext). Idempotent; a change made here without
 * beginAccountSwitch (e.g. the server-side selection was changed elsewhere) drops the affected cached entries,
 * because they may have been fetched after the server already used the other account.
 */
export const setActiveAccountScope = ({ meta, shopify } = {}) => {
  const next = { meta, shopify };
  Object.keys(next).forEach((scope) => {
    if (next[scope] === undefined) return;
    const value = next[scope] || null;
    if (accountScope[scope] === value) return;
    const previous = accountScope[scope];
    accountScope[scope] = value;
    if (previous !== null && !pendingSwitch[scope]) {
      scopeEpoch[scope] += 1;
      providersUsing(scope).forEach((provider) => {
        queryClient.cancelQueries({ queryKey: [provider] });
        queryClient.removeQueries({ queryKey: [provider] });
      });
    }
  });
};

/** Called by AccountContext once the initial account lists have loaded (successfully or not). */
export const markAccountScopeReady = () => {
  if (scopeReadyMarked) return;
  scopeReadyMarked = true;
  scopeReady.resolve();
};

/**
 * Starts an account switch for "meta" or "shopify". Until the returned `finish(newAccount)` (or `fail()`) is called,
 * requests depending on that account wait; requests already in flight are cancelled and re-requested afterwards.
 */
export const beginAccountSwitch = (scope) => {
  const deferred = createDeferred();
  pendingSwitch[scope] = deferred.promise;
  scopeEpoch[scope] += 1;
  providersUsing(scope).forEach((provider) => queryClient.cancelQueries({ queryKey: [provider] }));

  let done = false;
  const complete = (applyNewAccount) => {
    if (done) return;
    done = true;
    applyNewAccount();
    scopeEpoch[scope] += 1;
    if (pendingSwitch[scope] === deferred.promise) pendingSwitch[scope] = null;
    deferred.resolve();
  };

  return {
    finish: (newAccount) =>
      complete(() => {
        accountScope[scope] = newAccount || null;
      }),
    // The switch failed: the server-side selection is unchanged, keep the previous account scope.
    fail: () => complete(() => {}),
  };
};

const waitForScope = async (provider, signal) => {
  const waits = [];
  let timer = null;
  if (!scopeReadyMarked) {
    // Safety net: never wait for the account lists indefinitely.
    waits.push(Promise.race([scopeReady.promise, new Promise((r) => (timer = setTimeout(r, SCOPE_READY_TIMEOUT_MS)))]));
  }
  scopesOf(provider).forEach((s) => {
    if (pendingSwitch[s]) waits.push(pendingSwitch[s]);
  });
  if (waits.length === 0) return;
  try {
    await Promise.all(waits);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (signal?.aborted) throw abortError();
};

// Number of callers currently waiting on each query; the network request is cancelled only when the last one aborts.
const waitingCallers = new Map();

const awaitWithSignal = (queryKey, queryPromise, signal) => {
  const hash = JSON.stringify(queryKey);
  waitingCallers.set(hash, (waitingCallers.get(hash) || 0) + 1);
  let released = false;
  const release = () => {
    if (released) return waitingCallers.get(hash) || 0;
    released = true;
    const remaining = (waitingCallers.get(hash) || 1) - 1;
    if (remaining <= 0) waitingCallers.delete(hash);
    else waitingCallers.set(hash, remaining);
    return remaining;
  };

  if (!signal) return queryPromise.finally(release);

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      if (release() === 0) {
        // Nobody else is waiting for this query: stop the network request (nothing is cached for it).
        queryClient.cancelQueries({ queryKey, exact: true });
      }
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    queryPromise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        release();
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        release();
        reject(error);
      }
    );
  });
};

/**
 * Fetches an analytics resource through the shared cache.
 *
 * @param {"meta"|"shopify"|"attribution"} provider - Which active account(s) the response depends on
 * @param {string} path - Request path including its query string (the cache identity within the account scope)
 * @param {(signal: AbortSignal) => Promise<any>} requestFn - Performs the HTTP request with the given signal
 * @param {Object} [options]
 * @param {number} [options.staleTime] - How long a cached response is reused without a new request
 * @param {AbortSignal} [options.signal] - Caller's signal (page request / filter change / unmount)
 * @param {boolean} [options.fresh] - Ignore a cached response and request the server again (manual refresh)
 * @returns {Promise<any>}
 */
export const fetchCached = async (
  provider,
  path,
  requestFn,
  { staleTime = STALE_TIMES.standard, signal, fresh = false } = {}
) => {
  for (let attempt = 0; ; attempt += 1) {
    if (signal?.aborted) throw abortError();
    await waitForScope(provider, signal);

    const scope = scopeOf(provider);
    if (!scope) {
      // No known active account: do not cache (the response could belong to any account).
      return requestFn(signal);
    }

    const epoch = epochOf(provider);
    const queryKey = [provider, scope, path];
    const queryPromise = queryClient.fetchQuery({
      queryKey,
      queryFn: async ({ signal: querySignal }) => {
        const result = await requestFn(querySignal);
        // An account switch started while the request was in flight: the server may have answered for either
        // account. Fail instead of caching; callers re-request under the new account below.
        if (epochOf(provider) !== epoch) throw staleScopeError();
        return result;
      },
      staleTime: fresh ? 0 : staleTime,
    });

    try {
      return await awaitWithSignal(queryKey, queryPromise, signal);
    } catch (err) {
      if (signal?.aborted) throw abortError();
      const switched = epochOf(provider) !== epoch;
      const retryable = err?.name === "StaleAccountScopeError" || (isAbortError(err) && switched);
      if (retryable && attempt < MAX_SCOPE_RETRIES) continue;
      throw err;
    }
  }
};

/** Test helper: resets module state. */
export const __resetQueryCacheForTests = () => {
  queryClient.cancelQueries();
  queryClient.clear();
  accountScope.meta = null;
  accountScope.shopify = null;
  scopeEpoch.meta = 0;
  scopeEpoch.shopify = 0;
  pendingSwitch.meta = null;
  pendingSwitch.shopify = null;
  cacheOwner = null;
  waitingCallers.clear();
  scopeReady.resolve();
  scopeReady = createDeferred();
  scopeReadyMarked = false;
};
