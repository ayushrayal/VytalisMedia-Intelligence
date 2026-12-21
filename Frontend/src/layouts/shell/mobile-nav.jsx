import React, { useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { ChevronRight, LayoutGrid, LogOut } from "lucide-react";
import AppLogo from "../../components/shared/AppLogo.jsx";
import UserMenu from "./user-menu.jsx";
import { lockPageScroll } from "../../utils/scroll-lock.js";

/** Compact sticky header for screens below 1024 px. */
export const MobileTopBar = ({ title, user, onLogout }) => (
  <header className="vi-mobile-top">
    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
      <NavLink to="/overview" aria-label="Vytalis Intelligence home" style={{ display: "inline-flex" }}>
        <AppLogo markOnly size="sm" />
      </NavLink>
      <span className="vi-mobile-top__title">{title || "Vytalis"}</span>
    </div>
    <UserMenu user={user} onLogout={onLogout} compact />
  </header>
);

/** Horizontal page tabs for the current section (Meta Ads, Shopify) on small screens. */
export const SectionTabs = ({ section }) => {
  if (!section?.children) return null;
  return (
    <nav className="vi-subnav" aria-label={`${section.label} pages`}>
      {section.children.map((child) => (
        <NavLink key={child.route} to={child.route} className={({ isActive }) => (isActive ? "is-active" : "")}>
          {child.label}
        </NavLink>
      ))}
    </nav>
  );
};

/**
 * Floating bottom tab bar: up to four primary destinations plus "More", which opens the full navigation sheet.
 */
export const TabBar = ({ nav, onOpenMore, moreOpen }) => {
  const { pathname } = useLocation();
  const primary = nav.analytics.slice(0, 4);
  const inPrimary = primary.some((item) => pathname.startsWith(item.route || item.basePath));

  return (
    <nav className="vi-tabbar" aria-label="Primary">
      {primary.map((item) => {
        const Icon = item.icon;
        const to = item.route || item.children[0].route;
        const active = pathname.startsWith(item.route || item.basePath);
        const label = item.shortLabel || item.label;
        return (
          <NavLink key={to} to={to} className={`vi-tab${active ? " is-active" : ""}`} aria-label={label}>
            <Icon size={20} strokeWidth={1.9} />
            <span className="vi-tab__label">{label}</span>
          </NavLink>
        );
      })}
      <button
        type="button"
        className={`vi-tab${moreOpen || !inPrimary ? " is-active" : ""}`}
        onClick={onOpenMore}
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        aria-label="More"
      >
        <LayoutGrid size={20} strokeWidth={1.9} />
        <span className="vi-tab__label">More</span>
      </button>
    </nav>
  );
};

const SheetLink = ({ item, onNavigate }) => {
  const Icon = item.icon;
  return (
    <NavLink to={item.route} className={({ isActive }) => `vi-sheet__link${isActive ? " is-active" : ""}`} onClick={onNavigate}>
      <span className="vi-sheet__link-icon"><Icon size={17} /></span>
      {item.label}
      <ChevronRight size={16} className="vi-sheet__chev" />
    </NavLink>
  );
};

/** Bottom sheet with every destination the user can access, grouped like the desktop sidebar. */
export const MoreSheet = ({ nav, user, open, onClose, onLogout }) => {
  const { pathname } = useLocation();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const releaseScroll = lockPageScroll(); // shared counted lock (utils/scroll-lock.js)
    return () => {
      document.removeEventListener("keydown", onKey);
      releaseScroll();
    };
  }, [open, onClose]);

  // Close after navigating.
  useEffect(() => {
    onClose();
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const groups = [];
  nav.analytics.forEach((item) => {
    if (item.children) groups.push({ label: item.label, items: item.children });
  });
  const singles = nav.analytics.filter((item) => item.route);
  if (singles.length) groups.unshift({ label: "Analytics", items: singles });
  if (nav.integrations.length) groups.push({ label: "Integrations", items: nav.integrations });
  if (nav.admin.length) groups.push({ label: "Management", items: nav.admin });
  groups.push({ label: "Account", items: nav.account });

  return (
    <>
      <div className="vi-overlay" onClick={onClose} aria-hidden="true" />
      <div className="vi-sheet" role="dialog" aria-modal="true" aria-label="All pages">
        <div className="vi-sheet__grabber" />
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "0 4px 16px" }}>
          <AppLogo />
        </div>
        {groups.map((group) => (
          <div key={group.label} className="vi-sheet__group">
            <span className="vi-eyebrow">{group.label}</span>
            <div className="vi-sheet__list">
              {group.items.map((item) => (
                <SheetLink key={item.route} item={item} onNavigate={onClose} />
              ))}
            </div>
          </div>
        ))}
        <div className="vi-sheet__list">
          <div className="vi-sheet__link" style={{ cursor: "default" }}>
            <span className="vi-avatar" aria-hidden="true" style={{ width: 30, height: 30, fontSize: 12 }}>
              {user?.name ? user.name.charAt(0).toUpperCase() : "V"}
            </span>
            <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{user?.name}</span>
              <span className="vi-caption" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{user?.email}</span>
            </span>
            <button type="button" className="vi-btn vi-btn--secondary vi-btn--sm" style={{ marginLeft: "auto" }} onClick={onLogout}>
              <LogOut size={14} /> Sign out
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
