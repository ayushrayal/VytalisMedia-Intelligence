import { useCallback, useEffect, useRef } from "react";
import { getAccountScopeKey } from "../lib/query-client.js";

/**
 * Latest-request guard for analytics pages (Phase 2 - P2.5).
 *
 * `startRequest()` aborts the previous request started by the same component and returns a handle for the new one:
 * - `signal`        pass to the API call so an obsolete request is cancelled on the network (when nobody else needs it)
 * - `isCurrent()`   false once a newer request has started or the component has unmounted: ignore the result
 * - `needsLoader`   true when there is nothing valid to keep on screen (first load, or the active account changed since
 *                   the data on screen was loaded). Otherwise the previous data stays visible while the new filters load.
 * - `markLoaded()`  call after the new data has been stored in state
 *
 * @param {Array<"meta"|"shopify"|"attribution">} providers - Account scopes the page's data depends on
 */
export const useLatestRequest = (providers = []) => {
  const controllerRef = useRef(null);
  const loadedScopeRef = useRef(null);
  const providersKey = providers.join(",");

  useEffect(
    () => () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
    },
    []
  );

  return useCallback(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    const currentScopeKey = () =>
      providersKey
        .split(",")
        .filter(Boolean)
        .map((p) => getAccountScopeKey(p))
        .join(";");

    return {
      signal: controller.signal,
      isCurrent: () => controllerRef.current === controller && !controller.signal.aborted,
      needsLoader: loadedScopeRef.current === null || loadedScopeRef.current !== currentScopeKey(),
      markLoaded: () => {
        if (controllerRef.current === controller) loadedScopeRef.current = currentScopeKey();
      },
    };
  }, [providersKey]);
};

export default useLatestRequest;
