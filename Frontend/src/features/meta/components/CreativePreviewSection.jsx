import React from "react";
import { Video, Image as ImageIcon, Play, ExternalLink } from "lucide-react";
import { isCreativeVideo } from "./CreativeCard.jsx";

/**
 * CreativePreviewSection component for Creative Preview tab.
 * Renders thumbnail_url / image_url as the primary visual preview poster.
 * Overlays a centered play icon for video creatives.
 * Renders platform-specific links (Facebook, Instagram, Destination URL) below preview.
 */
export const CreativePreviewSection = ({ creative }) => {
  if (!creative) return null;

  const isVideo = isCreativeVideo(creative);

  const fbUrl = creative.facebook_permalink_url;
  const igUrl = creative.instagram_permalink_url;
  const rawWebUrl = creative.website_url || creative.link_url || creative.destination_url || creative.call_to_action_url || creative.url;

  const isValidUrl = (url) => {
    if (!url || typeof url !== "string") return false;
    const str = url.trim();
    return str !== "" && str !== "null" && str !== "undefined" && (str.startsWith("http://") || str.startsWith("https://") || str.startsWith("fb://") || str.startsWith("instagram://"));
  };

  const validFb = isValidUrl(fbUrl) ? fbUrl.trim() : null;
  const validIg = isValidUrl(igUrl) ? igUrl.trim() : null;
  const validWeb = isValidUrl(rawWebUrl) ? rawWebUrl.trim() : null;

  const hasAnyLink = Boolean(validFb || validIg || validWeb);

  const imageUrl = creative.image_url;
  const thumbnailUrl = creative.thumbnail_url;
  const displayImage = imageUrl || thumbnailUrl;

  return (
    <section className="vi-group">
      <h3 className="vi-group__title">Preview</h3>
      <div className="vi-preview">
        <div className="vi-preview__stage">
          {displayImage ? (
            <>
              <img
                src={displayImage}
                alt={creative.ad_name || "Creative preview"}
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              {isVideo && (
                <span className="vi-creative__play vi-preview__play" aria-hidden="true">
                  <Play size={22} fill="currentColor" style={{ marginLeft: 3 }} />
                </span>
              )}
            </>
          ) : (
            <div className="vi-creative__media-fallback" style={{ color: "rgba(255,255,255,0.7)" }}>
              <ImageIcon size={28} strokeWidth={1.5} />
              No preview available
            </div>
          )}
          <span className="vi-glass" style={{ position: "absolute", top: 12, left: 12 }}>
            {isVideo ? <Video size={12} /> : <ImageIcon size={12} />}
            {isVideo ? "Video" : "Image"}
          </span>
        </div>
        {hasAnyLink && (
          <div className="vi-preview__links">
            {validFb && (
              <a href={validFb} target="_blank" rel="noopener noreferrer" className="vi-btn vi-btn--primary vi-btn--sm">
                View on Facebook <ExternalLink size={13} />
              </a>
            )}
            {validIg && (
              <a href={validIg} target="_blank" rel="noopener noreferrer" className="vi-btn vi-btn--secondary vi-btn--sm">
                View on Instagram <ExternalLink size={13} />
              </a>
            )}
            {validWeb && (
              <a href={validWeb} target="_blank" rel="noopener noreferrer" className="vi-btn vi-btn--ghost vi-btn--sm">
                Landing page <ExternalLink size={13} />
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export default CreativePreviewSection;
