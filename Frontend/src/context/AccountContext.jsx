import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { getMetaAccounts, setActiveMetaAccount as apiSetActiveMetaAccount } from "../features/meta/services/meta.api.js";
import { http, invalidateAccountScopedRequests } from "../lib/http.js";
import {
  beginAccountSwitch,
  markAccountScopeReady,
  setActiveAccountScope,
  setCacheOwner,
} from "../lib/query-client.js";

// Minimum time between background re-validations of the server-side active accounts (tab focus).
const REVALIDATE_INTERVAL_MS = 30 * 1000;
import { getErrorMessage } from "../utils/error.js";

const AccountContext = createContext(null);

/**
 * AccountProvider Component.
 * Global React Context Provider for Meta and Shopify accounts.
 * Lives above all page routes and remains mounted continuously during SPA navigation.
 * Fetches accounts ONCE on app initialization / login.
 */
export const AccountProvider = ({ children, user }) => {
  // Meta Accounts State
  const [metaAccounts, setMetaAccounts] = useState([]);
  const [activeMetaAccount, setActiveMetaAccount] = useState(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState(null);

  // Shopify Accounts State
  const [shopifyAccounts, setShopifyAccounts] = useState([]);
  const [activeShopifyAccount, setActiveShopifyAccount] = useState("");
  const [shopifyLoading, setShopifyLoading] = useState(true);
  const [shopifyError, setShopifyError] = useState(null);

  // Switching States
  const [switchingMeta, setSwitchingMeta] = useState(false);
  const [switchingShopify, setSwitchingShopify] = useState(false);

  // Phase 2 - P2.1: keep the analytics query cache scoped to this user and to the active accounts.
  // Done during render (both calls are idempotent) so pages rendered below see the scope before their effects run.
  setCacheOwner(user?._id || null);
  setActiveAccountScope({ meta: activeMetaAccount, shopify: activeShopifyAccount });

  // Fetches both Meta and Shopify accounts once concurrently
  const fetchAllAccounts = useCallback(async () => {
    try {
      setMetaLoading(true);
      setShopifyLoading(true);
      setMetaError(null);
      setShopifyError(null);

      const [metaRes, shopifyRes] = await Promise.allSettled([
        getMetaAccounts(),
        http.get("/shopify/accounts"),
      ]);

      if (metaRes.status === "fulfilled" && metaRes.value?.data) {
        setMetaAccounts(metaRes.value.data.accounts || []);
        setActiveMetaAccount(metaRes.value.data.activeMetaAccount || null);
      } else if (metaRes.status === "rejected") {
        setMetaError(getErrorMessage(metaRes.reason));
      }

      if (shopifyRes.status === "fulfilled" && shopifyRes.value?.data) {
        const accList = shopifyRes.value.data.accounts || [];
        const active = shopifyRes.value.data.activeShopifyAccount || (accList.length > 0 ? accList[0].accountName : "");
        setShopifyAccounts(accList);
        setActiveShopifyAccount(active);
      } else if (shopifyRes.status === "rejected") {
        setShopifyError(getErrorMessage(shopifyRes.reason));
      }
    } finally {
      setMetaLoading(false);
      setShopifyLoading(false);
      markAccountScopeReady();
    }
  }, []);

  // Fetch accounts when authenticated user ID changes
  useEffect(() => {
    if (user) {
      fetchAllAccounts();
    }
  }, [user?._id, fetchAllAccounts]);

  // Phase 1 - P0.6: the active account is stored server-side for the whole organisation, so another member,
  // admin or browser tab can change it. Re-validate silently when this tab regains focus; if the server's
  // active account differs, update the switchers (which make their page refetch) and re-scope in-flight requests.
  const activeMetaRef = useRef(activeMetaAccount);
  const activeShopifyRef = useRef(activeShopifyAccount);
  const lastValidatedAtRef = useRef(0);
  useEffect(() => {
    activeMetaRef.current = activeMetaAccount;
  }, [activeMetaAccount]);
  useEffect(() => {
    activeShopifyRef.current = activeShopifyAccount;
  }, [activeShopifyAccount]);

  const revalidateActiveAccounts = useCallback(async () => {
    const now = Date.now();
    if (now - lastValidatedAtRef.current < REVALIDATE_INTERVAL_MS) return;
    lastValidatedAtRef.current = now;

    const [metaRes, shopifyRes] = await Promise.allSettled([
      getMetaAccounts(),
      http.get("/shopify/accounts"),
    ]);

    let changed = false;

    if (metaRes.status === "fulfilled" && metaRes.value?.data) {
      const serverActive = metaRes.value.data.activeMetaAccount || null;
      setMetaAccounts(metaRes.value.data.accounts || []);
      if (serverActive !== activeMetaRef.current) {
        changed = true;
        setActiveMetaAccount(serverActive);
      }
    }

    if (shopifyRes.status === "fulfilled" && shopifyRes.value?.data) {
      const accList = shopifyRes.value.data.accounts || [];
      const serverActive = shopifyRes.value.data.activeShopifyAccount || (accList.length > 0 ? accList[0].accountName : "");
      setShopifyAccounts(accList);
      if (serverActive !== activeShopifyRef.current) {
        changed = true;
        setActiveShopifyAccount(serverActive);
      }
    }

    if (changed) {
      invalidateAccountScopedRequests();
    }
  }, []);

  const currentUserId = user?._id;
  useEffect(() => {
    if (!currentUserId || typeof window === "undefined") return undefined;
    lastValidatedAtRef.current = Date.now(); // the initial fetch counts as a validation

    const handleVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      revalidateActiveAccounts().catch(() => {});
    };

    window.addEventListener("focus", handleVisible);
    document.addEventListener("visibilitychange", handleVisible);
    return () => {
      window.removeEventListener("focus", handleVisible);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [currentUserId, revalidateActiveAccounts]);

  // Switch Active Meta Account
  const switchMetaAccount = useCallback(async (targetAccountId) => {
    if (!targetAccountId || targetAccountId === activeMetaAccount) return activeMetaAccount;
    // Meta analytics requests wait until the switch completes; in-flight ones are cancelled and re-requested.
    const cacheSwitch = beginAccountSwitch("meta");
    try {
      setSwitchingMeta(true);
      const res = await apiSetActiveMetaAccount(targetAccountId);
      if (res.data) {
        const newActive = res.data.activeMetaAccount;
        // Requests still in flight were started for the previous account: re-scope them before updating state.
        invalidateAccountScopedRequests();
        cacheSwitch.finish(newActive);
        lastValidatedAtRef.current = Date.now();
        setActiveMetaAccount(newActive);
        return newActive;
      }
    } catch (err) {
      throw err;
    } finally {
      cacheSwitch.fail(); // no-op when the switch already finished
      setSwitchingMeta(false);
    }
  }, [activeMetaAccount]);

  // Switch Active Shopify Account
  const switchShopifyAccount = useCallback(async (selectedDomain) => {
    if (!selectedDomain || selectedDomain === activeShopifyAccount) return activeShopifyAccount;
    // Shopify and attribution requests wait until the switch completes; in-flight ones are cancelled and re-requested.
    const cacheSwitch = beginAccountSwitch("shopify");
    try {
      setSwitchingShopify(true);
      await http.patch("/shopify/accounts/active", { accountName: selectedDomain });
      // Requests still in flight were started for the previous store: re-scope them before updating state.
      invalidateAccountScopedRequests();
      cacheSwitch.finish(selectedDomain);
      lastValidatedAtRef.current = Date.now();
      setActiveShopifyAccount(selectedDomain);
      return selectedDomain;
    } catch (err) {
      throw err;
    } finally {
      cacheSwitch.fail(); // no-op when the switch already finished
      setSwitchingShopify(false);
    }
  }, [activeShopifyAccount]);

  const value = {
    // Meta Context
    metaAccounts,
    activeMetaAccount,
    metaLoading,
    metaError,
    switchingMeta,
    switchMetaAccount,

    // Shopify Context
    shopifyAccounts,
    activeShopifyAccount,
    shopifyLoading,
    shopifyError,
    switchingShopify,
    switchShopifyAccount,

    // Global Refetch Method
    refetchAccounts: fetchAllAccounts,
  };

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
};

/**
 * Custom Hook to consume AccountContext safely across the application.
 */
export const useAccount = () => {
  const context = useContext(AccountContext);
  if (!context) {
    return {
      metaAccounts: [],
      activeMetaAccount: null,
      metaLoading: false,
      metaError: null,
      switchingMeta: false,
      switchMetaAccount: async () => {},
      shopifyAccounts: [],
      activeShopifyAccount: "",
      shopifyLoading: false,
      shopifyError: null,
      switchingShopify: false,
      switchShopifyAccount: async () => {},
      refetchAccounts: async () => {},
    };
  }
  return context;
};
