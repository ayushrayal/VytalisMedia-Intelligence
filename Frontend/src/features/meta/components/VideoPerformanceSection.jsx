import React from "react";
import { formatNumber } from "../../../utils/formatNumber.js";
import { getActionValue } from "../utils/actionParser.js";
import { Film } from "lucide-react";
import StatGroup from "../../../components/ui/stat-group.jsx";

/**
 * Calculates Hook Rate: (3-Second Video Plays / Impressions) * 100
 * Where 3-Second Video Plays = actions_video_view
 */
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

/**
 * Calculates Hold Rate: (ThruPlay / 3-Second Video Plays) * 100
 * Where ThruPlay = video_thruplay_watched_actions_video_view
 * Where 3-Second Video Plays = actions_video_view
 */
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

export const VideoPerformanceSection = ({ creative }) => {
  // Check if video fields exist in API object
  const hasVideoFields =
    creative.video_play_actions_video_view !== undefined ||
    creative.video_play_actions !== undefined ||
    creative.video_views !== undefined ||
    creative.actions_video_view !== undefined ||
    creative.video_3_sec_watched_actions !== undefined ||
    creative.video_thruplay_watched_actions_video_view !== undefined ||
    creative.video_thruplay_watched_actions !== undefined ||
    creative.video_p25_watched_actions_video_view !== undefined ||
    creative.video_p25_watched_actions !== undefined ||
    creative.video_p50_watched_actions_video_view !== undefined ||
    creative.video_p50_watched_actions !== undefined ||
    creative.video_p75_watched_actions_video_view !== undefined ||
    creative.video_p75_watched_actions !== undefined ||
    creative.video_p95_watched_actions_video_view !== undefined ||
    creative.video_p95_watched_actions !== undefined ||
    creative.video_p100_watched_actions_video_view !== undefined ||
    creative.video_p100_watched_actions !== undefined;

  if (!hasVideoFields) {
    return (
      <div className="vi-state">
        <span className="vi-state__icon">
          <Film size={20} />
        </span>
        <p className="vi-state__title">No video data</p>
        <p className="vi-state__text">Meta did not return video metrics for this creative.</p>
      </div>
    );
  }
  const videoPlays = getActionValue(
    creative.video_play_actions_video_view ?? creative.video_play_actions ?? creative.video_views
  );
  const v3secPlays = getActionValue(
    creative.actions_video_view ?? creative.video_3_sec_watched_actions ?? creative.video_3_sec_views
  );
  const thruplays = getActionValue(
    creative.video_thruplay_watched_actions_video_view ?? creative.video_thruplay_watched_actions ?? creative.thruplay
  );

  const p25 = getActionValue(creative.video_p25_watched_actions_video_view ?? creative.video_p25_watched_actions);
  const p50 = getActionValue(creative.video_p50_watched_actions_video_view ?? creative.video_p50_watched_actions);
  const p75 = getActionValue(creative.video_p75_watched_actions_video_view ?? creative.video_p75_watched_actions);
  const p95 = getActionValue(creative.video_p95_watched_actions_video_view ?? creative.video_p95_watched_actions);
  const p100 = getActionValue(creative.video_p100_watched_actions_video_view ?? creative.video_p100_watched_actions);
  const avgTime = getActionValue(
    creative.video_avg_time_watched_actions_video_view ?? creative.video_avg_time_watched_actions ?? creative.video_avg_time_watched
  );

  const hookRate = getHookRate(creative);
  const holdRate = getHoldRate(creative);

  const formatRatePct = (val) => {
    if (val === null || val === undefined || isNaN(Number(val))) {
      return "—";
    }
    const num = Number(val);
    return `${num.toFixed(2).replace(/\.00$/, "")}%`;
  };

  const formattedAvgTime =
    avgTime !== null && avgTime !== undefined && !isNaN(Number(avgTime)) && Number(avgTime) > 0
      ? `${Number(avgTime).toFixed(2).replace(/\.00$/, "")} sec`
      : "—";

  const calcPct = (val) => {
    if (!videoPlays || videoPlays <= 0 || !val || val < 0) return 0;
    const pct = (val / videoPlays) * 100;
    return Math.min(100, Math.round(pct * 100) / 100);
  };

  const steps = [
    { label: "Video plays", count: videoPlays, percent: videoPlays > 0 ? 100 : 0 },
    { label: "Watched 25%", count: p25, percent: calcPct(p25) },
    { label: "Watched 50%", count: p50, percent: calcPct(p50) },
    { label: "Watched 75%", count: p75, percent: calcPct(p75) },
    { label: "Watched 95%", count: p95, percent: calcPct(p95) },
    { label: "Watched 100%", count: p100, percent: calcPct(p100) },
  ];

  return (
    <>
      <StatGroup
        title="Attention"
        cols={3}
        items={[
          { label: "Video plays", value: formatNumber(videoPlays) },
          { label: "3-second plays", value: formatNumber(v3secPlays) },
          { label: "ThruPlays", value: formatNumber(thruplays) },
          { label: "Hook rate", value: formatRatePct(hookRate), tone: "accent", sub: "3-sec plays ÷ impressions" },
          { label: "Hold rate", value: formatRatePct(holdRate), tone: "accent", sub: "ThruPlays ÷ 3-sec plays" },
          { label: "Avg. watch time", value: formattedAvgTime },
        ]}
      />
      <section className="vi-group">
        <h3 className="vi-group__title">
          Retention
          <span className="vi-group__title-note">Share of video plays</span>
        </h3>
        <div className="vi-bars">
          {steps.map((st) => (
            <div key={st.label} className="vi-bar">
              <div className="vi-bar__head">
                <span className="vi-bar__label">{st.label}</span>
                <span className="vi-bar__value">
                  {formatNumber(st.count)}
                  <small>{st.percent}%</small>
                </span>
              </div>
              <div className="vi-bar__track">
                <div className="vi-bar__fill" style={{ width: `${st.percent}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
};

export default VideoPerformanceSection;
