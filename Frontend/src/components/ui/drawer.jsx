import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/**
 * Right-side detail drawer (full-height sheet on phones).
 * header: title area node; meta: optional node under the title; tabs: optional node (sticky under the header).
 */
export function Drawer({ open, onClose, ariaLabel, title, eyebrow, meta, actions, tabs, children, bodyRef, width = 680, footer }) {
  const panelRef = useRef(null);
  const lastFocus = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    lastFocus.current = document.activeElement;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => panelRef.current?.focus(), 0);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      if (lastFocus.current && typeof lastFocus.current.focus === "function") lastFocus.current.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="vi-drawer-root">
      <div className="vi-overlay" onClick={onClose} aria-hidden="true" />
      <aside ref={panelRef} className="vi-drawer" role="dialog" aria-modal="true" aria-label={ariaLabel} tabIndex={-1} style={{ "--vi-drawer-w": `${width}px` }}>
        <header className="vi-drawer__head">
          <div className="vi-drawer__heading">
            {eyebrow && <div className="vi-drawer__eyebrow">{eyebrow}</div>}
            {title && <h2 className="vi-drawer__title">{title}</h2>}
            {meta && <div className="vi-drawer__meta">{meta}</div>}
          </div>
          <div className="vi-drawer__head-actions">
            {actions}
            <button type="button" className="vi-btn vi-btn--secondary vi-icon-btn vi-btn--sm" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </header>
        {tabs && <div className="vi-drawer__tabs">{tabs}</div>}
        <div className="vi-drawer__body" ref={bodyRef}>
          {children}
        </div>
        {footer && <footer className="vi-drawer__foot">{footer}</footer>}
      </aside>
    </div>,
    document.body,
  );
}

export default Drawer;
