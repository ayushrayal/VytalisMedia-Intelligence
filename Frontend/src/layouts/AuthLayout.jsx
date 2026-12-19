import React from "react";
import { Target } from "lucide-react";
import AppLogo from "../components/shared/AppLogo.jsx";
import metaLogoImg from "../assets/mobile.png";
import shopifyLogoImg from "../assets/shopify.png";

/**
 * Sign-in / sign-up layout: brand panel on large screens, the form on the right (form only on small screens).
 */
export const AuthLayout = ({ children }) => (
  <div className="vi-auth">
    <aside className="vi-auth__brand" aria-hidden="true">
      <AppLogo size="lg" tone="light" />
      <div>
        <h2 className="vi-auth__headline">Your Meta Ads and Shopify numbers, in one calm place.</h2>
        <p className="vi-auth__lede">Spend, sales, orders and attribution for every account you manage — accurate, fast and easy to read.</p>
        <div className="vi-auth__points">
          <div className="vi-auth__point">
            <span className="vi-auth__point-icon"><img src={metaLogoImg} alt="" /></span>
            Campaign, ad set and creative performance
          </div>
          <div className="vi-auth__point">
            <span className="vi-auth__point-icon"><img src={shopifyLogoImg} alt="" /></span>
            Sales, orders, products and customers
          </div>
          <div className="vi-auth__point">
            <span className="vi-auth__point-icon"><Target size={17} color="#0a84ff" /></span>
            Revenue attribution by channel
          </div>
        </div>
      </div>
      <div className="vi-auth__foot">© {new Date().getFullYear()} Vytalis Media</div>
    </aside>
    <main className="vi-auth__panel">
      <div className="vi-auth__form-wrap">
        <div className="vi-auth__logo-mobile">
          <AppLogo size="lg" />
        </div>
        {children}
      </div>
    </main>
  </div>
);

export default AuthLayout;
