import React, { useState, useEffect, useCallback } from "react";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import { useOutletContext, Navigate } from "react-router-dom";
import { http } from "../../../lib/http.js";
import { getErrorMessage } from "../../../utils/error.js";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import UserPermissionsModal from "../../admin/components/UserPermissionsModal.jsx";
import Input from "../../../components/ui/Input.jsx";
import Button from "../../../components/ui/Button.jsx";
import {
  Users,
  CheckCircle2,
  RefreshCw,
  Search,
  Trash2,
  Sliders,
  UserPlus,
  AlertCircle,
  X,
} from "lucide-react";

export const ClientTeamManagement = ({ currentUser }) => {
  const outletContext = useOutletContext() || {};
  const effectiveUser = currentUser || outletContext.user || null;

  // Strict Client Role Enforcement: Only Client allowed!
  if (effectiveUser?.role !== "client") {
    if (effectiveUser?.role === "root_admin" || effectiveUser?.role === "admin" || effectiveUser?.isRootAdmin) {
      return <Navigate to="/admin/users" replace />;
    }
    return <Navigate to="/overview" replace />;
  }

  const [members, setMembers] = useState([]);
  const [quota, setQuota] = useState({ activeMembersCount: 0, memberLimit: 5 });
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, totalPages: 1, hasNextPage: false, hasPrevPage: false });
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState("");

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Modals state
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [permissionTargetUser, setPermissionTargetUser] = useState(null);
  const [userToDelete, setUserToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // New Member Form State
  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberPassword, setMemberPassword] = useState("");
  const [creatingMember, setCreatingMember] = useState(false);
  const [modalError, setModalError] = useState("");

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Fetch Client Team Members & Quota
  const fetchTeamData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params = { page, limit: 25 };
      if (debouncedSearch) params.search = debouncedSearch;

      const res = await http.get("/client/team", { params });

      const data = res.data || {};
      if (data.members) setMembers(data.members);
      if (data.pagination) setPagination(data.pagination);
      if (data.quota) setQuota(data.quota);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    fetchTeamData();
  }, [fetchTeamData]);

  // Handle Member Creation (Role is fixed to "member" server-side & client-side)
  const handleCreateMemberSubmit = async (e) => {
    e.preventDefault();
    setModalError("");

    if (!memberName.trim() || !memberEmail.trim() || !memberPassword) {
      setModalError("All fields are required.");
      return;
    }

    if (quota.activeMembersCount >= quota.memberLimit) {
      setModalError(`Maximum limit of ${quota.memberLimit} active members reached.`);
      return;
    }

    try {
      setCreatingMember(true);
      const res = await http.post("/client/team", {
        name: memberName.trim(),
        email: memberEmail.trim(),
        password: memberPassword,
      });

      if (res.data && res.data.member) {
        setFeedbackMessage(`Team Member ${memberName} created successfully.`);
        setTimeout(() => setFeedbackMessage(""), 3500);
        setMemberName("");
        setMemberEmail("");
        setMemberPassword("");
        setIsAddMemberModalOpen(false);
        fetchTeamData();
      }
    } catch (err) {
      setModalError(getErrorMessage(err));
    } finally {
      setCreatingMember(false);
    }
  };

  // Handle status toggle (active / disabled)
  const handleToggleStatus = async (user) => {
    const newStatus = user.status === "disabled" ? "active" : "disabled";
    try {
      const res = await http.patch(`/client/team/${user._id}/status`, { status: newStatus });
      if (res.data && res.data.user) {
        setFeedbackMessage(`Account status for ${user.name} set to ${newStatus}`);
        setTimeout(() => setFeedbackMessage(""), 3500);
        fetchTeamData();
      }
    } catch (err) {
      alert(`Status update failed: ${getErrorMessage(err)}`);
    }
  };

  // Handle Delete
  const confirmDeleteUser = async () => {
    if (!userToDelete) return;
    try {
      setIsDeleting(true);
      await http.delete(`/client/team/${userToDelete._id}`);
      setFeedbackMessage(`Team Member ${userToDelete.name} deleted successfully.`);
      setTimeout(() => setFeedbackMessage(""), 3500);
      setUserToDelete(null);
      fetchTeamData();
    } catch (err) {
      alert(`Delete failed: ${getErrorMessage(err)}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const formatLastActive = (dateStr) => {
    if (!dateStr) return "Never";
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const isQuotaFull = quota.activeMembersCount >= quota.memberLimit;

  return (
    <div className="vi-page">
      <PageHeader
        title="Team"
        subtitle="Manage the members of your organization."
        actions={
          <>
            <span className={`vi-chip-note${isQuotaFull ? " is-full" : ""}`}>
              {quota.activeMembersCount || 0} of {quota.memberLimit || 5} members{isQuotaFull ? " · limit reached" : ""}
            </span>
            <Button variant="secondary" onClick={fetchTeamData} disabled={loading} aria-label="Refresh">
              <RefreshCw size={15} className={loading ? "vi-spin" : ""} /> Refresh
            </Button>
            <Button
              onClick={() => {
                setModalError("");
                setIsAddMemberModalOpen(true);
              }}
              disabled={isQuotaFull}
            >
              <UserPlus size={16} /> Add member
            </Button>
          </>
        }
      />

      {/* Toast Feedback Banner */}
      {feedbackMessage && (
        <div className="vi-alert vi-alert--info" role="status">
          <CheckCircle2 size={16} />
          <span>{feedbackMessage}</span>
        </div>
      )}

      <div className="vi-search" style={{ maxWidth: 360 }}>
        <Search size={16} />
        <input type="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search team members…" aria-label="Search team members" />
      </div>

      {/* Table Content */}
      {isDisplayLoading ? (
        <div className="vi-stack vi-stack--sm">
          <ContextualLoader isLoading={loading} failed={Boolean(error)} onComplete={handleComplete} section="user-management" minHeight="auto" />
          <Skeleton height="60px" />
          <Skeleton height="60px" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={fetchTeamData} />
      ) : (
        <div className="vi-card vi-card--flush">
          <div className="vi-table-wrap vi-table-wrap--flat">
          <table className="vi-table" style={{ minWidth: 680 }}>
            <thead>
              <tr>
                <th>Member / Name</th>
                <th style={{ padding: "14px 16px" }}>Status</th>
                <th style={{ padding: "14px 16px" }}>Last Active</th>
                <th className="is-num">Actions</th>
              </tr>
            </thead>

            <tbody>
              {members.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: "32px", textAlign: "center", color: "var(--vi-text-2)" }}>
                    No team members found. Click <strong>+ Add Member</strong> to add a member.
                  </td>
                </tr>
              ) : (
                members.map((member) => (
                  <tr key={member._id}>
                    <td>
                      <div style={{ fontWeight: "700", color: "var(--vi-text)" }}>{member.name}</div>
                      <div style={{ fontSize: "12px", color: "var(--vi-text-2)" }}>{member.email}</div>
                    </td>

                    <td style={{ padding: "14px 16px" }}>
                      <span
                        style={{
                          padding: "3px 8px",
                          backgroundColor: member.status === "disabled" ? "#FEF2F2" : "#ECFDF5",
                          color: member.status === "disabled" ? "#EF4444" : "#10B981",
                          fontSize: "11px",
                          fontWeight: "700",
                          borderRadius: "6px",
                        }}
                      >
                        {member.status === "disabled" ? "Disabled" : "Active"}
                      </span>
                    </td>

                    <td style={{ color: "var(--vi-text-2)" }}>{formatLastActive(member.lastActiveAt)}</td>

                    <td className="is-num">
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                        <button
                          type="button"
                          onClick={() => setPermissionTargetUser(member)}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "6px",
                            backgroundColor: "rgba(10, 132, 255, 0.1)",
                            color: "var(--vi-blue)",
                            border: "none",
                            fontWeight: "600",
                            fontSize: "12px",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          <Sliders size={13} /> Permissions
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleStatus(member)}
                          style={{
                            padding: "6px 10px",
                            borderRadius: "6px",
                            backgroundColor: member.status === "disabled" ? "rgba(16, 185, 129, 0.1)" : "rgba(245, 158, 11, 0.1)",
                            color: member.status === "disabled" ? "#059669" : "#D97706",
                            border: "none",
                            fontWeight: "600",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          {member.status === "disabled" ? "Enable" : "Disable"}
                        </button>

                        <button
                          type="button"
                          onClick={() => setUserToDelete(member)}
                          style={{
                            padding: "6px 10px",
                            borderRadius: "6px",
                            backgroundColor: "rgba(239, 68, 68, 0.1)",
                            color: "var(--vi-negative)",
                            border: "none",
                            fontWeight: "600",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>

          {/* Pagination Controls Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justify: "space-between",
              padding: "12px 20px",
              backgroundColor: "var(--vi-surface-hover)",
              borderTop: "1px solid var(--vi-border-strong)",
              fontSize: "13px",
              color: "var(--vi-text-2)",
            }}
          >
            <div>
              Showing page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages || 1}</strong> ({pagination.total || 0} total records)
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                disabled={!pagination.hasPrevPage || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={{
                  padding: "6px 14px",
                  borderRadius: "6px",
                  border: "1px solid var(--vi-border-strong)",
                  backgroundColor: pagination.hasPrevPage ? "#FFFFFF" : "#F1F5F9",
                  color: pagination.hasPrevPage ? "#0F172A" : "#94A3B8",
                  fontWeight: "600",
                  fontSize: "12px",
                  cursor: pagination.hasPrevPage ? "pointer" : "not-allowed",
                }}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={!pagination.hasNextPage || loading}
                onClick={() => setPage((p) => p + 1)}
                style={{
                  padding: "6px 14px",
                  borderRadius: "6px",
                  border: "1px solid var(--vi-border-strong)",
                  backgroundColor: pagination.hasNextPage ? "#FFFFFF" : "#F1F5F9",
                  color: pagination.hasNextPage ? "#0F172A" : "#94A3B8",
                  fontWeight: "600",
                  fontSize: "12px",
                  cursor: pagination.hasNextPage ? "pointer" : "not-allowed",
                }}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Member Modal (Role Fixed to Member) */}
      {isAddMemberModalOpen && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "16px",
          }}
          onClick={() => !creatingMember && setIsAddMemberModalOpen(false)}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "440px",
              backgroundColor: "var(--vi-surface)",
              borderRadius: "var(--vi-r-lg)",
              padding: "24px",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "17px", fontWeight: "700", color: "var(--vi-text)" }}>Add Team Member</h3>
              <button
                type="button"
                onClick={() => setIsAddMemberModalOpen(false)}
                style={{ border: "none", backgroundColor: "transparent", color: "var(--vi-text-2)", cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>

            {modalError && (
              <div style={{ padding: "10px 14px", backgroundColor: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.2)", borderRadius: "var(--vi-r-sm)", color: "var(--vi-negative)", fontSize: "13px", marginBottom: "16px", display: "flex", alignItems: "center", gap: "8px" }}>
                <AlertCircle size={16} /> {modalError}
              </div>
            )}

            <form onSubmit={handleCreateMemberSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <Input label="Member Full Name" placeholder="Jane Doe" value={memberName} onChange={(e) => setMemberName(e.target.value)} required disabled={creatingMember} />
              <Input label="Email Address" type="email" placeholder="member@company.com" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} required disabled={creatingMember} />
              <Input label="Password" type="password" placeholder="At least 6 characters" value={memberPassword} onChange={(e) => setMemberPassword(e.target.value)} required disabled={creatingMember} />

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
                <button
                  type="button"
                  onClick={() => setIsAddMemberModalOpen(false)}
                  disabled={creatingMember}
                  style={{ padding: "8px 14px", borderRadius: "var(--vi-r-sm)", border: "1px solid var(--vi-border-strong)", backgroundColor: "var(--vi-surface)", color: "var(--vi-text-2)", fontWeight: "600" }}
                >
                  Cancel
                </button>
                <Button type="submit" isLoading={creatingMember} disabled={creatingMember}>
                  Create Member
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Member Permission Matrix Modal (Calls Dedicated Client Team API) */}
      <UserPermissionsModal
        isOpen={Boolean(permissionTargetUser)}
        onClose={() => setPermissionTargetUser(null)}
        targetUser={permissionTargetUser}
        currentUser={effectiveUser}
        customEndpoint={permissionTargetUser ? `/client/team/${permissionTargetUser._id}/permissions` : null}
        onPermissionsUpdated={(updatedUser) => {
          fetchTeamData();
          if (updatedUser && updatedUser._id === permissionTargetUser?._id) {
            setPermissionTargetUser(updatedUser);
          }
        }}
      />

      {/* Delete Confirmation Modal */}
      {userToDelete && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(15, 23, 42, 0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "16px" }}>
          <div style={{ width: "100%", maxWidth: "400px", backgroundColor: "var(--vi-surface)", borderRadius: "var(--vi-r-lg)", padding: "24px" }}>
            <h3 style={{ margin: "0 0 10px 0", fontSize: "17px", fontWeight: "700", color: "var(--vi-text)" }}>Delete Team Member?</h3>
            <p style={{ margin: "0 0 20px 0", fontSize: "13.5px", color: "var(--vi-text-2)" }}>
              Are you sure you want to permanently delete <strong>{userToDelete.name}</strong> ({userToDelete.email})? This action cannot be undone.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" onClick={() => setUserToDelete(null)} disabled={isDeleting} style={{ padding: "8px 14px", borderRadius: "var(--vi-r-sm)", border: "1px solid var(--vi-border-strong)", backgroundColor: "var(--vi-surface)" }}>Cancel</button>
              <button type="button" onClick={confirmDeleteUser} disabled={isDeleting} style={{ padding: "8px 16px", borderRadius: "var(--vi-r-sm)", border: "none", backgroundColor: "var(--vi-negative)", color: "var(--vi-surface)", fontWeight: "600" }}>
                {isDeleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClientTeamManagement;
