import React, { useState } from "react";
import { http } from "../../../lib/http.js";
import { Input } from "../../../components/ui/Input.jsx";
import { Button } from "../../../components/ui/Button.jsx";
import { User, CheckCircle2, Shield, Crown, Sparkles, X, KeyRound, Target, LayoutGrid } from "lucide-react";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import metaLogoImg from "../../../assets/mobile.png";
import shopifyLogoImg from "../../../assets/shopify.png";

/**
 * Profile Page Component.
 * Displays User Profile Info and Role Upgrade Flow.
 */
export const Profile = ({ user, setUser }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [upgradeKey, setUpgradeKey] = useState("");
  const [modalError, setModalError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  const isAdmin = user?.role === "admin";

  const handleOpenModal = () => {
    setUpgradeKey("");
    setModalError("");
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    setUpgradeKey("");
    setModalError("");
  };

  const handleUpgradeRole = async (e) => {
    e.preventDefault();
    if (!upgradeKey.trim()) {
      setModalError("Please enter your administrator access key.");
      return;
    }

    try {
      setIsSubmitting(true);
      setModalError("");

      const res = await http.post("/profile/upgrade-role", {
        key: upgradeKey.trim(),
      });

      if (res.data && res.data.user) {
        if (setUser) {
          setUser(res.data.user);
        }

        setIsModalOpen(false);
        setUpgradeKey("");
        const msg = res.data.user?.isRootAdmin
          ? "Account successfully designated as Root Administrator!"
          : "Account role upgraded to Administrator successfully!";
        setSuccessMessage(msg);
        setTimeout(() => setSuccessMessage(""), 5000);
      }
    } catch (err) {
      setModalError(err.message || "Invalid administrator access key.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="vi-page vi-page--narrow">
      <PageHeader title="Profile" subtitle="Your account details and how the sidebar looks for you." />

      {successMessage && (
        <div className="vi-alert vi-alert--info" role="status">
          <CheckCircle2 size={16} />
          <span>{successMessage}</span>
        </div>
      )}

      <section className="vi-card vi-profile">
        <div className="vi-profile__hero">
          <span className="vi-avatar vi-avatar--xl">{user?.name ? user.name.charAt(0).toUpperCase() : <User size={26} />}</span>
          <div className="vi-profile__who">
            <div className="vi-row" style={{ gap: 10 }}>
              <h2 className="vi-profile__name">{user?.name || "Vytalis user"}</h2>
              {user?.role === "root_admin" || user?.isRootAdmin ? (
                <span className="vi-badge vi-badge--info">
                  <Crown size={12} /> Root admin
                </span>
              ) : user?.role === "admin" ? (
                <span className="vi-badge vi-badge--info">
                  <Shield size={12} /> Admin
                </span>
              ) : user?.role === "member" ? (
                <span className="vi-badge">Member</span>
              ) : (
                <span className="vi-badge">Client</span>
              )}
            </div>
            <span className="vi-profile__email">{user?.email || "—"}</span>
          </div>
        </div>
        <div className="vi-kv vi-kv--flat">
          <div className="vi-kv__row">
            <span className="vi-kv__key">Plan</span>
            <span className="vi-kv__val vi-row" style={{ gap: 6, justifyContent: "flex-end" }}>
              <Sparkles size={14} style={{ color: "var(--vi-blue)" }} /> Vytalis Intelligence Pro
            </span>
          </div>
          <div className="vi-kv__row">
            <span className="vi-kv__key">Account status</span>
            <span className="vi-kv__val">
              <span className="vi-badge vi-badge--positive">
                <span className="vi-badge__dot" /> Active
              </span>
            </span>
          </div>
        </div>
      </section>

      <SidebarNavigationPreferences user={user} setUser={setUser} />
    </div>
  );
};

const SidebarNavigationPreferences = ({ user, setUser }) => {
  const hiddenFeatures = Array.isArray(user?.preferences?.hiddenFeatures)
    ? user.preferences.hiddenFeatures
    : [];

  const [savingKey, setSavingKey] = useState(null);

  const features = [
    { key: "meta", label: "Meta Ads", perm: "meta.view" },
    { key: "shopify", label: "Shopify", perm: "shopify.view" },
    { key: "attribution", label: "Attribution", perm: "attribution.view" },
    { key: "overview", label: "Overview", perm: "dashboard.view" },
  ];

  const handleToggleHide = async (featureKey) => {
    let nextHidden;
    if (hiddenFeatures.includes(featureKey)) {
      nextHidden = hiddenFeatures.filter((k) => k !== featureKey);
    } else {
      nextHidden = [...hiddenFeatures, featureKey];
    }

    try {
      setSavingKey(featureKey);
      const res = await http.put("/profile/navigation-preferences", {
        hiddenFeatures: nextHidden,
      });
      if (res.data && setUser) {
        setUser((prev) => ({
          ...prev,
          preferences: {
            ...(prev?.preferences || {}),
            hiddenFeatures: nextHidden,
          },
        }));
      }
    } catch (err) {
      alert("Failed to update navigation preference: " + (err.message || "Unknown error"));
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <section className="vi-group">
      <h3 className="vi-group__title">Sidebar</h3>
      <p className="vi-caption" style={{ margin: "-4px 0 4px" }}>
        Hiding a section only removes it from your sidebar. Your access, and your ability to grant it to others, stay the same.
      </p>
      <div className="vi-list">
        {features.map((item) => {
          const isHidden = hiddenFeatures.includes(item.key);
          const isSaving = savingKey === item.key;
          return (
            <div key={item.key} className="vi-list__row">
              <span className="vi-list__icon">{FEATURE_ICONS[item.key]}</span>
              <span className="vi-list__text">
                <span className="vi-list__title">{item.label}</span>
                <span className="vi-list__desc">{isSaving ? "Saving…" : isHidden ? "Hidden — still reachable by direct link" : "Shown in sidebar"}</span>
              </span>
              <button
                type="button"
                role="switch"
                className="vi-switch"
                aria-checked={!isHidden}
                aria-label={`Show ${item.label} in sidebar`}
                onClick={() => handleToggleHide(item.key)}
                disabled={isSaving}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
};

const FEATURE_ICONS = {
  meta: <img src={metaLogoImg} alt="" width={16} height={16} />,
  shopify: <img src={shopifyLogoImg} alt="" width={16} height={16} />,
  attribution: <Target size={16} />,
  overview: <LayoutGrid size={16} />,
};

export default Profile;
