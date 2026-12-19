import React, { useState, useEffect, useCallback } from "react";

import { http } from "../../../lib/http.js";
import { getErrorMessage } from "../../../utils/error.js";
import { PERMISSION_KEYS, PERMISSION_LABELS } from "../../../config/permission-registry.js";
import { Shield, Lock, Globe, Check, AlertCircle, Save, X } from "lucide-react";

/**
 * Categorized permission keys structure for Matrix UI
 */
const PERMISSION_SECTIONS = [
  {
    category: "Dashboard",
    keys: [PERMISSION_KEYS.DASHBOARD_VIEW],
  },
  {
    category: "Meta Analytics",
    keys: [
      PERMISSION_KEYS.META_VIEW,
      PERMISSION_KEYS.META_OVERVIEW,
      PERMISSION_KEYS.META_CAMPAIGNS,
      PERMISSION_KEYS.META_ADSETS,
      PERMISSION_KEYS.META_CREATIVES,
      PERMISSION_KEYS.META_WINNING_CREATIVES,
      PERMISSION_KEYS.META_POOR_PERFORMERS,
      PERMISSION_KEYS.META_AUDIENCE,
      PERMISSION_KEYS.META_PLACES,
      PERMISSION_KEYS.META_COMPARE,
    ],
  },
  {
    category: "Shopify Analytics",
    keys: [
      PERMISSION_KEYS.SHOPIFY_VIEW,
      PERMISSION_KEYS.SHOPIFY_OVERVIEW,
      PERMISSION_KEYS.SHOPIFY_ORDERS,
      PERMISSION_KEYS.SHOPIFY_PRODUCTS,
      PERMISSION_KEYS.SHOPIFY_CUSTOMERS,
      PERMISSION_KEYS.SHOPIFY_COHORTS,
      PERMISSION_KEYS.SHOPIFY_LOCATION,
      PERMISSION_KEYS.SHOPIFY_INVENTORY,
      PERMISSION_KEYS.SHOPIFY_COMPARE,
    ],
  },
  {
    category: "Attribution Engine",
    keys: [PERMISSION_KEYS.ATTRIBUTION_VIEW],
  },
  {
    category: "User Management",
    keys: [
      PERMISSION_KEYS.USER_MANAGEMENT_ADMINS,
      PERMISSION_KEYS.USER_MANAGEMENT_CLIENTS,
      PERMISSION_KEYS.USER_MANAGEMENT_MEMBERS,
    ],
  },
];

const ALL_PERMISSION_KEYS = Object.values(PERMISSION_KEYS);

/**
 * Safely parses any permission structure (Array, Object Map, Map, or EffectivePermissions object)
 * into a key-boolean dictionary: { "permission.key": boolean }.
 */
const parsePermissionsStructure = (structure) => {
  const result = {};
  if (!structure) return result;

  // CASE 1: Array format [{ key: "meta.campaigns", allowed: true }]
  if (Array.isArray(structure)) {
    structure.forEach((entry) => {
      if (entry && entry.key && ALL_PERMISSION_KEYS.includes(entry.key)) {
        const val = typeof entry.allowed === "object" && entry.allowed !== null
          ? entry.allowed.allowed
          : entry.allowed;
        result[entry.key] = Boolean(val);
      }
    });
    return result;
  }

  // CASE 4: Map instance
  if (typeof structure.get === "function" && typeof structure.forEach === "function") {
    structure.forEach((val, key) => {
      if (ALL_PERMISSION_KEYS.includes(key)) {
        const boolVal = typeof val === "object" && val !== null ? val.allowed : val;
        result[key] = Boolean(boolVal);
      }
    });
    return result;
  }

  // CASE 2 & 3: Object map { "meta.campaigns": true } OR { "meta.campaigns": { allowed: true } }
  if (typeof structure === "object") {
    Object.entries(structure).forEach(([key, val]) => {
      if (ALL_PERMISSION_KEYS.includes(key)) {
        let boolVal = false;
        if (typeof val === "object" && val !== null) {
          boolVal = Boolean(val.allowed);
        } else {
          boolVal = Boolean(val);
        }
        result[key] = boolVal;
      }
    });
    return result;
  }

  return result;
};

export const UserPermissionsModal = ({
  isOpen,
  onClose,
  targetUser,
  currentUser,
  onPermissionsUpdated,
  customEndpoint,
}) => {
  const isViewerRootAdmin = Boolean(currentUser?.role === "root_admin" || currentUser?.isRootAdmin === true);

  const [activeTab, setActiveTab] = useState("matrix"); // "matrix" | "global"
  const [assignedPermissions, setAssignedPermissions] = useState({});
  const [initialAssignedPermissions, setInitialAssignedPermissions] = useState({});
  const [globalDeniedPermissions, setGlobalDeniedPermissions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const loadPermissionsData = useCallback(async () => {
    if (!targetUser) return;
    try {
      setLoading(true);
      setError("");

      const initialMap = {};
      ALL_PERMISSION_KEYS.forEach((key) => {
        initialMap[key] = false;
      });

      // 1. Try parsing targetUser.assignedPermissions (Array, Map, or Object Map)
      const parsedAssigned = parsePermissionsStructure(targetUser.assignedPermissions);
      const assignedKeys = Object.keys(parsedAssigned);

      if (assignedKeys.length > 0) {
        Object.assign(initialMap, parsedAssigned);
      } else if (targetUser.effectivePermissions) {
        // 2. Fallback to targetUser.effectivePermissions if assignedPermissions is missing/empty
        const parsedEffective = parsePermissionsStructure(targetUser.effectivePermissions);
        Object.assign(initialMap, parsedEffective);
      }

      setAssignedPermissions(initialMap);
      setInitialAssignedPermissions({ ...initialMap });

      if (isViewerRootAdmin) {
        try {
          const res = await http.get("/admin/global-settings");
          if (res.data?.globalSettings?.globalDeniedPermissions) {
            setGlobalDeniedPermissions(res.data.globalSettings.globalDeniedPermissions);
          }
        } catch (e) {
          // non-fatal
        }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [targetUser, isViewerRootAdmin]);

  useEffect(() => {
    if (isOpen && targetUser) {
      loadPermissionsData();
    }
  }, [isOpen, targetUser, loadPermissionsData]);

  if (!isOpen || !targetUser) return null;

  const handleToggleAssigned = (key) => {
    setAssignedPermissions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleToggleGlobalDeny = (key) => {
    setGlobalDeniedPermissions((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleSavePermissions = async () => {
    try {
      setSaving(true);
      setError("");

      if (activeTab === "global" && isViewerRootAdmin) {
        const res = await http.patch("/admin/global-settings", {
          globalDeniedPermissions,
        });
        if (res.data) {
          setFeedback("Global system restrictions updated successfully.");
          setTimeout(() => setFeedback(""), 3500);
        }
      } else {
        // Dirty-state tracking: Send ONLY keys modified during current editing session
        const dirtyPermissions = {};
        Object.keys(assignedPermissions).forEach((key) => {
          const currentVal = Boolean(assignedPermissions[key]);
          const initialVal = Boolean(initialAssignedPermissions[key]);
          if (currentVal !== initialVal) {
            dirtyPermissions[key] = currentVal;
          }
        });

        if (Object.keys(dirtyPermissions).length === 0) {
          setFeedback("No permission changes detected.");
          setTimeout(() => {
            setFeedback("");
            onClose();
          }, 1000);
          return;
        }

        const endpoint = customEndpoint || `/admin/users/${targetUser._id}/permissions`;
        const res = await http.patch(endpoint, {
          permissions: dirtyPermissions,
        });
        if (res.data && res.data.user) {
          const freshAssigned = parsePermissionsStructure(res.data.user.assignedPermissions);
          const fullUpdatedMap = { ...assignedPermissions, ...freshAssigned };
          setAssignedPermissions(fullUpdatedMap);
          setInitialAssignedPermissions({ ...fullUpdatedMap });

          if (onPermissionsUpdated) {
            onPermissionsUpdated(res.data.user);
          }
          setFeedback(`Permissions updated for ${targetUser.name}`);
          setTimeout(() => {
            setFeedback("");
            onClose();
          }, 1500);
        }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="vi-modal-shell" onClick={() => !saving && onClose()}>
      <div className="vi-modal-card" style={{ maxWidth: 680, padding: 0, overflow: "hidden" }} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "20px 24px",
            borderBottom: "1px solid var(--vi-border-strong)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "var(--vi-surface-hover)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "var(--vi-r-sm)",
                backgroundColor: "rgba(10, 132, 255, 0.1)",
                color: "var(--vi-blue)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Shield size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: "17px", fontWeight: "700", color: "var(--vi-text)" }}>
                Permissions · {targetUser.name}
              </h2>
              <p style={{ margin: 0, fontSize: "12px", color: "var(--vi-text-2)" }}>
                Role: <span style={{ fontWeight: "600", textTransform: "capitalize" }}>{targetUser.role}</span> | Email: {targetUser.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "var(--vi-r-sm)",
              border: "1px solid var(--vi-border-strong)",
              backgroundColor: "var(--vi-surface)",
              color: "var(--vi-text-2)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab Selection (Matrix vs Global System Controls for Root Admin) */}
        {isViewerRootAdmin && (
          <div style={{ display: "flex", borderBottom: "1px solid var(--vi-border-strong)", backgroundColor: "var(--vi-surface)", padding: "0 24px" }}>
            <button
              type="button"
              onClick={() => setActiveTab("matrix")}
              style={{
                padding: "12px 16px",
                border: "none",
                borderBottom: activeTab === "matrix" ? "2px solid #0A84FF" : "2px solid transparent",
                backgroundColor: "transparent",
                color: activeTab === "matrix" ? "#0A84FF" : "#64748B",
                fontSize: "13px",
                fontWeight: "600",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Shield size={14} /> This user
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("global")}
              style={{
                padding: "12px 16px",
                border: "none",
                borderBottom: activeTab === "global" ? "2px solid #7C3AED" : "2px solid transparent",
                backgroundColor: "transparent",
                color: activeTab === "global" ? "#7C3AED" : "#64748B",
                fontSize: "13px",
                fontWeight: "600",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Globe size={14} /> Global restrictions
            </button>
          </div>
        )}

        {/* Modal Feedback & Errors */}
        {feedback && (
          <div style={{ padding: "10px 24px", backgroundColor: "rgba(16, 185, 129, 0.1)", color: "var(--vi-positive)", fontSize: "13px", fontWeight: "600", display: "flex", alignItems: "center", gap: "8px" }}>
            <Check size={16} /> {feedback}
          </div>
        )}
        {error && (
          <div style={{ padding: "10px 24px", backgroundColor: "rgba(239, 68, 68, 0.1)", color: "var(--vi-negative)", fontSize: "13px", fontWeight: "600", display: "flex", alignItems: "center", gap: "8px" }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {/* Content Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
          {activeTab === "matrix" ? (
            /* USER PERMISSION MATRIX */
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              {PERMISSION_SECTIONS.map((section) => {
                // Filter keys in section strictly by viewer's (currentUser) authority ceiling
                const authorizedKeys = section.keys.filter((key) => {
                  if (isViewerRootAdmin) return true;

                  // 1. Primary check: Manager's effectivePermissions calculated by backend
                  if (currentUser?.effectivePermissions && currentUser.effectivePermissions[key]) {
                    return Boolean(currentUser.effectivePermissions[key].allowed);
                  }

                  // 2. Fallback check: Manager's assignedPermissions map/array
                  if (currentUser?.assignedPermissions) {
                    if (Array.isArray(currentUser.assignedPermissions)) {
                      const entry = currentUser.assignedPermissions.find((p) => p && p.key === key);
                      if (entry) return Boolean(entry.allowed);
                    } else if (typeof currentUser.assignedPermissions === "object") {
                      if (key in currentUser.assignedPermissions) {
                        return Boolean(currentUser.assignedPermissions[key]);
                      }
                    }
                  }

                  return false;
                });

                if (authorizedKeys.length === 0) return null;

                return (
                  <div key={section.category} style={{ border: "1px solid var(--vi-border-strong)", borderRadius: "var(--vi-r-lg)", overflow: "hidden" }}>
                    <div style={{ padding: "10px 16px", backgroundColor: "var(--vi-surface-hover)", borderBottom: "1px solid var(--vi-border-strong)", fontSize: "12px", fontWeight: "700", color: "var(--vi-text-2)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                      {section.category}
                    </div>

                    <div style={{ display: "flex", flexDirection: "column" }}>
                      {authorizedKeys.map((permKey) => {
                        const effDetail = targetUser.effectivePermissions?.[permKey] || {};
                        const isLocked = Boolean(effDetail.locked);
                        const lockReason = effDetail.lockReason;
                        const isAssigned = Boolean(assignedPermissions[permKey]);

                        let lockLabel = "";
                        if (lockReason === "disabled_by_root_admin") lockLabel = "Disabled by root admin";
                        else if (lockReason === "disabled_by_admin") lockLabel = "Disabled by admin";
                        else if (lockReason === "disabled_by_client") lockLabel = "Disabled by client";
                        else if (lockReason === "organization_disabled") lockLabel = "Organization disabled";

                        return (
                          <div
                            key={permKey}
                            style={{
                              padding: "12px 16px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "12px",
                              borderBottom: "1px solid var(--vi-surface-muted)",
                              backgroundColor: isLocked ? "#FAF5FF" : "#FFFFFF",
                            }}
                          >
                            <div>
                              <span style={{ fontSize: "13.5px", fontWeight: "600", color: "var(--vi-text)", display: "block" }}>
                                {PERMISSION_LABELS[permKey] || permKey}
                              </span>
                              <span className="vi-mono" style={{ fontSize: 11, color: "var(--vi-text-3)" }}>{permKey}</span>
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                              {isLocked ? (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "4px",
                                    padding: "4px 10px",
                                    backgroundColor: "rgba(124, 58, 237, 0.1)",
                                    color: "#7C3AED",
                                    fontSize: "11.5px",
                                    fontWeight: "700",
                                    borderRadius: "6px",
                                    border: "1px solid rgba(124, 58, 237, 0.2)",
                                  }}
                                  title="This permission is locked by a higher parent restriction. Saved toggle state is preserved."
                                >
                                  <Lock size={12} />
                                  <span>{lockLabel}</span>
                                </span>
                              ) : (
                                <button                                  type="button"                                  role="switch"                                  className="vi-switch"                                  aria-checked={isAssigned}                                  aria-label={`${PERMISSION_LABELS[permKey] || permKey}: ${isAssigned ? "on" : "off"}`}                                  onClick={() => handleToggleAssigned(permKey)}                                  />
                              )}

                              <span style={{ fontSize: 12, fontWeight: 550, minWidth: 24, color: isAssigned ? "var(--vi-blue-strong)" : "var(--vi-text-3)" }}>
                                {isAssigned ? "On" : "Off"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* GLOBAL SYSTEM RESTRICTIONS (ROOT ADMIN ONLY) */
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ padding: "12px 16px", backgroundColor: "rgba(124, 58, 237, 0.08)", border: "1px solid rgba(124, 58, 237, 0.2)", borderRadius: "var(--vi-r-sm)", color: "#6D28D9", fontSize: "13px", lineHeight: "1.4" }}>
                <strong>Root Admin Global Control:</strong> Toggling a permission OFF here globally disables effective access for ALL lower-level users system-wide without overwriting their individual saved configuration.
              </div>

              {PERMISSION_SECTIONS.map((section) => (
                <div key={section.category} style={{ border: "1px solid var(--vi-border-strong)", borderRadius: "var(--vi-r-lg)", overflow: "hidden" }}>
                  <div style={{ padding: "10px 16px", backgroundColor: "var(--vi-surface-hover)", borderBottom: "1px solid var(--vi-border-strong)", fontSize: "12px", fontWeight: "700", color: "var(--vi-text-2)", textTransform: "uppercase" }}>
                    {section.category}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {section.keys.map((permKey) => {
                      const isGloballyDenied = globalDeniedPermissions.includes(permKey);
                      return (
                        <div
                          key={permKey}
                          style={{
                            padding: "12px 16px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            borderBottom: "1px solid var(--vi-surface-muted)",
                            backgroundColor: isGloballyDenied ? "#FEF2F2" : "#FFFFFF",
                          }}
                        >
                          <div>
                            <span style={{ fontSize: "13.5px", fontWeight: "600", color: "var(--vi-text)", display: "block" }}>
                              {PERMISSION_LABELS[permKey] || permKey}
                            </span>
                            <span className="vi-mono" style={{ fontSize: 11, color: "var(--vi-text-3)" }}>{permKey}</span>
                          </div>

                          <span className="vi-row vi-row--nowrap" style={{ gap: 10 }}>                              <span style={{ fontSize: 12, fontWeight: 550, color: isGloballyDenied ? "var(--vi-negative)" : "var(--vi-positive)" }}>{isGloballyDenied ? "Denied for everyone" : "Allowed"}</span>                              <button                                type="button"                                role="switch"                                className="vi-switch vi-switch--positive"                                aria-checked={!isGloballyDenied}                                aria-label={`${PERMISSION_LABELS[permKey] || permKey} globally ${isGloballyDenied ? "denied" : "allowed"}`}                                onClick={() => handleToggleGlobalDeny(permKey)}                              />                            </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "16px 24px",
            borderTop: "1px solid var(--vi-border-strong)",
            backgroundColor: "var(--vi-surface-hover)",
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: "12px",
          }}
        >
          <button className="vi-btn vi-btn--secondary"
            type="button"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button className="vi-btn vi-btn--primary"
            type="button"
            onClick={handleSavePermissions}
            disabled={saving}
          >
            <Save size={15} />
            <span>{saving ? "Saving…" : "Save permissions"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default UserPermissionsModal;
