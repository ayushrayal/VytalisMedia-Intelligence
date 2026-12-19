import React from "react";
import StatusBadge from "./StatusBadge.jsx";
import {
  ALL_CREATIVE_KPIS_MAP,
  DEFAULT_CREATIVE_CARD_PREFERENCES,
  formatKpiDisplayValue,
} from "../config/creativeKpis.config.js";
import { getActionValue } from "../utils/actionParser.js";
import { Clock, ArrowRight, Video, Image as ImageIcon, Play, ExternalLink, Megaphone } from "lucide-react";

/**
 * Helper to accurately detect whether a creative object is a video or an image.
 * Uses explicit media_type, video_id (top-level or nested in object_story_spec), video_url, or spec structure.
 */
export const isCreativeVideo = (row) => {
  if (!row) return false;

  // 1. Explicit type/media_type field if provided by API/adapter
  const typeStr = String(row.media_type || row.creative_type || row.type || "").toUpperCase();
  if (typeStr === "VIDEO" || typeStr === "VIDEO_INLINE") return true;
  if (typeStr === "IMAGE" || typeStr === "PHOTO" || typeStr === "STATIC") return false;

  // 2. Top-level video_id metadata
  const vId = row.video_id || row.videoId;
  if (
    vId !== null &&
    vId !== undefined &&
    String(vId).trim() !== "" &&
    String(vId) !== "null" &&
    String(vId) !== "undefined" &&
    String(vId) !== "0"
  ) {
    return true;
  }

  // 3. Nested video_id in object_story_spec.video_data.video_id
  const spec = row.object_story_spec;
  if (spec) {
    if (typeof spec === "object") {
      const specVideoId = spec.video_data?.video_id || spec.video_id;
      if (
        specVideoId !== null &&
        specVideoId !== undefined &&
        String(specVideoId).trim() !== "" &&
        String(specVideoId) !== "null" &&
        String(specVideoId) !== "undefined" &&
        String(specVideoId) !== "0"
      ) {
        return true;
      }
    } else if (typeof spec === "string") {
      if (spec.includes('"video_data"') || spec.includes('"video_id"')) {
        return true;
      }
    }
  }

  // 4. Presence of video_url
  const vUrl = row.video_url || row.videoUrl;
  if (vUrl !== null && vUrl !== undefined && String(vUrl).trim() !== "" && String(vUrl) !== "null" && String(vUrl) !== "undefined") {
    return true;
  }

  // 5. Explicit title/name keywords
  const nameStr = String(row.ad_name || row.creative_name || row.name || "").toLowerCase();
  if (nameStr.includes("static") || nameStr.includes("image") || nameStr.includes("photo") || nameStr.includes("banner")) {
    return false;
  }

  if (
    nameStr.includes("video") ||
    nameStr.includes(".mp4") ||
    nameStr.includes("reels") ||
    nameStr.includes("reel") ||
    nameStr.includes("short")
  ) {
    return true;
  }

  return false;
};

export const getCreativeType = (creative) => {
  return isCreativeVideo(creative) ? "Video Creative" : "Image Creative";
};

export const getHookRate = (creative) => {
  if (!creative) return null;
  if (creative.hook_rate !== undefined && creative.hook_rate !== null) {
    const num = Number(creative.hook_rate);
    return isNaN(num) ? null : num;
  }
  const v3sec = getActionValue(
    creative.actions_video_view ?? creative.video_3_sec_watched_actions ?? creative.video_3_sec_views
  );
  const imp = getActionValue(creative.impressions);
  if (v3sec > 0 && imp > 0) {
    return (v3sec / imp) * 100;
  }
  return null;
};

export const getHoldRate = (creative) => {
  if (!creative) return null;
  if (creative.hold_rate !== undefined && creative.hold_rate !== null) {
    const num = Number(creative.hold_rate);
    return isNaN(num) ? null : num;
  }
  const v3sec = getActionValue(
    creative.actions_video_view ?? creative.video_3_sec_watched_actions ?? creative.video_3_sec_views
  );
  const thruplay = getActionValue(
    creative.video_thruplay_watched_actions_video_view ?? creative.video_thruplay_watched_actions ?? creative.thruplay
  );

  if (thruplay > 0 && v3sec > 0) {
    return (thruplay / v3sec) * 100;
  }
  return null;
};

const isValidUrl = (url) => {
  if (!url || typeof url !== "string") return false;
  const str = url.trim();
  return str !== "" && str !== "null" && str !== "undefined" && (str.startsWith("http://") || str.startsWith("https://") || str.startsWith("fb://") || str.startsWith("instagram://"));
};

/**
 * CreativeCard Component.
 */
export const CreativeCard = ({ creative, onClick, preferences, variant = "default" }) => {
  if (!creative) return null;

  const isVideo = isCreativeVideo(creative);
  const imageUrl = creative.thumbnail_url || creative.image_url;
  const adTitle = creative.ad_name || creative.creative_name || creative.name || "Unnamed Creative";
  const campaignName = creative.campaign || creative.campaign_name || "Campaign";

  const rawStatus =
    creative.effective_status || creative.ad_status || creative.status || "ACTIVE";

  const currency = creative.currency || "INR";

  // Selected KPI definitions
  const activePrimaryKeys = preferences?.primaryMetrics && preferences.primaryMetrics.length > 0
    ? preferences.primaryMetrics
    : DEFAULT_CREATIVE_CARD_PREFERENCES.primaryMetrics;

  const activeVideoKeys = preferences?.videoMetrics && preferences.videoMetrics.length > 0
    ? preferences.videoMetrics
    : DEFAULT_CREATIVE_CARD_PREFERENCES.videoMetrics;

  const primaryKpiDefs = activePrimaryKeys
    .map((key) => ALL_CREATIVE_KPIS_MAP[key])
    .filter(Boolean);

  const videoKpiDefs = activeVideoKeys
    .map((key) => ALL_CREATIVE_KPIS_MAP[key])
    .filter(Boolean);

  const showFbPref = preferences?.showFacebookLink !== undefined ? Boolean(preferences.showFacebookLink) : DEFAULT_CREATIVE_CARD_PREFERENCES.showFacebookLink;
  const showIgPref = preferences?.showInstagramLink !== undefined ? Boolean(preferences.showInstagramLink) : DEFAULT_CREATIVE_CARD_PREFERENCES.showInstagramLink;
  const showHookHoldPref = preferences?.showHookHoldRates !== undefined ? Boolean(preferences.showHookHoldRates) : DEFAULT_CREATIVE_CARD_PREFERENCES.showHookHoldRates;

  const fbUrl = showFbPref && isValidUrl(creative.facebook_permalink_url) ? creative.facebook_permalink_url.trim() : null;
  const igUrl = showIgPref && isValidUrl(creative.instagram_permalink_url) ? creative.instagram_permalink_url.trim() : null;

  const dateLabel = creative.date ? (creative.date.includes("–") || creative.date.includes("- ") ? creative.date : `Updated ${creative.date}`) : "";
  const n = primaryKpiDefs.length;
  const metricCols = n <= 1 ? 1 : n % 3 === 0 ? 3 : 2;

  const handleKey = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick?.();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKey}
      aria-label={`${adTitle}, open details`}
      className={`vi-creative${variant === "winning" ? " vi-creative--winning" : ""}${variant === "poor" ? " vi-creative--poor" : ""}`}
    >
      <div className="vi-creative__media">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : (
          <div className="vi-creative__media-fallback">
            <ImageIcon size={22} />
            <span>No preview</span>
          </div>
        )}
        <span className="vi-creative__shade" aria-hidden="true" />
        <div className="vi-creative__tags">
          <span className="vi-glass">
            {isVideo ? <Video size={12} /> : <ImageIcon size={12} />}
            {isVideo ? "Video" : "Image"}
          </span>
          <StatusBadge status={rawStatus} glass />
        </div>
        {isVideo && (
          <span className="vi-creative__play" aria-hidden="true">
            <Play size={17} fill="currentColor" style={{ marginLeft: 2 }} />
          </span>
        )}
      </div>

      <div className="vi-creative__body">
        <div>
          <h3 className="vi-creative__title" title={adTitle}>
            {adTitle}
          </h3>
          <div className="vi-creative__campaign" title={`Campaign: ${campaignName}`} style={{ marginTop: 4 }}>
            <Megaphone size={12} style={{ flexShrink: 0 }} />
            <span>{campaignName}</span>
          </div>
        </div>

        {primaryKpiDefs.length > 0 && (
          <div className="vi-creative__metrics" style={{ "--vi-cols": metricCols }}>
            {primaryKpiDefs.map((kpiDef) => (
              <div key={kpiDef.id} className="vi-creative__metric">
                <span className="vi-creative__metric-label">{kpiDef.label}</span>
                <span className="vi-creative__metric-value">{formatKpiDisplayValue(kpiDef, creative, currency)}</span>
              </div>
            ))}
          </div>
        )}

        {isVideo && showHookHoldPref && videoKpiDefs.length > 0 && (
          <div className="vi-creative__video">
            {videoKpiDefs.map((kpiDef) => (
              <span key={kpiDef.id} className="vi-creative__video-item">
                <span>{kpiDef.label}</span>
                <b>{formatKpiDisplayValue(kpiDef, creative, currency)}</b>
              </span>
            ))}
          </div>
        )}

        {(fbUrl || igUrl) && (
          <div className="vi-row" style={{ gap: 6 }} onClick={(e) => e.stopPropagation()}>
            {fbUrl && (
              <a href={fbUrl} target="_blank" rel="noopener noreferrer" className="vi-pill-link">
                Facebook <ExternalLink size={11} />
              </a>
            )}
            {igUrl && (
              <a href={igUrl} target="_blank" rel="noopener noreferrer" className="vi-pill-link">
                Instagram <ExternalLink size={11} />
              </a>
            )}
          </div>
        )}

        <div className="vi-creative__foot">
          <span className="vi-creative__foot-date">
            {dateLabel && (
              <>
                <Clock size={12} /> {dateLabel}
              </>
            )}
          </span>
          <span className="vi-creative__more">
            Details <ArrowRight size={12} />
          </span>
        </div>
      </div>
    </div>
  );
};

export default CreativeCard;
