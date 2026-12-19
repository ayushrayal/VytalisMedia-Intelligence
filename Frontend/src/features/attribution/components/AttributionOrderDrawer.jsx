import React, { useRef } from "react";
import Drawer from "../../../components/ui/drawer.jsx";
import StatGroup from "../../../components/ui/stat-group.jsx";
import { formatMetric, getChannelBadgeStyle } from "../utils/attribution.js";
import StatusBadge from "../../meta/components/StatusBadge.jsx";
import { ShoppingCart, CalendarDays } from "lucide-react";

/**
 * AttributionOrderDrawer Component.
 * Slide-over drawer displaying detailed order attribution metadata and UTM parameters.
 */
export const AttributionOrderDrawer = ({ order, isOpen, onClose, currency = "INR" }) => {
  const contentRef = useRef(null);

  if (!isOpen || !order) {
    return null;
  }

  const badgeStyle = getChannelBadgeStyle(order.channel);

  return (
    <Drawer
      open={isOpen}
      onClose={onClose}
      ariaLabel={`Order ${order.orderId}`}
      width={560}
      bodyRef={contentRef}
      eyebrow={
        <>
          <span className="vi-badge">
            <ShoppingCart size={12} /> Order
          </span>
          <StatusBadge status={order.paymentStatus || "unknown"} />
        </>
      }
      title={`#${order.orderId}`}
      meta={
        <span className="vi-drawer__meta-item">
          <CalendarDays size={13} />
          {order.createdAt ? new Date(order.createdAt).toLocaleString() : "Date not available"}
        </span>
      }
    >
      <StatGroup
        title="Financials"
        cols={2}
        items={[
          { label: "Net sales", value: formatMetric(order.netRevenue, "currency", currency) },
          { label: "Total price", value: formatMetric(order.grossRevenue, "currency", currency) },
        ]}
      />

      <section className="vi-group">
        <h3 className="vi-group__title">Attribution</h3>
        <div className="vi-kv">
          <div className="vi-kv__row">
            <span className="vi-kv__key">Channel</span>
            <span className="vi-kv__val">
              <span className="vi-badge" style={{ background: badgeStyle.bg, color: badgeStyle.text, boxShadow: `inset 0 0 0 1px ${badgeStyle.border}` }}>
                {order.channel}
              </span>
            </span>
          </div>
          <div className="vi-kv__row">
            <span className="vi-kv__key">Group</span>
            <span className="vi-kv__val">{order.topLevelGroup}</span>
          </div>
          <div className="vi-kv__row">
            <span className="vi-kv__key">Click ID present</span>
            <span className="vi-kv__val" style={{ color: order.hadClickId ? "var(--vi-positive)" : "var(--vi-text-2)" }}>
              {order.hadClickId ? "Yes" : "No"}
            </span>
          </div>
        </div>
      </section>

      <section className="vi-group">
        <h3 className="vi-group__title">UTM and referrer</h3>
        <div className="vi-kv">
          {[
            { label: "utm_source", value: order.utmSource },
            { label: "utm_medium", value: order.utmMedium },
            { label: "utm_campaign", value: order.utmCampaign },
            { label: "utm_content", value: order.utmContent },
            { label: "Referrer", value: order.referrerHost },
          ].map((item) => (
            <div key={item.label} className="vi-kv__row">
              <span className="vi-kv__key vi-mono">{item.label}</span>
              <span className="vi-kv__val" style={{ fontWeight: 500 }}>
                {item.value || "—"}
              </span>
            </div>
          ))}
        </div>
      </section>
    </Drawer>
  );
};

export default AttributionOrderDrawer;
