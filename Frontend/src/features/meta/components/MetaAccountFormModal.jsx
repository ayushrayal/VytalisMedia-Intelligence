import React, { useState, useEffect } from "react";
import Dialog from "../../../components/ui/dialog.jsx";
import metaLogoImg from "../../../assets/mobile.png";
import Input from "../../../components/ui/Input.jsx";
import Button from "../../../components/ui/Button.jsx";

/**
 * MetaAccountFormModal component for adding or editing a Meta Ad Account.
 */
export const MetaAccountFormModal = ({
  isOpen,
  onClose,
  onSubmit,
  initialData = null,
  isSubmitting = false,
  error = null,
}) => {
  const [accountName, setAccountName] = useState("");
  const [accountId, setAccountId] = useState("");
  const [localError, setLocalError] = useState("");

  const isEditMode = Boolean(initialData);

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setAccountName(initialData.accountName || "");
        setAccountId(initialData.accountId || "");
      } else {
        setAccountName("");
        setAccountId("");
      }
      setLocalError("");
    }
  }, [isOpen, initialData]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanName = accountName.trim();
    const cleanId = accountId.trim();

    if (!cleanName || !cleanId) {
      setLocalError("Both Account Name and Meta Ad Account ID are required.");
      return;
    }

    setLocalError("");
    onSubmit({ accountName: cleanName, accountId: cleanId });
  };

  const displayError = localError || error;

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      closeDisabled={isSubmitting}
      icon={<img src={metaLogoImg} alt="" width={20} height={20} />}
      tone="neutral"
      title={isEditMode ? "Edit Meta account" : "Connect a Meta ad account"}
      description={isEditMode ? "Update the name or ID used for this ad account." : "Add an ad account so its campaigns appear across Vytalis."}
      width={480}
    >
      <form onSubmit={handleSubmit} className="vi-stack" noValidate={false}>
        {displayError && (
          <div className="vi-alert vi-alert--error" role="alert">
            {displayError}
          </div>
        )}
        <Input label="Account name" placeholder="e.g. Vytalis main ads" value={accountName} onChange={(e) => setAccountName(e.target.value)} required autoFocus />
        <Input
          label="Ad account ID"
          placeholder="e.g. 1010101010101010"
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          required
          inputMode="numeric"
          hint="Find it in Meta Business Settings → Ad accounts."
        />
        <div className="vi-dlg__foot" style={{ padding: "8px 0 2px" }}>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            {isEditMode ? "Save changes" : "Connect account"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};

export default MetaAccountFormModal;
