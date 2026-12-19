import React from "react";
import { Check, Pencil, Trash2 } from "lucide-react";
import CopyText from "../ui/copy-text.jsx";

/**
 * Integration account card (Meta ad account, Shopify store). Same actions as before:
 * set active, edit, delete. Only real account fields are shown.
 */
export function AccountCard({ logo, name, idLabel, idValue, facts = [], isActive, onSetActive, onEdit, onDelete, busy, activeText = "Active" }) {
  return (
    <article className={`vi-acct${isActive ? " is-active" : ""}`} aria-current={isActive || undefined}>
      <div className="vi-acct__head">
        <span className="vi-acct__logo">{logo}</span>
        <div className="vi-acct__id">
          <h3 className="vi-acct__name" title={name}>
            {name}
          </h3>
          {idValue && (
            <div className="vi-acct__sub">
              <span>{idLabel}</span>
              <CopyText value={String(idValue)} label={idLabel} />
            </div>
          )}
        </div>
        {isActive ? (
          <span className="vi-badge vi-badge--positive">
            <span className="vi-badge__dot" /> {activeText}
          </span>
        ) : (
          <span className="vi-badge">
            <span className="vi-badge__dot" /> Connected
          </span>
        )}
      </div>

      {facts.length > 0 && (
        <div className="vi-acct__facts">
          {facts.map((f) => (
            <div key={f.label} className="vi-acct__fact">
              <span>{f.label}</span>
              <b>{f.value}</b>
            </div>
          ))}
        </div>
      )}

      <div className="vi-acct__foot">
        {isActive ? (
          <span className="vi-acct__selected">
            <Check size={14} /> In use
          </span>
        ) : (
          <button type="button" className="vi-btn vi-btn--dark vi-btn--sm" onClick={onSetActive} disabled={busy} aria-busy={busy || undefined}>
            {busy && <span className="vi-spinner" aria-hidden="true" />}
            {busy ? "Switching…" : "Use this account"}
          </button>
        )}
        <span className="vi-spacer" />
        <button type="button" className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn" onClick={onEdit} aria-label={`Edit ${name}`} title="Edit">
          <Pencil size={15} />
        </button>
        <button type="button" className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn vi-acct__delete" onClick={onDelete} aria-label={`Delete ${name}`} title="Delete">
          <Trash2 size={15} />
        </button>
      </div>
    </article>
  );
}

export default AccountCard;
