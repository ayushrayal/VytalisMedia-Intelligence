import React from "react";
import { ExternalLink, Link2 } from "lucide-react";

/**
 * Checks if a creative has valid external/destination links.
 */
export const hasValidCreativeLinks = (creative) => {
  if (!creative) return false;

  const isValidUrl = (url) => {
    if (!url || typeof url !== "string") return false;
    const str = url.trim();
    if (str === "" || str === "null" || str === "undefined") return false;
    return str.startsWith("http://") || str.startsWith("https://") || str.startsWith("fb://") || str.startsWith("instagram://");
  };

  return Boolean(
    isValidUrl(creative.facebook_permalink_url) ||
    isValidUrl(creative.instagram_permalink_url) ||
    isValidUrl(creative.website_url) ||
    isValidUrl(creative.link_url) ||
    isValidUrl(creative.destination_url) ||
    isValidUrl(creative.call_to_action_url) ||
    isValidUrl(creative.url)
  );
};

export const CreativeLinksSection = ({ creative }) => {
  if (!creative) return null;

  const isValidUrl = (url) => {
    if (!url || typeof url !== "string") return false;
    const str = url.trim();
    if (str === "" || str === "null" || str === "undefined") return false;
    return str.startsWith("http://") || str.startsWith("https://") || str.startsWith("fb://") || str.startsWith("instagram://");
  };

  const fbUrl = isValidUrl(creative.facebook_permalink_url) ? creative.facebook_permalink_url.trim() : null;
  const igUrl = isValidUrl(creative.instagram_permalink_url) ? creative.instagram_permalink_url.trim() : null;
  
  const rawWebUrl = creative.website_url || creative.link_url || creative.destination_url || creative.call_to_action_url || creative.url;
  const webUrl = isValidUrl(rawWebUrl) ? rawWebUrl.trim() : null;

  if (!fbUrl && !igUrl && !webUrl) return null;

  const links = [
    fbUrl && { label: "Facebook post", url: fbUrl },
    igUrl && { label: "Instagram post", url: igUrl },
    webUrl && { label: "Landing page", url: webUrl },
  ].filter(Boolean);

  return (
    <section className="vi-group">
      <h3 className="vi-group__title">Links</h3>
      <div className="vi-list">
        {links.map((l) => (
          <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer" className="vi-list__row vi-list__row--link">
            <span className="vi-list__icon">
              <Link2 size={16} />
            </span>
            <span className="vi-list__text">
              <span className="vi-list__title">{l.label}</span>
              <span className="vi-list__desc vi-truncate">{l.url}</span>
            </span>
            <ExternalLink size={15} style={{ color: "var(--vi-text-3)", flexShrink: 0 }} />
          </a>
        ))}
      </div>
    </section>
  );
};

export default CreativeLinksSection;
