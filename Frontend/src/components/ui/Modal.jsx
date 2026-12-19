import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

/**
 * Generic Modal UI Primitive.
 * Overlay: rgba(15, 23, 42, 0.35) or customizable, Modal: #FFFFFF, Radius: 12px/16px.
 */
export const Modal = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = "500px",
  width = "calc(100% - 32px)",
  borderRadius = "var(--vi-r-xl)",
  border = "none",
  padding = "24px",
  backdropColor = "rgba(11, 15, 23, 0.36)",
  backdropFilter = "blur(2px)",
  boxShadow = "0 30px 80px -20px rgba(11, 15, 23, 0.35)",
  showCloseButton = true,
  ariaLabelledBy,
  ariaDescribedBy,
  triggerRef,
  initialFocusRef,
  headerContent,
}) => {
  const modalRef = useRef(null);
  const previousActiveElement = useRef(null);

  useEffect(() => {
    if (!isOpen) return;

    // Save previous active element for focus restoration
    previousActiveElement.current = document.activeElement;

    // Move focus into the modal
    const timer = setTimeout(() => {
      if (initialFocusRef && initialFocusRef.current) {
        initialFocusRef.current.focus();
      } else if (modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length > 0) {
          focusableElements[0].focus();
        } else {
          modalRef.current.focus();
        }
      }
    }, 20);

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === "Tab" && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;

        const firstElement = focusables[0];
        const lastElement = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);

      // Restore focus to trigger or previous active element upon close
      const restoreTarget = (triggerRef && triggerRef.current) || previousActiveElement.current;
      if (restoreTarget && typeof restoreTarget.focus === "function") {
        restoreTarget.focus();
      }
    };
  }, [isOpen, onClose, initialFocusRef, triggerRef]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: backdropColor,
        backdropFilter: backdropFilter,
        WebkitBackdropFilter: backdropFilter,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: "16px",
      }}
      className="vytalis-backdrop-animate vi-modal-backdrop"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        tabIndex={-1}
        className="vytalis-modal-animate"
        style={{
          backgroundColor: "var(--vi-surface)",
          borderRadius: borderRadius,
          border: border,
          padding: padding,
          maxWidth: maxWidth,
          width: width,
          boxShadow: boxShadow,
          outline: "none",
          maxHeight: "calc(100vh - 32px)",
          overflowY: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {headerContent ? (
          headerContent
        ) : (
          title && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "18px",
              }}
            >
              <h3
                id={ariaLabelledBy}
                className="vi-dialog__title"
              >
                {title}
              </h3>
              {showCloseButton && (
                <button
                  onClick={onClose}
                  aria-label="Close dialog"
                  className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          )
        )}
        <div>{children}</div>
      </div>
    </div>
  );
};

export default Modal;

