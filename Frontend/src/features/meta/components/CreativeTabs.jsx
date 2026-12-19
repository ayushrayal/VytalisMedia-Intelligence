import React from "react";
import Tabs from "../../../components/ui/tabs.jsx";

/**
 * Tab Navigation Bar for Creative Details Drawer.
 * Horizontal scrolling on mobile without wrapping, underline active indicator.
 */
export const CreativeTabs = ({ activeTab, setActiveTab, isVideo, hasLinks }) => {
  const tabs = [
    { id: "performance", label: "Performance" },
  ];

  if (isVideo) {
    tabs.push({ id: "video", label: "Video" });
  }

  tabs.push(
    { id: "creative", label: "Preview" },
    { id: "campaign", label: "Structure" },
    { id: "breakdowns", label: "Breakdowns" }
  );

  if (hasLinks) {
    tabs.push({ id: "links", label: "Links" });
  }

  return <Tabs tabs={tabs} value={activeTab} onChange={setActiveTab} ariaLabel="Creative details" />;
};

export default CreativeTabs;
