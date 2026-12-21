import React, { useEffect, useRef } from "react";
import { useAccount } from "../../../context/AccountContext.jsx";
import { getErrorMessage } from "../../../utils/error.js";
import { RefreshCw } from "lucide-react";
import ViSelect from "../../../components/ui/vi-select.jsx";
import { buildAccountOptions } from "../../../utils/account-options.js";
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

  const handleSelectChange = async (selectedDomain) => {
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
      <span className="vi-toolbar" style={{ gap: 6 }}>
        <span className="vi-control-note" role="alert" title={error} style={{ color: "var(--vi-warning)" }}>
          Couldn't load stores
        </span>
        <button type="button" className="vi-btn vi-btn--secondary vi-btn--sm" onClick={() => refetchAccounts()}>
          <RefreshCw size={13} /> Retry
        </button>
      </span>
    );
  }

  if (loading || accounts.length === 0) {
    return null; // Don't render selector if loading or zero accounts
  }

  return (
    <ViSelect
      value={activeAccount}
      onChange={handleSelectChange}
      busy={switching}
      options={buildAccountOptions(accounts, {
        getValue: (acc) => acc.accountName,
        getLabel: (acc) => acc.shopName || acc.accountName,
        // Only when two stores share a name: the store address is what the merchant recognises.
        getDisambiguation: (acc) => (acc.shopName ? acc.accountName : undefined),
      })}
      lead={<img src={shopifyLogoImg} alt="" />}
      ariaLabel="Shopify store"
      title="Shopify store"
      placeholder="Choose store"
      menuMinWidth={240}
    />
  );
};

export default ShopifyAccountSwitcher;
