import React, { useEffect, useRef } from "react";

/**
 * Segmented tab bar. tabs: [{ id, label, icon?, count? }]. Arrow keys move between tabs.
 * variant "pill" (segmented track, default) or "line" (underline, for page-level sections).
 */
export function Tabs({ tabs = [], value, onChange, ariaLabel = "Sections", variant = "pill", className = "", size }) {
  const ref = useRef(null);

  // When the tab bar scrolls horizontally (phones, drawers), keep the active tab fully in view. Only the tab bar
  // scrolls: the page / drawer never jumps vertically.
  useEffect(() => {
    const bar = ref.current;
    if (!bar || bar.scrollWidth <= bar.clientWidth) return;
    const active = bar.querySelector('[role="tab"][aria-selected="true"]');
    if (!active) return;
    const pad = 12;
    const left = active.offsetLeft - pad;
    const right = active.offsetLeft + active.offsetWidth + pad;
    if (left < bar.scrollLeft) bar.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
    else if (right > bar.scrollLeft + bar.clientWidth) bar.scrollTo({ left: right - bar.clientWidth, behavior: "smooth" });
  }, [value]);

  const onKeyDown = (e) => {
    const idx = tabs.findIndex((t) => t.id === value);
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % tabs.length;
    if (e.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange?.(tabs[next].id);
    const btn = ref.current?.querySelectorAll("[role=tab]")[next];
    btn?.focus();
    btn?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  return (
    <div ref={ref} role="tablist" aria-label={ariaLabel} className={`vi-tabs vi-tabs--${variant}${size === "sm" ? " vi-tabs--sm" : ""} ${className}`.trim()} onKeyDown={onKeyDown}>
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`vi-tab-btn${active ? " is-active" : ""}`}
            onClick={() => onChange?.(t.id)}
          >
            {t.icon && <span className="vi-tab-btn__icon">{t.icon}</span>}
            {t.label}
            {t.count !== undefined && t.count !== null && <span className="vi-tab-btn__count">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default Tabs;
