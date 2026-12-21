import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { lockPageScroll } from "../../utils/scroll-lock.js";

// Open drawers, oldest first. Escape closes only the top-most one (e.g. the creative drawer opened from a campaign
// drawer), so one key press never closes two layers at once.
const openDrawers = [];

/**
 * Right-side detail drawer (full-height sheet on phones).
 * header: title area node; meta: optional node under the title; tabs: optional node (sticky under the header).
 */
export function Drawer({ open, onClose, ariaLabel, title, eyebrow, meta, actions, tabs, children, bodyRef, width = 680, footer }) {
  const panelRef = useRef(null);
  const lastFocus = useRef(null);
  // Parents pass inline onClose handlers (a new function every render). Keeping it in a ref means the lock / focus
  // effect below runs only when the drawer opens or closes, not on every parent re-render (it used to release and
  // re-take the scroll lock and move focus to the page behind the drawer, which scrolled the page, each time).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    lastFocus.current = document.activeElement;
    const token = {};
    openDrawers.push(token);
    const onKey = (e) => {
      if (e.key === "Escape" && openDrawers[openDrawers.length - 1] === token) onCloseRef.current?.();
    };
    const releaseScroll = lockPageScroll();
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 0);
    return () => {
      clearTimeout(t);
      const index = openDrawers.indexOf(token);
      if (index !== -1) openDrawers.splice(index, 1);
      releaseScroll();
      window.removeEventListener("keydown", onKey);
      // Return focus to the element that opened the drawer without scrolling the page: the user comes back to the
      // same position in the list.
      if (lastFocus.current && typeof lastFocus.current.focus === "function") lastFocus.current.focus({ preventScroll: true });
    };
  }, [open]);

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
