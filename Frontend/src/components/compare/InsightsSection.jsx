import React from "react";
import { Lightbulb } from "lucide-react";

/** InsightsSection Component: data-backed context notes. */
export const InsightsSection = ({ insights = [] }) => {
  if (!Array.isArray(insights) || insights.length === 0) return null;
  return (
    <section className="vi-card">
      <div className="vi-card__head">
        <h2 className="vi-card__title vi-geo-title">
          <Lightbulb size={16} aria-hidden="true" className="vi-geo-title__icon is-accent" /> Insights and context
        </h2>
      </div>
      <ul className="vi-geo-notes">
        {insights.map((insight, idx) => (
          <li key={idx}>{insight}</li>
        ))}
      </ul>
    </section>
  );
};

export default InsightsSection;
