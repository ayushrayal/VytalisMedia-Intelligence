import React from "react";
import { CheckCircle2, AlertTriangle, Info } from "lucide-react";

/**
 * KeyChangesList Component: key metric highlights. The icon and its colour carry the status
 * (improved / needs attention / context); rows stay on the card surface instead of tinted boxes.
 */
export const KeyChangesList = ({ keyChanges = [] }) => {
  if (!Array.isArray(keyChanges) || keyChanges.length === 0) return null;
  return (
    <section className="vi-card">
      <div className="vi-card__head">
        <h2 className="vi-card__title">Key changes</h2>
      </div>
      <ul className="vi-cmp-notes">
        {keyChanges.map((item, idx) => {
          const isPositive = item.iconType === "positive" || item.performance === "Improved";
          const isNegative = item.iconType === "negative" || item.performance === "Declined";
          const tone = isPositive ? "positive" : isNegative ? "negative" : "neutral";
          const Icon = isPositive ? CheckCircle2 : isNegative ? AlertTriangle : Info;
          return (
            <li key={idx} className={`vi-cmp-note is-${tone}`}>
              <Icon size={16} aria-hidden="true" className="vi-cmp-note__icon" />
              <span>{item.text}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default KeyChangesList;
