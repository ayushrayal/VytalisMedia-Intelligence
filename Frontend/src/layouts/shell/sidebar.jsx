import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight, LogOut } from "lucide-react";
import AppLogo from "../../components/shared/AppLogo.jsx";
import { getInitial } from "../../utils/user-display.js";

const navClass = ({ isActive }) => `vi-nav-item${isActive ? " is-active" : ""}`;
const childClass = ({ isActive }) => `vi-nav-child${isActive ? " is-active" : ""}`;

/** Single link; in the collapsed rail the label appears as a tooltip. */
const NavItem = ({ item }) => {
  const Icon = item.icon;
  return (
    <div className="vi-nav-flyout-host">
      <NavLink to={item.route} className={navClass} aria-label={item.label}>
        <span className="vi-nav-item__icon"><Icon size={18} strokeWidth={1.9} /></span>
        <span className="vi-nav-item__label">{item.label}</span>
      </NavLink>
      <div className="vi-nav-flyout vi-nav-flyout--tip" role="tooltip">{item.label}</div>
    </div>
  );
};

/** Expandable group (Meta Ads, Shopify); in the collapsed rail its pages open in a flyout. */
const NavGroup = ({ group, expanded, onToggle, active }) => {
  const Icon = group.icon;
  return (
    <div className="vi-nav-flyout-host">
      <button
        type="button"
        className={`vi-nav-item${active ? " is-active" : ""}`}
        aria-expanded={expanded}
        onClick={onToggle}
        aria-label={group.label}
      >
        <span className="vi-nav-item__icon"><Icon size={18} /></span>
        <span className="vi-nav-item__label">{group.label}</span>
        <ChevronDown size={15} className="vi-nav-item__chev" />
      </button>
      {expanded && (
        <div className="vi-nav-children">
          {group.children.map((child) => (
            <NavLink key={child.route} to={child.route} className={childClass}>
              {child.label}
            </NavLink>
          ))}
        </div>
      )}
      <div className="vi-nav-flyout" role="menu" aria-label={group.label}>
        <div className="vi-nav-flyout__title">{group.label}</div>
        {group.children.map((child) => (
          <NavLink key={child.route} to={child.route} className={childClass} role="menuitem">
            {child.label}
          </NavLink>
        ))}
      </div>
    </div>
  );
};

/**
 * Desktop sidebar (>= 1024 px). Floating panel with grouped navigation, a collapsible icon rail and the user card.
 */
export const Sidebar = ({ nav, user, collapsed, onToggleCollapsed, onLogout, logoutTriggerRef }) => {
  const { pathname } = useLocation();
  const activeGroup = nav.analytics.find((g) => g.basePath && pathname.startsWith(g.basePath))?.key;
  const [expanded, setExpanded] = useState(() => (activeGroup ? { [activeGroup]: true } : {}));

  // Keep the group of the current page open after navigation.
  useEffect(() => {
    if (activeGroup) setExpanded((prev) => (prev[activeGroup] ? prev : { ...prev, [activeGroup]: true }));
  }, [activeGroup]);

  const sections = [
    { key: "analytics", label: "Analytics", items: nav.analytics },
    { key: "integrations", label: "Integrations", items: nav.integrations },
    { key: "admin", label: "Management", items: nav.admin },
  ].filter((s) => s.items.length > 0);

  return (
    <aside className={`vi-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="Main navigation">
      <div className="vi-sidebar__brand">
        <NavLink to="/overview" aria-label="Vytalis Intelligence home" style={{ textDecoration: "none" }}>
          <AppLogo markOnly={collapsed} />
        </NavLink>
      </div>
      <button
        type="button"
        className="vi-sidebar__toggle"
        onClick={onToggleCollapsed}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </button>

      <nav className="vi-sidebar__nav">
        {sections.map((section) => (
          <div key={section.key} className="vi-nav-section">
            <span className="vi-eyebrow vi-nav-section__label">{section.label}</span>
            {section.items.map((item) =>
              item.children ? (
                <NavGroup
                  key={item.key}
                  group={item}
                  active={pathname.startsWith(item.basePath)}
                  expanded={Boolean(expanded[item.key])}
                  onToggle={() => setExpanded((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                />
              ) : (
                <NavItem key={item.route} item={item} />
              )
            )}
          </div>
        ))}
      </nav>

      <div className="vi-sidebar__foot">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <NavLink
            to="/profile"
            className={({ isActive }) => `vi-sidebar__user${isActive ? " is-active" : ""}`}
            title="Profile & preferences"
            style={{ flex: 1 }}
          >
            <span className="vi-avatar" aria-hidden="true">{getInitial(user)}</span>
            <span className="vi-sidebar__user-text">
              <strong>{user?.name || "Vytalis user"}</strong>
              <span>{user?.email}</span>
            </span>
          </NavLink>
          <button
            ref={logoutTriggerRef}
            type="button"
            className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
