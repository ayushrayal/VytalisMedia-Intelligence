import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { getTodayISO } from "../../utils/date.js";

/**
 * Themed date-range picker (replaces the browser's native date popup).
 * Values are "YYYY-MM-DD" strings (reporting-timezone calendar dates, as before). Weeks start on Monday.
 * onApply({ from, to }) fires only when the user confirms with Apply.
 */

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const parse = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
};
const toISO = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const addMonths = ({ y, m }, n) => {
  const t = y * 12 + m + n;
  return { y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 };
};

export const formatRangeLabel = (from, to) => {
  const a = parse(from);
  const b = parse(to);
  if (!a) return "Select dates";
  const fmt = (p, withYear) => `${p.d} ${MONTHS_SHORT[p.m]}${withYear ? ` ${p.y}` : ""}`;
  if (!b || from === to) return fmt(a, true);
  return `${fmt(a, a.y !== b.y)} – ${fmt(b, true)}`;
};

const countDays = (from, to) => {
  if (!from || !to) return 0;
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round(Math.abs(b - a) / 86400000) + 1;
};

function Month({ year, month, from, to, hover, onPick, onHover, min, max }) {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay(); // 0 = Sunday
  const offset = (first + 6) % 7;
  const total = daysIn(year, month);
  const cells = [];
  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (let d = 1; d <= total; d += 1) cells.push(toISO(year, month, d));

  const rangeEnd = to || (from && hover && hover >= from ? hover : null);
  const todayIso = getTodayISO();

  return (
    <div className="vi-cal__month">
      <div className="vi-cal__weekdays" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="vi-cal__grid" role="grid" aria-label={`${MONTHS[month]} ${year}`}>
        {cells.map((iso, i) => {
          if (!iso) return <span key={`e${i}`} className="vi-cal__cell" />;
          const disabled = (min && iso < min) || (max && iso > max);
          const isStart = iso === from;
          const isEnd = rangeEnd && iso === rangeEnd;
          const inRange = from && rangeEnd && iso > from && iso < rangeEnd;
          const isToday = iso === todayIso;
          const cls = ["vi-cal__day", isStart || isEnd ? "is-edge" : "", isStart ? "is-start" : "", isEnd ? "is-end" : "", inRange ? "is-range" : "", isToday ? "is-today" : ""]
            .filter(Boolean)
            .join(" ");
          return (
            <span key={iso} className={`vi-cal__cell${inRange ? " is-range" : ""}${isStart && rangeEnd && rangeEnd !== from ? " is-start" : ""}${isEnd && from !== rangeEnd ? " is-end" : ""}`}>
              <button
                type="button"
                className={cls}
                disabled={disabled}
                aria-pressed={isStart || isEnd || inRange}
                aria-label={iso}
                onClick={() => onPick(iso)}
                onMouseEnter={() => onHover(iso)}
              >
                {Number(iso.slice(8))}
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function DateRangePicker({
  from,
  to,
  onApply,
  min,
  max,
  ariaLabel = "Date range",
  align = "start",
  defaultOpen = false,
  presets = [],
  triggerClassName = "",
  variant = "control",
  label,
  active = false,
}) {
  const today = getTodayISO();
  const maxDate = max === undefined ? today : max;
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(from || "");
  const [draftTo, setDraftTo] = useState(to || "");
  const [hover, setHover] = useState(null);
  const [view, setView] = useState(() => {
    const p = parse(to || from || maxDate || today) || parse(today);
    return { y: p.y, m: p.m };
  });
  const [pos, setPos] = useState(null);
  const [isPhone, setIsPhone] = useState(false);

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const phone = window.innerWidth < 640;
    setIsPhone(phone);
    if (phone) {
      setPos({});
      return;
    }
    const r = el.getBoundingClientRect();
    const width = presets.length ? 720 : 600;
    const w = Math.min(width, window.innerWidth - 16);
    let left = align === "end" ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    const spaceBelow = window.innerHeight - r.bottom;
    const top = spaceBelow < 420 && r.top > spaceBelow ? Math.max(8, r.top - 420) : r.bottom + 8;
    setPos({ left, top, width: w });
  }, [align, presets.length]);

  const openPanel = useCallback(() => {
    setDraftFrom(from || "");
    setDraftTo(to || "");
    setHover(null);
    const p = parse(to || from || maxDate || today) || parse(today);
    // Show the selected end month on the right-hand calendar.
    setView(addMonths({ y: p.y, m: p.m }, -1));
    place();
    setOpen(true);
  }, [from, to, maxDate, today, place]);

  useEffect(() => {
    if (defaultOpen) openPanel();
    // open once on mount when requested
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, place]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (iso) => {
    if (!draftFrom || draftTo) {
      setDraftFrom(iso);
      setDraftTo("");
      return;
    }
    if (iso < draftFrom) {
      setDraftTo(draftFrom);
      setDraftFrom(iso);
    } else {
      setDraftTo(iso);
    }
  };

  const apply = () => {
    if (!draftFrom) return;
    const finalTo = draftTo || draftFrom;
    setOpen(false);
    onApply?.({ from: draftFrom, to: finalTo });
  };

  const months = useMemo(() => (isPhone ? [view] : [view, addMonths(view, 1)]), [view, isPhone]);
  const canNext = !maxDate || toISO(addMonths(view, isPhone ? 1 : 2).y, addMonths(view, isPhone ? 1 : 2).m, 1) <= maxDate;
  const days = countDays(draftFrom, draftTo || draftFrom);
  const triggerLabel = label || formatRangeLabel(from, to);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${variant === "field" ? "vi-select-field" : "vi-control vi-select"} vi-select--lead${active || open ? " is-active" : ""} ${triggerClassName}`.trim()}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${ariaLabel}: ${formatRangeLabel(from, to)}`}
        onClick={() => (open ? setOpen(false) : openPanel())}
      >
        <span className="vi-select__lead">
          <CalendarDays size={15} />
        </span>
        <span className="vi-select__value">{triggerLabel}</span>
        <ChevronDown size={15} className="vi-select__chev" aria-hidden="true" />
      </button>
      {open &&
        pos &&
        createPortal(
          <>
            {isPhone && <div className="vi-overlay vi-overlay--sheet" aria-hidden="true" />}
            <div
              ref={panelRef}
              role="dialog"
              aria-label={ariaLabel}
              className={`vi-cal${isPhone ? " vi-cal--sheet" : ""}`}
              style={isPhone ? undefined : { left: pos.left, top: pos.top, width: pos.width }}
              onMouseLeave={() => setHover(null)}
            >
              {isPhone && <span className="vi-sheet__grabber" aria-hidden="true" />}
              <div className="vi-cal__body">
                {presets.length > 0 && (
                  <div className="vi-cal__presets">
                    {presets.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className={`vi-cal__preset${p.from === draftFrom && p.to === draftTo ? " is-active" : ""}`}
                        onClick={() => {
                          setDraftFrom(p.from);
                          setDraftTo(p.to);
                          const v = parse(p.to);
                          if (v) setView(addMonths({ y: v.y, m: v.m }, isPhone ? 0 : -1));
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="vi-cal__months">
                  <div className="vi-cal__nav">
                    <button type="button" className="vi-btn vi-icon-btn vi-icon-btn--sm" onClick={() => setView((v) => addMonths(v, -1))} aria-label="Previous month">
                      <ChevronLeft size={16} />
                    </button>
                    {months.map((mv) => (
                      <span key={`${mv.y}-${mv.m}`} className="vi-cal__title">
                        {MONTHS[mv.m]} {mv.y}
                      </span>
                    ))}
                    <button type="button" className="vi-btn vi-icon-btn vi-icon-btn--sm" onClick={() => setView((v) => addMonths(v, 1))} disabled={!canNext} aria-label="Next month">
                      <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="vi-cal__pair">
                    {months.map((mv) => (
                      <Month
                        key={`${mv.y}-${mv.m}`}
                        year={mv.y}
                        month={mv.m}
                        from={draftFrom}
                        to={draftTo}
                        hover={hover}
                        onPick={pick}
                        onHover={setHover}
                        min={min}
                        max={maxDate}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="vi-cal__foot">
                <div className="vi-cal__summary">
                  <span className="vi-cal__summary-range">{draftFrom ? formatRangeLabel(draftFrom, draftTo || draftFrom) : "Pick a start date"}</span>
                  {draftFrom && (
                    <span className="vi-caption">
                      {draftTo ? `${days} ${days === 1 ? "day" : "days"}` : "Now pick an end date"}
                    </span>
                  )}
                </div>
                <div className="vi-cal__actions">
                  <button type="button" className="vi-btn vi-btn--ghost vi-btn--sm" onClick={() => setOpen(false)}>
                    Cancel
                  </button>
                  <button type="button" className="vi-btn vi-btn--primary vi-btn--sm" onClick={apply} disabled={!draftFrom}>
                    Apply
                  </button>
                </div>
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

export default DateRangePicker;
