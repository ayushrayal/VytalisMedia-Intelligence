import React, { useId, useRef } from "react";
import { AlertTriangle, X } from "lucide-react";
import Modal from "./Modal.jsx";

/**
 * Standard dialog: icon tile, title, description, body and footer actions. Built on Modal (focus trap,
 * Escape to close, focus restore). tone: "neutral" | "blue" | "danger" for the icon tile.
 */
export function Dialog({ open, onClose, title, description, icon, tone = "blue", children, footer, width = 460, initialFocusRef, closeDisabled = false }) {
  const titleId = useId();
  const descId = useId();
  const tileClass = tone === "danger" ? "vi-icon-tile--red" : tone === "neutral" ? "" : "vi-icon-tile--blue";
  return (
    <Modal
      isOpen={open}
      onClose={closeDisabled ? () => {} : onClose}
      maxWidth={`${width}px`}
      padding="0"
      ariaLabelledBy={titleId}
      ariaDescribedBy={description ? descId : undefined}
      initialFocusRef={initialFocusRef}
      headerContent={
        <div className="vi-dlg__head">
          {icon && <span className={`vi-icon-tile ${tileClass}`.trim()} style={{ width: 40, height: 40, borderRadius: 12 }}>{icon}</span>}
          <div className="vi-dlg__heading">
            <h3 id={titleId} className="vi-dlg__title">
              {title}
            </h3>
            {description && (
              <p id={descId} className="vi-dlg__desc">
                {description}
              </p>
            )}
          </div>
          <button type="button" className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn" onClick={onClose} disabled={closeDisabled} aria-label="Close dialog">
            <X size={16} />
          </button>
        </div>
      }
    >
      {children && <div className="vi-dlg__body">{children}</div>}
      {footer && <div className="vi-dlg__foot">{footer}</div>}
    </Modal>
  );
}

/** Confirmation for destructive or important actions. Focus starts on Cancel. */
export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = "Confirm", busyLabel, cancelLabel = "Cancel", tone = "danger", icon, busy = false, error, children }) {
  const cancelRef = useRef(null);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      tone={tone}
      icon={icon || <AlertTriangle size={19} />}
      width={440}
      initialFocusRef={cancelRef}
      closeDisabled={busy}
      footer={
        <>
          <button ref={cancelRef} type="button" className="vi-btn vi-btn--secondary" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className={`vi-btn ${tone === "danger" ? "vi-btn--danger-solid" : "vi-btn--primary"}`} onClick={onConfirm} disabled={busy} aria-busy={busy || undefined}>
            {busy && <span className="vi-spinner" aria-hidden="true" />}
            {busy ? busyLabel || confirmLabel : confirmLabel}
          </button>
        </>
      }
    >
      {(error || children) && (
        <>
          {children}
          {error && (
            <div className="vi-alert vi-alert--error" role="alert">
              {error}
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}

export default Dialog;
