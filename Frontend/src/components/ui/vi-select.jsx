import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

/**
 * Themed listbox select (replaces the browser's native <select> popup).
 *
 * options: [{ value, label, icon?, hint?, disabled? }]
 * onChange(value) receives the option's value (not an event).
 * variant "control" = compact 36 px toolbar pill, "field" = 44 px form input.
 */
export function ViSelect({
  value,
  onChange,
  options = [],
  lead = null,
  ariaLabel,
  placeholder = "Select",
  disabled = false,
  busy = false,
  active = false,
  variant = "control",
  size,
  className = "",
  menuMinWidth = 200,
  align = "start",
  title,
  id,
  invalid = false,
  renderValue,
}) {
  const autoId = useId();
  const listId = `${id || autoId}-list`;
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [pos, setPos] = useState(null);
  const typeahead = useRef({ text: "", at: 0 });

  const selectedIndex = options.findIndex((o) => String(o.value) === String(value));
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, menuMinWidth), vw - 16);
    const estimated = Math.min(options.length * 38 + 12, 320);
    const below = vh - r.bottom - 8;
    const above = r.top - 8;
    const openUp = below < Math.min(estimated, 220) && above > below;
    let left = align === "end" ? r.right - width : r.left;
    left = Math.max(8, Math.min(left, vw - width - 8));
    setPos({
      left,
      width,
      top: openUp ? undefined : r.bottom + 6,
      bottom: openUp ? vh - r.top + 6 : undefined,
      maxHeight: Math.max(160, Math.min(320, (openUp ? above : below) - 6)),
    });
  }, [align, menuMinWidth, options.length]);

  const openMenu = () => {
    if (disabled || busy) return;
    place();
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : firstEnabled(options, 0, 1));
    setOpen(true);
  };
  const closeMenu = (focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  };

  const choose = (index) => {
    const opt = options[index];
    if (!opt || opt.disabled) return;
    closeMenu();
    if (String(opt.value) !== String(value)) onChange?.(opt.value);
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    const onScroll = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      place();
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const node = menuRef.current?.querySelector(`[data-index="${activeIndex}"]`);
    node?.scrollIntoView?.({ block: "nearest" });
  }, [open, activeIndex]);

  const onKeyDown = (e) => {
    if (disabled || busy) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((i) => firstEnabled(options, i + 1, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((i) => firstEnabled(options, i - 1, -1));
        break;
      case "Home":
        e.preventDefault();
        setActiveIndex(firstEnabled(options, 0, 1));
        break;
      case "End":
        e.preventDefault();
        setActiveIndex(firstEnabled(options, options.length - 1, -1));
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(activeIndex);
        break;
      case "Escape":
        e.preventDefault();
        closeMenu();
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const now = Date.now();
          const t = typeahead.current;
          t.text = now - t.at > 600 ? e.key.toLowerCase() : t.text + e.key.toLowerCase();
          t.at = now;
          const idx = options.findIndex((o) => !o.disabled && String(o.label).toLowerCase().startsWith(t.text));
          if (idx >= 0) setActiveIndex(idx);
        }
    }
  };

  const isField = variant === "field";
  const classes = [
    isField ? "vi-select-field" : "vi-control vi-select",
    size === "sm" ? "vi-select--sm" : "",
    lead ? "vi-select--lead" : "",
    active ? "is-active" : "",
    open ? "is-open" : "",
    invalid ? "is-invalid" : "",
    disabled ? "is-disabled" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const label = selected ? (renderValue ? renderValue(selected) : selected.label) : placeholder;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={classes}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-busy={busy || undefined}
        aria-invalid={invalid || undefined}
        aria-activedescendant={open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
        title={title}
        disabled={disabled}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={onKeyDown}
      >
        {lead && <span className="vi-select__lead">{lead}</span>}
        {!lead && selected?.icon && <span className="vi-select__lead">{selected.icon}</span>}
        <span className={`vi-select__value${selected ? "" : " vi-select__value--placeholder"}`}>{label}</span>
        {busy ? <span className="vi-spinner vi-select__chev" style={{ width: 12, height: 12 }} aria-hidden="true" /> : <ChevronDown size={15} className="vi-select__chev" aria-hidden="true" />}
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            className="vi-listbox"
            style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxHeight }}
            onKeyDown={onKeyDown}
          >
            {options.map((opt, i) => {
              const isSel = i === selectedIndex;
              return (
                <div
                  key={`${opt.value}`}
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSel}
                  aria-disabled={opt.disabled || undefined}
                  className={`vi-option${i === activeIndex ? " is-active" : ""}${isSel ? " is-selected" : ""}${opt.disabled ? " is-disabled" : ""}`}
                  onMouseEnter={() => !opt.disabled && setActiveIndex(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(i)}
                >
                  {opt.icon && <span className="vi-option__icon">{opt.icon}</span>}
                  <span className="vi-option__text">
                    <span className="vi-option__label">{opt.label}</span>
                    {opt.hint && <span className="vi-option__hint">{opt.hint}</span>}
                  </span>
                  {isSel && <Check size={15} className="vi-option__check" aria-hidden="true" />}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

function firstEnabled(options, start, step) {
  const n = options.length;
  if (!n) return -1;
  let i = Math.max(0, Math.min(n - 1, start));
  for (let k = 0; k < n; k += 1) {
    if (!options[i]?.disabled) return i;
    i += step;
    if (i < 0 || i >= n) break;
  }
  return Math.max(0, Math.min(n - 1, start - step));
}

export default ViSelect;
