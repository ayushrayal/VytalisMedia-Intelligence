import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Monospace value with a copy button (IDs, domains). */
export function CopyText({ value, label = "Value", className = "" }) {
  const [copied, setCopied] = useState(false);
  const copy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard unavailable: ignore */
    }
  };
  return (
    <span className={`vi-copy ${className}`.trim()}>
      <span className="vi-mono vi-truncate" title={value}>
        {value}
      </span>
      <button type="button" className="vi-copy-btn" onClick={copy} aria-label={copied ? `${label} copied` : `Copy ${label}`} title={copied ? "Copied" : "Copy"}>
        {copied ? <Check size={13} style={{ color: "var(--vi-positive)" }} /> : <Copy size={13} />}
      </button>
    </span>
  );
}

export default CopyText;
