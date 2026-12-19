import React from "react";
import { LogOut } from "lucide-react";
import { ConfirmDialog } from "../ui/dialog.jsx";

/**
 * Sign-out confirmation. Same contract as before (isOpen, onClose, onConfirm, isLoggingOut);
 * `triggerRef` is accepted for compatibility (focus returns to the element that opened the dialog).
 */
// eslint-disable-next-line no-unused-vars
export const LogoutConfirmationModal = ({ isOpen, onClose, onConfirm, isLoggingOut = false, triggerRef }) => (
  <ConfirmDialog
    open={isOpen}
    onClose={onClose}
    onConfirm={() => {
      if (!isLoggingOut) onConfirm();
    }}
    title="Sign out of Vytalis?"
    description="You'll need your email and password to sign back in. Saved views and preferences stay as they are."
    confirmLabel="Sign out"
    busyLabel="Signing out…"
    icon={<LogOut size={18} />}
    busy={isLoggingOut}
  />
);

export default LogoutConfirmationModal;
