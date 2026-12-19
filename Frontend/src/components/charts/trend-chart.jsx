import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

/**
 * In-house SVG trend chart (no chart library). Renders real series only.
 *
 * props
 *   points       [{ label: "2026-12-01", value: 123 }]  values must be finite numbers
 *   type         "area" | "line" | "bar"
 *   color        series colour (CSS colour or var)
 *   height       plot height in px (default 220)
 *   formatValue  (n) => string for tooltip values
 *   formatAxis   (n) => string for y-axis ticks (defaults to compact)
 *   formatLabel  (label) => string for x-axis / tooltip dates
 *   seriesLabel  name shown in the tooltip
 *   emptyText    shown when there is nothing to plot
 */

const useWidth = () => {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
};

const niceStep = (range, count) => {
  const raw = range / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const norm = raw / mag;
  const step = norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1;
  return step * mag;
};

const compact = (n) => {
  const abs = Math.abs(n);
  if (abs >= 1e7) return `${(n / 1e7).toFixed(abs >= 1e8 ? 0 : 1).replace(/\.0$/, "")}Cr`;
  if (abs >= 1e5) return `${(n / 1e5).toFixed(abs >= 1e6 ? 0 : 1).replace(/\.0$/, "")}L`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(abs >= 1e4 ? 0 : 1).replace(/\.0$/, "")}K`;
  return `${Math.round(n * 100) / 100}`;
};

const defaultLabel = (label) => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(label)) ? new Date(`${label}T00:00:00`) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : String(label);
};

export const TrendChart = ({
  points = [],
  type = "area",
  color = "var(--vi-chart-1)",
  height = 220,
  formatValue = (n) => n.toLocaleString("en-IN"),
  formatAxis = compact,
  formatLabel = defaultLabel,
  seriesLabel = "",
  emptyText = "No data for this period",
}) => {
  const [wrapRef, width] = useWidth();
  const gradientId = useId();
  const [active, setActive] = useState(null);

  const data = useMemo(
    () => points.filter((p) => p && Number.isFinite(Number(p.value))).map((p) => ({ label: p.label, value: Number(p.value) })),
    [points]
  );

  const padTop = 12;
  const padBottom = 26;
  const axisW = 44;
  const plotW = Math.max(0, width - axisW);
  const plotH = height - padTop - padBottom;

  const { ticks, yMax } = useMemo(() => {
    const max = Math.max(0, ...data.map((d) => d.value));
    const step = niceStep(max || 1, 4);
    const top = Math.max(step, Math.ceil((max || 1) / step) * step);
    const t = [];
    for (let v = 0; v <= top + step / 2; v += step) t.push(v);
    return { ticks: t, yMax: top };
  }, [data]);

  const n = data.length;
  const isBar = type === "bar";
  const band = n > 0 ? plotW / n : 0;
  const xAt = useCallback((i) => (isBar ? axisW + band * i + band / 2 : axisW + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW)), [isBar, band, n, plotW]);
  const yAt = useCallback((v) => padTop + plotH - (v / yMax) * plotH, [plotH, yMax]);

  const labelIdx = useMemo(() => {
    if (n === 0 || plotW <= 0) return [];
    const maxLabels = Math.max(2, Math.floor(plotW / 72));
    if (n <= maxLabels) return data.map((_, i) => i);
    const stride = Math.ceil((n - 1) / (maxLabels - 1));
    const out = [];
    for (let i = 0; i < n; i += stride) out.push(i);
    if (n - 1 - out[out.length - 1] >= stride / 2) out.push(n - 1);
    else out[out.length - 1] = n - 1;
    return out;
  }, [n, plotW, data]);

  const onMove = (e) => {
    if (!n || plotW <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - axisW;
    const i = isBar ? Math.floor(x / band) : Math.round((x / plotW) * (n - 1));
    setActive(Math.max(0, Math.min(n - 1, i)));
  };

  const onKey = (e) => {
    if (!n) return;
    if (e.key === "ArrowRight") setActive((a) => Math.min(n - 1, a === null ? 0 : a + 1));
    else if (e.key === "ArrowLeft") setActive((a) => Math.max(0, a === null ? n - 1 : a - 1));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  };

  if (n === 0) {
    return (
      <div className="vi-chart" ref={wrapRef} style={{ height }}>
        <div className="vi-chart-empty" style={{ height }}>{emptyText}</div>
      </div>
    );
  }

  const linePath = data.map((d, i) => `${i ? "L" : "M"}${xAt(i).toFixed(1)} ${yAt(d.value).toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${xAt(n - 1).toFixed(1)} ${yAt(0)} L${xAt(0).toFixed(1)} ${yAt(0)} Z`;
  const total = data.reduce((s, d) => s + d.value, 0);
  const summary = `${seriesLabel || "Series"}: ${n} points from ${formatLabel(data[0].label)} to ${formatLabel(data[n - 1].label)}, total ${formatValue(total)}.`;
  const barW = Math.max(2, Math.min(28, band * 0.62));
  const activePoint = active !== null ? data[active] : null;

  return (
    <div className="vi-chart" ref={wrapRef} style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={summary}
          tabIndex={0}
          onMouseMove={onMove}
          onMouseLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          style={{ outline: "none", touchAction: "pan-y" }}
          onTouchStart={(e) => onMove(e.touches[0] ? { currentTarget: e.currentTarget, clientX: e.touches[0].clientX } : e)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.20" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>

          {ticks.map((t) => (
            <g key={t}>
              <line x1={axisW} x2={width} y1={yAt(t)} y2={yAt(t)} stroke="var(--vi-chart-grid)" strokeDasharray={t === 0 ? undefined : "3 4"} />
              <text className="vi-chart__axis" x={axisW - 10} y={yAt(t)} dy="0.32em" textAnchor="end">
                {formatAxis(t)}
              </text>
            </g>
          ))}

          {labelIdx.map((i) => (
            <text key={i} className="vi-chart__axis" x={xAt(i)} y={height - 6} textAnchor={i === 0 && !isBar ? "start" : i === n - 1 && !isBar ? "end" : "middle"}>
              {formatLabel(data[i].label)}
            </text>
          ))}

          {isBar ? (
            data.map((d, i) => {
              const h = Math.max(d.value > 0 ? 2 : 0, yAt(0) - yAt(d.value));
              const x = xAt(i) - barW / 2;
              const r = Math.min(6, barW / 2, h);
              const y = yAt(0) - h;
              const dim = active !== null && active !== i;
              return (
                <path
                  key={i}
                  d={`M${x} ${y + h} V${y + r} Q${x} ${y} ${x + r} ${y} H${x + barW - r} Q${x + barW} ${y} ${x + barW} ${y + r} V${y + h} Z`}
                  fill={color}
                  opacity={dim ? 0.32 : 1}
                  style={{ transition: "opacity 140ms ease" }}
                />
              );
            })
          ) : (
            <>
              {type === "area" && <path d={areaPath} fill={`url(#${gradientId})`} />}
              <path d={linePath} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </>
          )}

          {activePoint && (
            <g pointerEvents="none">
              {!isBar && <line x1={xAt(active)} x2={xAt(active)} y1={padTop} y2={yAt(0)} stroke="var(--vi-text-3)" strokeDasharray="3 3" />}
              {!isBar && <circle cx={xAt(active)} cy={yAt(activePoint.value)} r="4.5" fill="#fff" stroke={color} strokeWidth="2.5" />}
            </g>
          )}
        </svg>
      )}
      {activePoint && (
        <div
          className="vi-chart__tooltip"
          style={{
            left: Math.min(Math.max(xAt(active), 70), width - 70),
            top: isBar ? yAt(activePoint.value) : yAt(activePoint.value),
          }}
        >
          <strong>{formatValue(activePoint.value)}</strong>
          <span>
            {seriesLabel ? `${seriesLabel} · ` : ""}
            {formatLabel(activePoint.label)}
          </span>
        </div>
      )}
    </div>
  );
};

export default TrendChart;
