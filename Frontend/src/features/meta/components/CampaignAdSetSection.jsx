import React from "react";
import StatusBadge from "./StatusBadge.jsx";
import CopyText from "../../../components/ui/copy-text.jsx";

/** Campaign → ad set → ad hierarchy for a creative (IDs are copyable). */
export const CampaignAdSetSection = ({ creative }) => {
  const rawStatus = creative.effective_status || creative.ad_status || creative.status || "ACTIVE";
  const levels = [
    { key: "campaign", label: "Campaign", name: creative.campaign, id: creative.campaign_id },
    { key: "adset", label: "Ad set", name: creative.adset_name, id: creative.adset_id },
    { key: "ad", label: "Ad", name: creative.ad_name || creative.creative_name, id: creative.ad_id },
  ].filter((l) => l.name || l.id);

  return (
    <section className="vi-group">
      <h3 className="vi-group__title">
        Structure
        <StatusBadge status={rawStatus} />
      </h3>
      <div className="vi-tree">
        {levels.map((l, i) => (
          <div key={l.key} className="vi-tree__node" style={{ "--depth": i }}>
            <span className="vi-tree__label">{l.label}</span>
            <span className="vi-tree__name">{l.name || "—"}</span>
            {l.id && <CopyText value={String(l.id)} label={`${l.label} ID`} />}
          </div>
        ))}
      </div>
    </section>
  );
};

export default CampaignAdSetSection;
