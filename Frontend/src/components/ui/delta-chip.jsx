import React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

/**
 * Period-over-period change chip. Direction follows the sign of the change; colour follows the backend's
 * `performance` verdict when given ("Improved" / "Declined"), so cost metrics going up are shown in red.
 * Renders nothing when the change is unavailable.
 */
export const DeltaChip = ({ change, performance }) => {
  const n = Number(change);
  if (change === null || change === undefined || !Number.isFinite(n)) return null;
  const rounded = Math.abs(n) >= 100 ? Math.round(Math.abs(n)) : Math.abs(n).toFixed(1).replace(/\.0$/, "");
  if (n === 0) {
    return (
      <span className="vi-delta vi-delta--flat" title="No change vs previous period">
        <Minus size={12} strokeWidth={2.4} /> 0%
      </span>
    );
  }
  let good = n > 0;
  if (performance === "Improved") good = true;
  else if (performance === "Declined") good = false;
  const Arrow = n > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`vi-delta ${good ? "vi-delta--up" : "vi-delta--down"}`} title={`${n > 0 ? "Up" : "Down"} ${rounded}% vs previous period`}>
      <Arrow size={13} strokeWidth={2.4} aria-hidden="true" />
      {rounded}%
    </span>
  );
};

export default DeltaChip;
