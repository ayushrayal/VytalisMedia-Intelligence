import React, { useState, useEffect, useRef } from "react";
import StatusBadge from "./StatusBadge.jsx";
import CreativeTabs from "./CreativeTabs.jsx";
import PerformanceSection from "./PerformanceSection.jsx";
import VideoPerformanceSection from "./VideoPerformanceSection.jsx";
import CreativePreviewSection from "./CreativePreviewSection.jsx";
import CampaignAdSetSection from "./CampaignAdSetSection.jsx";
import CreativeLinksSection, { hasValidCreativeLinks } from "./CreativeLinksSection.jsx";
import AdBreakdowns from "./AdBreakdowns.jsx";
import { isCreativeVideo } from "./CreativeCard.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import { Video, Image as ImageIcon, Megaphone, CalendarDays } from "lucide-react";
import Drawer from "../../../components/ui/drawer.jsx";

/**
 * CreativeDetailsDrawer Component.
 * Tabbed right-side drawer interface:
 * HEADER (sticky) -> HORIZONTAL TABS (sticky) -> ACTIVE TAB CONTENT (scrollable)
 */
export const CreativeDetailsDrawer = ({ creative, isOpen, onClose, dateParams = {} }) => {
  const [activeTab, setActiveTab] = useState("performance");
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const contentRef = useRef(null);

  const isVideo = isCreativeVideo(creative);
  const hasLinks = hasValidCreativeLinks(creative);

  // Reset tab to "performance" and scroll content to top whenever a new creative opens
  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      setActiveTab("performance");
      if (contentRef.current) {
        contentRef.current.scrollTop = 0;
      }
      const timer = setTimeout(() => {
        setLoading(false);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [creative, isOpen]);

  // Scroll to top when active tab changes
  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  if (!isOpen || !creative) return null;

  const rawStatus = creative.effective_status || creative.ad_status || creative.status || "ACTIVE";
  const adId = String(
    creative.ad_id || creative.adId || (creative.id && !String(creative.id).startsWith("cr-") ? creative.id : "")
  ).trim();

  return (
    <Drawer
      open={isOpen}
      onClose={onClose}
      ariaLabel="Creative details"
      width={680}
      bodyRef={contentRef}
      eyebrow={
        <>
          <span className="vi-badge vi-badge--info">
            {isVideo ? <Video size={12} /> : <ImageIcon size={12} />}
            {isVideo ? "Video" : "Image"}
          </span>
          <StatusBadge status={rawStatus} />
        </>
      }
      title={creative.ad_name || creative.creative_name || "Creative details"}
      meta={
        <>
          {creative.campaign && (
            <span className="vi-drawer__meta-item" title={creative.campaign}>
              <Megaphone size={13} />
              <span className="vi-truncate">{creative.campaign}</span>
            </span>
          )}
          {creative.date && (
            <span className="vi-drawer__meta-item">
              <CalendarDays size={13} />
              {creative.date}
            </span>
          )}
        </>
      }
      tabs={<CreativeTabs activeTab={activeTab} setActiveTab={setActiveTab} isVideo={isVideo} hasLinks={hasLinks} />}
    >
      {isDisplayLoading ? (
        <>
          <ContextualLoader isLoading={loading} onComplete={handleComplete} label="Loading creative" minHeight="auto" />
          <Skeleton height="180px" />
          <Skeleton height="240px" />
        </>
      ) : (
        <>
          {activeTab === "performance" && <PerformanceSection creative={creative} />}
          {activeTab === "video" && isVideo && <VideoPerformanceSection creative={creative} />}
          {activeTab === "creative" && <CreativePreviewSection creative={creative} />}
          {activeTab === "campaign" && <CampaignAdSetSection creative={creative} />}
          {activeTab === "breakdowns" && <AdBreakdowns adId={adId} dateParams={dateParams} currency={creative.currency || "INR"} />}
          {activeTab === "links" && hasLinks && <CreativeLinksSection creative={creative} />}
        </>
      )}
    </Drawer>
  );
};

export default CreativeDetailsDrawer;
