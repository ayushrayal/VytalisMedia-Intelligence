import React, { useId, useMemo } from "react";

/**
 * Tiny trend line for KPI cards. Purely decorative context for the value beside it (aria-hidden);
 * renders nothing when there are fewer than two numeric points.
 */
export const Sparkline = ({ values = [], color = "var(--vi-blue)", width = 76, height = 30, className = "vi-kpi__spark" }) => {
  const gradientId = useId();
  const points = useMemo(() => values.map((v) => Number(v)).filter((v) => Number.isFinite(v)), [values]);
  if (points.length < 2) return null;

  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const pad = 3;
  const flat = max === min;
  const xy = points.map((v, i) => [
    (i / (points.length - 1)) * width,
    flat ? height / 2 : height - pad - ((v - min) / range) * (height - pad * 2),
  ]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  const area = `${line} L${width} ${height} L0 ${height} Z`;

  return (
    <svg className={className} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {!flat && <path d={area} fill={`url(#${gradientId})`} />}
      <path d={line} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

export default Sparkline;
