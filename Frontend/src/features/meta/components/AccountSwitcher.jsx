import React, { useEffect, useRef } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useAccount } from "../../../context/AccountContext.jsx";
import { getErrorMessage } from "../../../utils/error.js";
import { Link2, RefreshCw } from "lucide-react";
import ViSelect from "../../../components/ui/vi-select.jsx";
import { buildAccountOptions, metaAccountEnding } from "../../../utils/account-options.js";
import metaLogoImg from "../../../assets/mobile.png";

/**
 * Meta Feature AccountSwitcher component.
 * Height: 36px, Radius: 8px, Surface: #FFFFFF, Border: #E5E7EB.
 * Displays Meta connected account selector with Meta logo badge and active status.
 */
export const AccountSwitcher = ({ onAccountSwitched }) => {
  const navigate = useNavigate();
  const outletContext = useOutletContext() || {};
  const isMember = outletContext.user?.role === "member";

  const {
    metaAccounts: accounts,
    activeMetaAccount: activeAccount,
    metaLoading: loading,
    metaError: error,
    switchingMeta: switching,
    switchMetaAccount,
    refetchAccounts,
  } = useAccount();

  // Phase 1 - P0.6: if the active account changes outside this switcher (another tab or another member of the
  // organisation, detected by AccountContext on tab focus), let the page refetch so it never shows the
  // previous account's data under the new account's name.
  const previousActiveRef = useRef(activeAccount);
  const localSwitchRef = useRef(false);
  useEffect(() => {
    const previous = previousActiveRef.current;
    previousActiveRef.current = activeAccount;
    if (localSwitchRef.current) {
      localSwitchRef.current = false; // this switcher's own change: the page is refetched below
      return;
    }
    if (previous && activeAccount && previous !== activeAccount && onAccountSwitched) {
      onAccountSwitched(activeAccount);
    }
  }, [activeAccount, onAccountSwitched]);

  const handleSelectAccount = async (targetAccountId) => {
    if (!targetAccountId || targetAccountId === activeAccount) return;

    try {
      localSwitchRef.current = true;
      const newActive = await switchMetaAccount(targetAccountId);
      if (onAccountSwitched && newActive) {
        onAccountSwitched(newActive);
      }
    } catch (err) {
      localSwitchRef.current = false;
      alert(`Account switch failed: ${getErrorMessage(err)}`);
    }
  };

  if (loading) {
    return (
      <span className="vi-control vi-control--plain vi-muted" aria-busy="true">
        <span className="vi-spinner" style={{ width: 12, height: 12 }} aria-hidden="true" /> Loading accounts…
      </span>
    );
  }

  // Phase 5: a failed account request is not the same as having no accounts (do not prompt to reconnect).
  if (error) {
    return (
      <span className="vi-toolbar" style={{ gap: 6 }}>
        <span className="vi-control-note" role="alert" title={error} style={{ color: "var(--vi-warning)" }}>
          Couldn't load accounts
        </span>
        <button type="button" className="vi-btn vi-btn--secondary vi-btn--sm" onClick={() => refetchAccounts()}>
          <RefreshCw size={13} /> Retry
        </button>
      </span>
    );
  }

  if (accounts.length === 0) {
    return (
      <span className="vi-toolbar" style={{ gap: 6 }}>
        <span className="vi-badge">
          <img src={metaLogoImg} alt="" width={14} height={14} /> {isMember ? "No Meta account connected" : "No Meta account"}
        </span>
        {!isMember && (
          <button type="button" className="vi-btn vi-btn--secondary vi-btn--sm" onClick={() => navigate("/settings/accounts")}>
            <Link2 size={13} /> Connect
          </button>
        )}
      </span>
    );
  }

  return (
    <span className="vi-toolbar" style={{ gap: 6 }}>
      <ViSelect
        value={activeAccount || ""}
        onChange={handleSelectAccount}
        busy={switching}
        options={buildAccountOptions(accounts, {
          getValue: (acc) => acc.accountId,
          getLabel: (acc) => acc.accountName || "Meta ad account",
          getDisambiguation: (acc) => metaAccountEnding(acc.accountId),
        })}
        lead={<img src={metaLogoImg} alt="" />}
        ariaLabel="Meta ad account"
        title="Meta ad account"
        placeholder="Choose account"
        menuMinWidth={240}
      />
      {switching && (
        <span className="vi-control-note vi-hide-sm" style={{ color: "var(--vi-blue)" }}>
          <span className="vi-spinner" style={{ width: 12, height: 12 }} aria-hidden="true" /> Switching…
        </span>
      )}
    </span>
  );
};

export default AccountSwitcher;
