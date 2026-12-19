import React, { useEffect, useRef } from "react";
import { useAccount } from "../../../context/AccountContext.jsx";
import { getErrorMessage } from "../../../utils/error.js";
import { ChevronDown, RefreshCw } from "lucide-react";
import shopifyLogoImg from "../../../assets/shopify.png";

/**
 * Reusable Shopify Account Switcher Component for all Shopify Analytics pages.
 * Handles store selection, active account preference switching, and locked state signaling.
 */
export const ShopifyAccountSwitcher = ({ onAccountChanged, onAccountsLoaded }) => {
  const {
    shopifyAccounts: accounts,
    activeShopifyAccount: activeAccount,
    shopifyLoading: loading,
    shopifyError: error,
    switchingShopify: switching,
    switchShopifyAccount,
    refetchAccounts,
  } = useAccount();

  // Phase 5: when the account request failed, do not report "zero accounts" (pages would show the
  // "connect a store" locked state); the page loads its data with the server-side active store instead.
  useEffect(() => {
    if (!loading && !error && onAccountsLoaded) {
      onAccountsLoaded({ accounts, activeAccount });
    }
  }, [loading, error, accounts, activeAccount, onAccountsLoaded]);

  // Phase 1 - P0.6: refetch the page when the active store changes outside this switcher
  // (another tab or another member of the organisation, detected by AccountContext on tab focus).
  const previousActiveRef = useRef(activeAccount);
  const localSwitchRef = useRef(false);
  useEffect(() => {
    const previous = previousActiveRef.current;
    previousActiveRef.current = activeAccount;
    if (localSwitchRef.current) {
      localSwitchRef.current = false; // this switcher's own change: the page is refetched below
      return;
    }
    if (previous && activeAccount && previous !== activeAccount && onAccountChanged) {
      onAccountChanged(activeAccount);
    }
  }, [activeAccount, onAccountChanged]);

  const handleSelectChange = async (e) => {
    const selectedDomain = e.target.value;
    if (!selectedDomain || selectedDomain === activeAccount) return;

    try {
      localSwitchRef.current = true;
      const newActive = await switchShopifyAccount(selectedDomain);
      if (onAccountChanged && newActive) {
        onAccountChanged(newActive);
      }
    } catch (err) {
      localSwitchRef.current = false;
      alert(`Failed to switch active Shopify store: ${getErrorMessage(err)}`);
    }
  };

  if (!loading && error) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <span role="alert" title={error} style={{ fontSize: "12px", color: "#B45309", fontWeight: "600" }}>
          Couldn't load stores
        </span>
        <button
          onClick={() => refetchAccounts()}
          style={{
            background: "#FFFFFF",
            border: "1px solid #E5E7EB",
            borderRadius: "8px",
            height: "36px",
            padding: "0 10px",
            fontSize: "12px",
            color: "#0A84FF",
            fontWeight: "600",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
          }}
        >
          <RefreshCw size={13} />
          Retry
        </button>
      </div>
    );
  }

  if (loading || accounts.length === 0) {
    return null; // Don't render selector if loading or zero accounts
  }

  return (
    <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
      <select
        value={activeAccount}
        onChange={handleSelectChange}
        disabled={switching}
        aria-label="Select active Shopify store"
        style={{
          height: "36px",
          padding: "0 28px 0 32px",
          borderRadius: "8px",
          backgroundColor: "#FFFFFF",
          border: "1px solid #E5E7EB",
          color: "#0F172A",
          fontSize: "13px",
          fontWeight: "600",
          outline: "none",
          cursor: switching ? "wait" : "pointer",
          transition: "all 0.15s ease",
          boxShadow: "0 1px 2px rgba(15, 23, 42, 0.03)",
          appearance: "none",
          WebkitAppearance: "none",
          MozAppearance: "none",
          maxWidth: "240px",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {accounts.map((acc) => (
          <option key={acc.accountName} value={acc.accountName}>
            {acc.shopName || acc.accountName}
          </option>
        ))}
      </select>
      <img
        src={shopifyLogoImg}
        alt="Shopify"
        style={{
          position: "absolute",
          left: "9px",
          width: "18px",
          height: "18px",
          objectFit: "contain",
          borderRadius: "3px",
          pointerEvents: "none",
        }}
      />
      <ChevronDown size={14} style={{ position: "absolute", right: "8px", color: "#64748B", pointerEvents: "none" }} />
    </div>
  );
};

export default ShopifyAccountSwitcher;
