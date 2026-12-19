import React from "react";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "../../../components/ui/dialog.jsx";
import CopyText from "../../../components/ui/copy-text.jsx";

/** Confirmation before removing a Meta ad account from Vytalis. */
export const MetaAccountDeleteModal = ({ isOpen, onClose, onConfirm, account = null, isDeleting = false, error = null }) => {
  if (!account) return null;
  return (
    <ConfirmDialog
      open={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      title="Remove this Meta account?"
      description="Its dashboards will stop loading in Vytalis. Nothing is deleted in Meta, and you can connect it again later."
      confirmLabel="Remove account"
      busyLabel="Removing…"
      icon={<Trash2 size={18} />}
      busy={isDeleting}
      error={error}
    >
      <div className="vi-kv">
        <div className="vi-kv__row">
          <span className="vi-kv__key">Account</span>
          <span className="vi-kv__val">{account.accountName}</span>
        </div>
        <div className="vi-kv__row">
          <span className="vi-kv__key">ID</span>
          <span className="vi-kv__val">
            <CopyText value={String(account.accountId)} label="Account ID" />
          </span>
        </div>
      </div>
    </ConfirmDialog>
  );
};

export default MetaAccountDeleteModal;
