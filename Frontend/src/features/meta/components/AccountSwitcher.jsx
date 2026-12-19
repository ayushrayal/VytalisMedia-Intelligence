import React, { useEffect, useRef } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useAccount } from "../../../context/AccountContext.jsx";
import { getErrorMessage } from "../../../utils/error.js";
import { Link2, RefreshCw, ChevronDown } from "lucide-react";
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

  const handleSelectAccount = async (e) => {
    const targetAccountId = e.target.value;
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
      <div style={{ height: "36px", display: "flex", alignItems: "center", padding: "0 10px", color: "#94A3B8", fontSize: "12px" }}>
        Loading accounts...
      </div>
    );
  }

  // Phase 5: a failed account request is not the same as having no accounts (do not prompt to reconnect).
  if (error) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <span role="alert" title={error} style={{ fontSize: "12px", color: "#B45309", fontWeight: "600" }}>
          Couldn't load accounts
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

  if (accounts.length === 0) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <span style={{ fontSize: "12px", color: isMember ? "#64748B" : "#DC2626", fontWeight: "600" }}>
          {isMember ? "No Meta Account Connected" : "No Connected Accounts"}
        </span>
        {!isMember && (
          <button
            onClick={() => navigate("/settings/accounts")}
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
            <Link2 size={13} />
            Connect Account
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
      <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
        <select
          value={activeAccount || ""}
          onChange={handleSelectAccount}
          disabled={switching}
          aria-label="Select Meta Account"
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
            <option key={acc.accountId} value={acc.accountId}>
              {acc.accountName}
            </option>
          ))}
        </select>
        <img
          src={metaLogoImg}
          alt="Meta"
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

      {switching && (
        <span style={{ fontSize: "11px", color: "#0A84FF", fontWeight: "600", display: "inline-flex", alignItems: "center", gap: "4px" }}>
          <RefreshCw size={12} className="spin" style={{ animation: "spin 1s linear infinite" }} />
          Switching...
        </span>
      )}
    </div>
  );
};

export default AccountSwitcher;
