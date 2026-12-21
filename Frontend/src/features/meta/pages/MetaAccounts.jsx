import React, { useState, useEffect, useCallback } from "react";
import { Plus } from "lucide-react";
import metaLogoImg from "../../../assets/mobile.png";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import Button from "../../../components/ui/Button.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import MetaAccountCard from "../components/MetaAccountCard.jsx";
import MetaAccountFormModal from "../components/MetaAccountFormModal.jsx";
import MetaAccountDeleteModal from "../components/MetaAccountDeleteModal.jsx";
import {
  getMetaAccounts,
  addMetaAccount,
  updateMetaAccount,
  deleteMetaAccount,
  setActiveMetaAccount,
} from "../services/meta.api.js";
import { getErrorMessage } from "../../../utils/error.js";
import { useAccount } from "../../../context/AccountContext.jsx";

export const MetaAccounts = () => {
  const { refetchAccounts } = useAccount();
  const [accounts, setAccounts] = useState([]);
  const [activeMetaAccount, setActiveMetaAccountState] = useState(null);
  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);

  // Modal States
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const [switchingId, setSwitchingId] = useState(null);

  const fetchAccounts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getMetaAccounts();
      if (res.data) {
        setAccounts(res.data.accounts || []);
        setActiveMetaAccountState(res.data.activeMetaAccount || null);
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

  // Handle Set Active Account
  const handleSetActive = async (accountId) => {
    try {
      setSwitchingId(accountId);
      const res = await setActiveMetaAccount(accountId);
      if (res.data) {
        setActiveMetaAccountState(res.data.activeMetaAccount);
        // Refresh full accounts list to ensure synced state
        await fetchAccounts();
      }
    } catch (err) {
      alert(`Failed to set active account: ${getErrorMessage(err)}`);
    } finally {
      setSwitchingId(null);
    }
  };

  // Handle Add/Edit Form Submit
  const handleFormSubmit = async ({ accountName, accountId }) => {
    try {
      setFormSubmitting(true);
      setFormError(null);

      if (editingAccount) {
        // Edit Mode
        const res = await updateMetaAccount(editingAccount.accountId, {
          accountName,
          accountId,
        });
        if (res.data) {
          setIsFormOpen(false);
          setEditingAccount(null);
          await fetchAccounts();
        }
      } else {
        // Add Mode
        const res = await addMetaAccount({ accountName, accountId });
        if (res.data) {
          setIsFormOpen(false);
          await fetchAccounts();
        }
      }
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setFormSubmitting(false);
    }
  };

  // Handle Delete Confirm
  const handleDeleteConfirm = async () => {
    if (!deletingAccount) return;

    try {
      setDeleteSubmitting(true);
      setDeleteError(null);

      await deleteMetaAccount(deletingAccount.accountId);
      setIsDeleteOpen(false);
      setDeletingAccount(null);
      await fetchAccounts();
    } catch (err) {
      setDeleteError(getErrorMessage(err));
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const openAdd = () => {
    setEditingAccount(null);
    setIsFormOpen(true);
  };

  return (
    <div className="vi-page">
      <PageHeader
        title="Meta accounts"
        subtitle="The ad accounts Vytalis reads from. The account in use drives every Meta dashboard."
        actions={
          <Button onClick={openAdd}>
            <Plus size={16} /> Connect account
          </Button>
        }
      />

      {isDisplayLoading ? (
        <div className="vi-stack vi-stack--lg">
          <ContextualLoader isLoading={loading} failed={Boolean(error)} onComplete={handleComplete} section="meta-accounts" minHeight="auto" />
          <div className="vi-grid vi-grid--cards">
            <Skeleton height="210px" />
            <Skeleton height="210px" />
            <Skeleton height="210px" />
          </div>
        </div>
      ) : error ? (
        <ErrorState title="Couldn't load Meta accounts" message={error} onRetry={fetchAccounts} />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No Meta account connected"
          description="Connect an ad account to see campaigns, ad sets and creatives."
          action={
            <Button onClick={openAdd}>
              <Plus size={16} /> Connect account
            </Button>
          }
        />
      ) : (
        <>
          <div className="vi-banner">
            <span className="vi-banner__icon">
              <img src={metaLogoImg} alt="" width={20} height={20} />
            </span>
            <div className="vi-banner__text">
              <div className="vi-banner__title">Meta Ads</div>
              <div className="vi-banner__desc">Choose which account to use. Switching updates every Meta page.</div>
            </div>
            <div className="vi-banner__metric">
              <b>{accounts.length}</b>
              <span>{accounts.length === 1 ? "account" : "accounts"}</span>
            </div>
          </div>
          <div className="vi-grid vi-grid--cards">
            {accounts.map((account) => (
              <MetaAccountCard
                key={account.accountId}
                account={account}
                isActive={account.accountId === activeMetaAccount}
                onSetActive={handleSetActive}
                onEdit={(acc) => {
                  setEditingAccount(acc);
                  setIsFormOpen(true);
                }}
                onDelete={(acc) => {
                  setDeletingAccount(acc);
                  setIsDeleteOpen(true);
                }}
                isSwitching={switchingId === account.accountId}
              />
            ))}
            <button type="button" className="vi-acct vi-acct--add" onClick={openAdd}>
              <span className="vi-acct__plus">
                <Plus size={18} />
              </span>
              <span style={{ fontSize: 14, fontWeight: 600 }}>Connect another account</span>
            </button>
          </div>
        </>
      )}

      {/* Add / Edit Form Modal */}
      <MetaAccountFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingAccount(null);
        }}
        onSubmit={handleFormSubmit}
        initialData={editingAccount}
        isSubmitting={formSubmitting}
        error={formError}
      />

      {/* Delete Confirmation Modal */}
      <MetaAccountDeleteModal
        isOpen={isDeleteOpen}
        onClose={() => {
          setIsDeleteOpen(false);
          setDeletingAccount(null);
        }}
        onConfirm={handleDeleteConfirm}
        account={deletingAccount}
        isDeleting={deleteSubmitting}
        error={deleteError}
      />
    </div>
  );
};

export default MetaAccounts;
