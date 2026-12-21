import React from "react";
import metaLogoImg from "../../assets/mobile.png";
import shopifyLogoImg from "../../assets/shopify.png";

/**
 * Provider marks used in navigation, filters and section headings.
 *
 * The Meta and Shopify assets are single-colour (black on transparent) PNGs. They are painted through a CSS mask
 * filled with `currentColor`, so the original logo shape is kept exactly (no filter, no redraw) while the colour
 * follows the surrounding text: dark when inactive, white on the active (dark) tab, blue in the active sidebar item.
 * Pass `color` to force a colour (e.g. "#000" for the original black mark).
 */
const BrandMark = ({ src, size, color, className = "", title }) => (
  <span
    className={`vi-brand-mark ${className}`.trim()}
    role={title ? "img" : undefined}
    aria-label={title}
    aria-hidden={title ? undefined : true}
    style={{
      width: size,
      height: size,
      color,
      WebkitMaskImage: `url("${src}")`,
      maskImage: `url("${src}")`,
    }}
  />
);

export const MetaIcon = ({ size = 18, color, className, title }) => (
  <BrandMark src={metaLogoImg} size={size} color={color} className={className} title={title} />
);
export const ShopifyIcon = ({ size = 18, color, className, title }) => (
  <BrandMark src={shopifyLogoImg} size={size} color={color} className={className} title={title} />
);
export const GoogleIcon = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.19 3.31v2.77h3.55c2.08-1.92 3.28-4.74 3.28-8.09Z" fill="#4285F4" />
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.55-2.77c-.98.66-2.24 1.06-3.73 1.06-2.87 0-5.3-1.94-6.17-4.55H2.18v2.83A11 11 0 0 0 12 23Z" fill="#34A853" />
    <path d="M5.83 14.08a6.6 6.6 0 0 1 0-4.16V7.09H2.18a11 11 0 0 0 0 9.82l3.65-2.83Z" fill="#FBBC05" />
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.6 10.6 0 0 0 12 1 11 11 0 0 0 2.18 7.09l3.65 2.83C6.7 7.31 9.13 5.38 12 5.38Z" fill="#EA4335" />
  </svg>
);
