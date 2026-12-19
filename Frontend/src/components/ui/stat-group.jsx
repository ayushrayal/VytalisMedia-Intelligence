import React from "react";

const isEmptyValue = (v) => v === null || v === undefined || v === "" || v === "—" || v === "-";

/** One metric cell inside a StatGroup. tone: "positive" | "negative" | "accent". */
export const Stat = ({ label, value, sub, tone, icon }) => {
  const empty = isEmptyValue(value);
  return (
    <div className="vi-stat">
      <span className="vi-stat__label" title={typeof label === "string" ? label : undefined}>
        {icon}
        {label}
      </span>
      <span className={`vi-stat__value${empty ? " vi-stat__value--na" : tone ? ` vi-stat__value--${tone}` : ""}`}>{empty ? "—" : value}</span>
      {sub && <span className="vi-stat__sub">{sub}</span>}
    </div>
  );
};

/**
 * Titled grid of metrics in one card, separated by hairlines (detail drawers and summaries).
 * items: [{ label, value, sub?, tone?, icon?, hidden? }]
 */
export const StatGroup = ({ title, note, items = [], cols = 3, children }) => {
  const visible = items.filter((i) => i && !i.hidden);
  return (
    <section className="vi-group">
      {title && (
        <h3 className="vi-group__title">
          {title}
          {note && <span className="vi-group__title-note">{note}</span>}
        </h3>
      )}
      {visible.length > 0 && (
        <div className={`vi-stats vi-stats--${cols}`}>
          {visible.map((i) => (
            <Stat key={i.key || i.label} {...i} />
          ))}
        </div>
      )}
      {children}
    </section>
  );
};

export default StatGroup;
