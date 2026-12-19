import React from "react";

/**
 * Page header: title, optional subtitle, an actions area (buttons) on the right, and an optional
 * filter bar underneath. Everything wraps cleanly on small screens.
 */
export const PageHeader = ({ title, subtitle, actions, filters, filtersEnd }) => (
  <div className="vi-page-head">
    <div className="vi-page-header">
      <div className="vi-page-header__text">
        <h1 className="vi-page-title">{title}</h1>
        {subtitle && <p className="vi-page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="vi-page-header__actions">{actions}</div>}
    </div>
    {(filters || filtersEnd) && (
      <div className="vi-filterbar">
        {filters}
        {filtersEnd && <div className="vi-filterbar__end">{filtersEnd}</div>}
      </div>
    )}
  </div>
);

/** Small "cached at" status chip used beside page actions. */
export const CachedChip = ({ cachedAt, icon }) => (
  <span className="vi-chip-note" title="Data is served from cache and refreshes automatically">
    {icon}
    {cachedAt ? `Updated ${new Date(cachedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Cached"}
  </span>
);

export default PageHeader;
