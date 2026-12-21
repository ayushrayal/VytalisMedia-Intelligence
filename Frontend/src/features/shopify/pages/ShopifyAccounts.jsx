import React, { useState, useEffect, useCallback } from "react";
import { http } from "../../../lib/http.js";
import { getErrorMessage } from "../../../utils/error.js";
import Button from "../../../components/ui/Button.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import Input from "../../../components/ui/Input.jsx";
import Dialog, { ConfirmDialog } from "../../../components/ui/dialog.jsx";
import AccountCard from "../../../components/shared/account-card.jsx";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import shopifyLogoImg from "../../../assets/shopify.png";
import { Plus, Trash2 } from "lucide-react";
import { useAccount } from "../../../context/AccountContext.jsx";

export const ShopifyAccounts = () => {
  const { refetchAccounts } = useAccount();
  const [accounts, setAccounts] = useState([]);
  const [activeAccount, setActiveAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);

  // Form Modal States
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [shopName, setShopName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  // Delete Modal States
  const [deleteTargetAccount, setDeleteTargetAccount] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Switching state
  const [switchingId, setSwitchingId] = useState(null);

  const fetchAccounts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await http.get("/shopify/accounts");
      if (res.data) {
        setAccounts(res.data.accounts || []);
        setActiveAccount(res.data.activeShopifyAccount || null);
        refetchAccounts();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [refetchAccounts]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  // Set Active Shopify Store
  const handleSetActive = async (targetAccountName) => {
    try {
      setSwitchingId(targetAccountName);
      const res = await http.patch("/shopify/accounts/active", { accountName: targetAccountName });
      if (res.data) {
        setActiveAccount(res.data.activeShopifyAccount);
        await fetchAccounts();
      }
    } catch (err) {
      alert(`Failed to set active account: ${getErrorMessage(err)}`);
    } finally {
      setSwitchingId(null);
    }
  };

  // Submit Add / Edit Form
  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (!shopName || !accountName) {
      setFormError("Both Shop Name and myshopify.com Store Domain are required.");
      return;
    }

    try {
      setFormSubmitting(true);
      setFormError(null);

      if (editingAccount) {
        // Update mode
        await http.patch(`/shopify/accounts/${encodeURIComponent(editingAccount.accountName)}`, {
          shopName,
          accountName,
        });
      } else {
        // Add mode
        await http.post("/shopify/accounts", { shopName, accountName });
      }

      setIsFormOpen(false);
      setEditingAccount(null);
      setShopName("");
      setAccountName("");
      await fetchAccounts();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setFormSubmitting(false);
    }
  };

  // Perform Account Deletion
  const handleConfirmDelete = async () => {
    if (!deleteTargetAccount) return;

    try {
      setIsDeleting(true);
      await http.delete(`/shopify/accounts/${encodeURIComponent(deleteTargetAccount.accountName)}`);
      setDeleteTargetAccount(null);
      await fetchAccounts();
    } catch (err) {
      alert(`Failed to delete account: ${getErrorMessage(err)}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const openAdd = () => {
    setEditingAccount(null);
    setShopName("");
    setAccountName("");
    setFormError(null);
    setIsFormOpen(true);
  };
  const openEdit = (acc) => {
    setEditingAccount(acc);
    setShopName(acc.shopName);
    setAccountName(acc.accountName);
    setFormError(null);
    setIsFormOpen(true);
  };

  return (
    <div className="vi-page">
      <PageHeader
        title="Shopify stores"
        subtitle="The stores Vytalis reads orders and products from. The store in use drives every Shopify dashboard."
        actions={
          <Button onClick={openAdd}>
            <Plus size={16} /> Connect store
          </Button>
        }
      />

      {isDisplayLoading ? (
        <div className="vi-stack vi-stack--lg">
          <ContextualLoader isLoading={loading} failed={Boolean(error)} onComplete={handleComplete} section="shopify-accounts" minHeight="auto" />
          <div className="vi-grid vi-grid--cards">
            <Skeleton height="210px" />
            <Skeleton height="210px" />
          </div>
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={fetchAccounts} />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No Shopify store connected"
          description="Connect your myshopify.com domain to see sales, orders, products and customers."
          action={
            <Button onClick={openAdd}>
              <Plus size={16} /> Connect store
            </Button>
          }
        />
      ) : (
        <>
          <div className="vi-banner">
            <span className="vi-banner__icon" style={{ background: "#eef7e9" }}>
              <img src={shopifyLogoImg} alt="" width={20} height={20} />
            </span>
            <div className="vi-banner__text">
              <div className="vi-banner__title">Shopify</div>
              <div className="vi-banner__desc">Choose which store to use. Switching updates every Shopify page.</div>
            </div>
            <div className="vi-banner__metric">
              <b>{accounts.length}</b>
              <span>{accounts.length === 1 ? "store" : "stores"}</span>
            </div>
          </div>
          <div className="vi-grid vi-grid--cards">
            {accounts.map((acc) => (
              <AccountCard
                key={acc.accountName}
                logo={<img src={shopifyLogoImg} alt="" />}
                name={acc.shopName || acc.accountName}
                idLabel="Domain"
                idValue={acc.accountName}
                facts={[{ label: "Platform", value: "Shopify" }]}
                isActive={acc.accountName === activeAccount}
                busy={switchingId === acc.accountName}
                onSetActive={() => handleSetActive(acc.accountName)}
                onEdit={() => openEdit(acc)}
                onDelete={() => setDeleteTargetAccount(acc)}
              />
            ))}
            <button type="button" className="vi-acct vi-acct--add" onClick={openAdd}>
              <span className="vi-acct__plus">
                <Plus size={18} />
              </span>
              <span style={{ fontSize: 14, fontWeight: 600 }}>Connect another store</span>
            </button>
          </div>
        </>
      )}

      <Dialog
        open={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        closeDisabled={formSubmitting}
        icon={<img src={shopifyLogoImg} alt="" width={20} height={20} />}
        tone="neutral"
        title={editingAccount ? "Edit store" : "Connect a Shopify store"}
        description={editingAccount ? "Update the name or domain for this store." : "Add a store so its orders and products appear across Vytalis."}
        width={480}
      >
        <form onSubmit={handleSubmitForm} className="vi-stack">
          {formError && (
            <div className="vi-alert vi-alert--error" role="alert">
              {formError}
            </div>
          )}
          <Input label="Store name" placeholder="e.g. My store" value={shopName} onChange={(e) => setShopName(e.target.value)} required autoFocus />
          <Input
            label="Store domain"
            placeholder="storename.myshopify.com"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            required
            hint="Use the .myshopify.com domain, not a custom domain."
          />
          <div className="vi-dlg__foot" style={{ padding: "8px 0 2px" }}>
            <Button type="button" variant="secondary" onClick={() => setIsFormOpen(false)} disabled={formSubmitting}>
              Cancel
            </Button>
            <Button type="submit" isLoading={formSubmitting}>
              {editingAccount ? "Save changes" : "Connect store"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTargetAccount)}
        onClose={() => setDeleteTargetAccount(null)}
        onConfirm={handleConfirmDelete}
        title="Disconnect this store?"
        description="Its dashboards will stop loading in Vytalis. Nothing changes in Shopify, and you can connect it again later."
        confirmLabel="Disconnect store"
        busyLabel="Disconnecting…"
        icon={<Trash2 size={18} />}
        busy={isDeleting}
      >
        {deleteTargetAccount && (
          <div className="vi-kv">
            <div className="vi-kv__row">
              <span className="vi-kv__key">Store</span>
              <span className="vi-kv__val">{deleteTargetAccount.shopName || deleteTargetAccount.accountName}</span>
            </div>
            <div className="vi-kv__row">
              <span className="vi-kv__key">Domain</span>
              <span className="vi-kv__val vi-mono">{deleteTargetAccount.accountName}</span>
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
};

export default ShopifyAccounts;
