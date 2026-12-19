import React from "react";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import { GoogleIcon } from "../../../components/shared/brand-icons.jsx";

export const GoogleIntegration = () => {
  return (
    <div className="vi-page">
      <PageHeader title="Google Ads" subtitle="Connect Google Ads to bring search and display performance into Vytalis." />
      <div className="vi-state" style={{ maxWidth: 560, margin: "8px auto 0", width: "100%" }}>
        <span className="vi-acct__logo" style={{ width: 56, height: 56, borderRadius: 16 }}>
          <GoogleIcon size={26} />
        </span>
        <p className="vi-state__title">Google Ads is coming soon</p>
        <p className="vi-state__text">You'll be able to connect a Google Ads manager account and see its campaigns next to Meta and Shopify.</p>
        <span className="vi-badge vi-badge--info" style={{ marginTop: 4 }}>
          Coming soon
        </span>
      </div>
    </div>
  );
};

export default GoogleIntegration;
