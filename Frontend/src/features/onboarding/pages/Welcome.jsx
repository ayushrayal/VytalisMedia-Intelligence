import React, { useState } from "react";
import { addMetaAccount } from "../../meta/services/meta.api.js";
import AppLogo from "../../../components/shared/AppLogo.jsx";
import Input from "../../../components/ui/Input.jsx";
import Button from "../../../components/ui/Button.jsx";
import { getErrorMessage } from "../../../utils/error.js";
import metaLogoImg from "../../../assets/mobile.png";

export const Welcome = ({ onOnboarded }) => {
  const [accountId, setAccountId] = useState("");
  const [accountName, setAccountName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!accountId.trim() || !accountName.trim()) {
      setError("Please fill in both Meta Account ID and Account Display Name.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      await addMetaAccount({
        accountId: accountId.trim(),
        accountName: accountName.trim(),
      });

      if (onOnboarded) {
        onOnboarded();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "var(--vi-canvas)" }}>
      <div className="vi-card" style={{ width: "100%", maxWidth: 460, padding: "32px 28px", borderRadius: "var(--vi-r-xl)" }}>
        <AppLogo size="lg" />
        <div style={{ margin: "28px 0 22px" }}>
          <span className="vi-badge vi-badge--info" style={{ marginBottom: 12 }}>
            <img src={metaLogoImg} alt="" width={14} height={14} /> Step 1 of 1
          </span>
          <h1 className="vi-auth__title" style={{ marginTop: 10 }}>Connect your Meta ad account</h1>
          <p className="vi-auth__subtitle" style={{ marginBottom: 0 }}>
            Add your first ad account to start seeing campaign, ad set and creative performance. You can add more later under Integrations.
          </p>
        </div>

        {error && (
          <div className="vi-alert vi-alert--error" role="alert" style={{ marginBottom: 16 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="vi-auth__form">
          <Input label="Display name" placeholder="e.g. Brand main account" value={accountName} onChange={(e) => setAccountName(e.target.value)} required />
          <Input
            label="Ad account ID"
            placeholder="e.g. 1010101010101010"
            inputMode="numeric"
            hint="Find it in Meta Ads Manager next to the account name."
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            required
          />
          <Button type="submit" size="lg" block isLoading={loading} style={{ marginTop: 6 }}>
            {loading ? "Connecting…" : "Connect and continue"}
          </Button>
        </form>
      </div>
    </div>
  );
};

export default Welcome;
