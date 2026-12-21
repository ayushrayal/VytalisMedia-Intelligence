import React, { useState, useEffect, useCallback } from "react";
import PageHeader from "../../../components/shared/PageHeader.jsx";
import Tabs from "../../../components/ui/tabs.jsx";
import Button from "../../../components/ui/Button.jsx";
import { ConfirmDialog } from "../../../components/ui/dialog.jsx";
import { useOutletContext, Navigate } from "react-router-dom";
import { http } from "../../../lib/http.js";
import { getErrorMessage } from "../../../utils/error.js";
import ContextualLoader, { usePageLoading } from "../../../components/ui/ContextualLoader.jsx";
import Skeleton from "../../../components/ui/Skeleton.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import UserPermissionsModal from "../components/UserPermissionsModal.jsx";
import AddMemberModal from "../components/AddMemberModal.jsx";
import { AddUserModal } from "../components/AddUserModal.jsx";
import {
  Users,
  Shield,
  Crown,
  CheckCircle2,
  RefreshCw,
  Plus,
  Search,
  Trash2,
  AlertTriangle,
  UserCheck,
  UserX,
  MoreVertical,
  Sliders,
  Building,
  UserPlus,
  Check,
  XCircle,
} from "lucide-react";

const formatLastActive = (dateString) => {
  if (!dateString) return "Never";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return "Never";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} ${diffMins === 1 ? "min" : "mins"} ago`;
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? "hr" : "hrs"} ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 30) return `${diffDays} days ago`;
  return date.toLocaleDateString();
};

export const UserManagement = ({ currentUser }) => {
  const outletContext = useOutletContext() || {};
  const effectiveUser = currentUser || outletContext.user || null;
  const isRootAdmin = Boolean(effectiveUser?.role === "root_admin" || effectiveUser?.isRootAdmin === true);

  // Tab State: "admins" | "clients" | "members"
  const [activeTab, setActiveTab] = useState(effectiveUser?.role === "client" ? "members" : "clients");

  // Summary counts state
  const [userCounts, setUserCounts] = useState({ admins: 0, clients: 0, members: 0 });

  // Data lists & Pagination State
  const [admins, setAdmins] = useState([]);
  const [clients, setClients] = useState([]);
  const [members, setMembers] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, totalPages: 1, hasNextPage: false, hasPrevPage: false });
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const { isDisplayLoading, handleComplete } = usePageLoading(loading);
  const [error, setError] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState("");

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [openDropdownId, setOpenDropdownId] = useState(null);

  // Modals state
  const [isAddClientModalOpen, setIsAddClientModalOpen] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [isAddAdminModalOpen, setIsAddAdminModalOpen] = useState(false);
  const [permissionTargetUser, setPermissionTargetUser] = useState(null);
  const [userToDelete, setUserToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Quick New Admin Form State
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Fetch summary counts
  const fetchCounts = useCallback(async () => {
    try {
      const res = await http.get("/admin/users/counts");
      if (res.data?.counts) {
        setUserCounts(res.data.counts);
      }
    } catch (e) {
      // Non-fatal fallback
    }
  }, []);

  // Fetch active tab paginated data
  const fetchTabData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params = { page, limit: 25 };
      if (debouncedSearch) params.search = debouncedSearch;

      const endpoint = `/admin/users/${activeTab}`;
      const res = await http.get(endpoint, { params });

      const data = res.data || {};
      if (activeTab === "admins" && data.admins) {
        setAdmins(data.admins);
      } else if (activeTab === "clients" && data.clients) {
        setClients(data.clients);
      } else if (activeTab === "members" && data.members) {
        setMembers(data.members);
      }

      if (data.pagination) {
        setPagination(data.pagination);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [activeTab, page, debouncedSearch]);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts]);

  useEffect(() => {
    fetchTabData();
  }, [fetchTabData]);

  const refreshAll = useCallback(() => {
    fetchCounts();
    fetchTabData();
  }, [fetchCounts, fetchTabData]);

  // Handle status toggle (active / disabled)
  const handleToggleStatus = async (user) => {
    const newStatus = user.status === "disabled" ? "active" : "disabled";
    try {
      const res = await http.patch(`/admin/users/${user._id}/status`, { status: newStatus });
      if (res.data && res.data.user) {
        setFeedbackMessage(`Account status for ${user.name} set to ${newStatus}`);
        setTimeout(() => setFeedbackMessage(""), 3500);
        refreshAll();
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
      await http.delete(`/admin/users/${userToDelete._id}`);
      setFeedbackMessage(`User ${userToDelete.name} deleted successfully.`);
      setTimeout(() => setFeedbackMessage(""), 3500);
      setUserToDelete(null);
      refreshAll();
    } catch (err) {
      alert(`Delete failed: ${getErrorMessage(err)}`);
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle Create Admin
  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    if (!adminName || !adminEmail || !adminPassword) return;
    try {
      setCreatingAdmin(true);
      const res = await http.post("/admin/admins", {
        name: adminName,
        email: adminEmail,
        password: adminPassword,
      });
      if (res.data && res.data.admin) {
        setFeedbackMessage(`Admin ${adminName} created successfully.`);
        setTimeout(() => setFeedbackMessage(""), 3500);
        setAdminName("");
        setAdminEmail("");
        setAdminPassword("");
        setIsAddAdminModalOpen(false);
        refreshAll();
      }
    } catch (err) {
      alert(`Failed to create Admin: ${getErrorMessage(err)}`);
    } finally {
      setCreatingAdmin(false);
    }
  };

  const getActiveList = () => {
    if (activeTab === "admins") return admins;
    if (activeTab === "clients") return clients;
    return members;
  };


  return (
    <div className="vi-page">
      <PageHeader
        title={effectiveUser?.role === "client" ? "Team" : "Users and permissions"}
        subtitle={
          effectiveUser?.role === "client"
            ? "Manage the members of your organization."
            : "Manage clients, team members and admins, their member limits and what each of them can see."
        }
        actions={
          <>
            <Button variant="secondary" onClick={refreshAll} disabled={loading} aria-label="Refresh">
              <RefreshCw size={15} className={loading ? "vi-spin" : ""} /> Refresh
            </Button>
            {activeTab === "clients" && (
              <Button onClick={() => setIsAddClientModalOpen(true)}>
                <Plus size={16} /> Add client
              </Button>
            )}
            {activeTab === "members" && (
              <Button onClick={() => setIsAddMemberModalOpen(true)}>
                <UserPlus size={16} /> Add member
              </Button>
            )}
            {activeTab === "admins" && isRootAdmin && (
              <Button onClick={() => setIsAddAdminModalOpen(true)}>
                <Shield size={16} /> Create admin
              </Button>
            )}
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

      <Tabs
        variant="line"
        ariaLabel="User groups"
        value={activeTab}
        onChange={(id) => {
          setActiveTab(id);
          setPage(1);
        }}
        tabs={[
          ...(isRootAdmin || effectiveUser?.role === "admin"
            ? [{ id: "clients", label: "Clients", icon: <Building size={15} />, count: userCounts.clients || clients.length }]
            : []),
          { id: "members", label: "Team members", icon: <Users size={15} />, count: userCounts.members || members.length },
          ...(isRootAdmin ? [{ id: "admins", label: "Admins", icon: <Shield size={15} />, count: userCounts.admins || admins.length }] : []),
        ]}
      />

      <div className="vi-search" style={{ maxWidth: 360 }}>
        <Search size={16} />
        <input type="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={`Search ${activeTab}…`} aria-label={`Search ${activeTab}`} />
      </div>

      {/* Table Content */}
      {isDisplayLoading ? (
        <div className="vi-stack vi-stack--sm">
          <ContextualLoader isLoading={loading} failed={Boolean(error)} onComplete={handleComplete} section="user-management" minHeight="auto" />
          <Skeleton height="60px" />
          <Skeleton height="60px" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={refreshAll} />

      ) : (
        <div className="vi-card vi-card--flush">
          <div className="vi-table-wrap vi-table-wrap--flat">
          <table className="vi-table" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th>User / Name</th>
                <th style={{ padding: "14px 16px" }}>Role & Status</th>
                {activeTab === "clients" && <th style={{ padding: "14px 16px" }}>Active Member Quota</th>}
                {activeTab === "members" && <th style={{ padding: "14px 16px" }}>Organization</th>}
                <th style={{ padding: "14px 16px" }}>Last Active</th>
                <th className="is-num">Actions</th>
              </tr>
            </thead>

            <tbody>
              {activeTab === "clients" &&
                clients.map((client) => {
                  const isFull = client.activeMembersCount >= (client.memberLimit || 5);
                  const isSelf = client._id === effectiveUser?._id;

                  return (
                    <tr key={client._id}>
                      <td>
                        <div className="vi-person">
                          <span className="vi-avatar">{(client.name || "?").charAt(0).toUpperCase()}</span>
                          <span className="vi-person__text">
                            <span className="vi-person__name">{client.name}</span>
                            <span className="vi-person__email">{client.email}</span>
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: "14px 16px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span className="vi-badge">
                            Client
                          </span>
                          <span className={`vi-badge ${client.status === "disabled" ? "vi-badge--negative" : "vi-badge--positive"}`}><span className="vi-badge__dot" />
                            {client.status === "disabled" ? "Disabled" : "Active"}
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: "14px 16px" }}>
                        <span
                          style={{
                            padding: "4px 10px",
                            backgroundColor: isFull ? "rgba(239, 68, 68, 0.1)" : "rgba(10, 132, 255, 0.1)",
                            color: isFull ? "#DC2626" : "#0A84FF",
                            fontSize: "12px",
                            fontWeight: "700",
                            borderRadius: "var(--vi-r-sm)",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                          }}
                        >
                          Members: {client.activeMembersCount || 0} / {client.memberLimit || 5} {isFull ? "(Limit Reached)" : ""}
                        </span>
                      </td>

                      <td style={{ color: "var(--vi-text-2)" }}>{formatLastActive(client.lastActiveAt)}</td>

                      <td className="is-num">
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                          <button className="vi-btn vi-btn--secondary vi-btn--sm"
                            type="button"
                            onClick={() => setPermissionTargetUser(client)}
                          >
                            <Sliders size={13} /> Permissions
                          </button>

                          {!isSelf && (
                            <button className="vi-btn vi-btn--ghost vi-btn--sm"
                              type="button"
                              onClick={() => handleToggleStatus(client)}
                            >
                              {client.status === "disabled" ? "Enable" : "Disable"}
                            </button>
                          )}

                          {!isSelf && (
                            <button className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn vi-acct__delete" aria-label="Delete user" title="Delete"
                              type="button"
                              onClick={() => setUserToDelete(client)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

              {activeTab === "members" &&
                members.map((member) => {
                  const isSelf = member._id === effectiveUser?._id;
                  const orgName = member.organizationId?.name || "Unassigned Org";

                  return (
                    <tr key={member._id}>
                      <td>
                        <div className="vi-person">
                          <span className="vi-avatar">{(member.name || "?").charAt(0).toUpperCase()}</span>
                          <span className="vi-person__text">
                            <span className="vi-person__name">{member.name}</span>
                            <span className="vi-person__email">{member.email}</span>
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: "14px 16px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span className="vi-badge">
                            Member
                          </span>
                          <span className={`vi-badge ${member.status === "disabled" ? "vi-badge--negative" : "vi-badge--positive"}`}><span className="vi-badge__dot" />
                            {member.status === "disabled" ? "Disabled" : "Active"}
                          </span>
                        </div>
                      </td>

                      <td style={{ fontWeight: 550 }}>{orgName}</td>

                      <td style={{ color: "var(--vi-text-2)" }}>{formatLastActive(member.lastActiveAt)}</td>

                      <td className="is-num">
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                          <button className="vi-btn vi-btn--secondary vi-btn--sm"
                            type="button"
                            onClick={() => setPermissionTargetUser(member)}
                          >
                            <Sliders size={13} /> Permissions
                          </button>

                          {!isSelf && (
                            <button className="vi-btn vi-btn--ghost vi-btn--sm"
                              type="button"
                              onClick={() => handleToggleStatus(member)}
                            >
                              {member.status === "disabled" ? "Enable" : "Disable"}
                            </button>
                          )}

                          {!isSelf && (
                            <button className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn vi-acct__delete" aria-label="Delete user" title="Delete"
                              type="button"
                              onClick={() => setUserToDelete(member)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

              {activeTab === "admins" &&
                admins.map((admin) => {
                  const isRoot = admin.role === "root_admin" || admin.isRootAdmin;
                  const isSelf = admin._id === effectiveUser?._id;

                  const callerRank = typeof effectiveUser?.rootAdminRank === "number" ? effectiveUser.rootAdminRank : Infinity;
                  const targetRank = typeof admin.rootAdminRank === "number" ? admin.rootAdminRank : Infinity;

                  // Can logged-in user manage this admin/root_admin?
                  const canManageRootTarget = isRootAdmin && isRoot && !isSelf && callerRank < targetRank;
                  const canManageAdminTarget = isRootAdmin && !isRoot && !isSelf;
                  const canManageTarget = canManageRootTarget || canManageAdminTarget;

                  return (
                    <tr key={admin._id}>
                      <td>
                        <div className="vi-person">
                          <span className="vi-avatar">{(admin.name || "?").charAt(0).toUpperCase()}</span>
                          <span className="vi-person__text">
                            <span className="vi-person__name">{admin.name}</span>
                            <span className="vi-person__email">{admin.email}</span>
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: "14px 16px" }}>
                        <span
                          style={{
                            padding: "4px 10px",
                            backgroundColor: isRoot ? "rgba(124, 58, 237, 0.1)" : "rgba(16, 185, 129, 0.1)",
                            color: isRoot ? "#7C3AED" : "#059669",
                            fontSize: "11px",
                            fontWeight: "700",
                            borderRadius: "6px",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          {isRoot ? <Crown size={12} /> : <Shield size={12} />}
                          {isRoot ? (admin.rootAdminRank ? `Root Admin #${admin.rootAdminRank}` : "Root Admin") : "Admin"}
                        </span>
                      </td>

                      <td style={{ color: "var(--vi-text-2)" }}>{formatLastActive(admin.lastActiveAt)}</td>

                      <td className="is-num">
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                          <button className="vi-btn vi-btn--secondary vi-btn--sm"
                            type="button"
                            onClick={() => setPermissionTargetUser(admin)}
                            disabled={!canManageTarget}
                          >
                            <Sliders size={13} /> Permissions
                          </button>

                          {canManageTarget && (
                            <button className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn vi-acct__delete" aria-label="Delete user" title="Delete"
                              type="button"
                              onClick={() => setUserToDelete(admin)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

            </tbody>
          </table>
          </div>

          {/* Pagination Controls Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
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
              <button className="vi-btn vi-btn--secondary vi-btn--sm"
                type="button"
                disabled={!pagination.hasPrevPage || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button className="vi-btn vi-btn--secondary vi-btn--sm"
                type="button"
                disabled={!pagination.hasNextPage || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>

      )}

      {/* Add Client Modal */}
      <AddUserModal
        isOpen={isAddClientModalOpen}
        onClose={() => setIsAddClientModalOpen(false)}
        onUserCreated={() => refreshAll()}
      />

      {/* Add Member Modal */}
      <AddMemberModal
        isOpen={isAddMemberModalOpen}
        onClose={() => setIsAddMemberModalOpen(false)}
        clients={effectiveUser?.role === "client" ? [effectiveUser] : clients}
        onMemberCreated={() => refreshAll()}
      />

      {/* User Permission Matrix Modal */}
      <UserPermissionsModal
        isOpen={Boolean(permissionTargetUser)}
        onClose={() => setPermissionTargetUser(null)}
        targetUser={permissionTargetUser}
        currentUser={effectiveUser}
        onPermissionsUpdated={(updatedUser) => {
          refreshAll();
          if (updatedUser && updatedUser._id === permissionTargetUser?._id) {
            setPermissionTargetUser(updatedUser);
          }
        }}
      />

      {/* Create Admin Modal (Root Admin Only) */}
      {isAddAdminModalOpen && (
        <div
          style={{
            position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: "rgba(15, 23, 42, 0.6)", backdropFilter: "blur(4px)",
            display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "16px"
          }}
          onClick={() => setIsAddAdminModalOpen(false)}
        >
          <div style={{ width: "100%", maxWidth: "420px", backgroundColor: "var(--vi-surface)", borderRadius: "var(--vi-r-lg)", padding: "24px" }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 16px 0", fontSize: "17px", fontWeight: "700", color: "var(--vi-text)" }}>Create Administrator Account</h3>
            <form onSubmit={handleCreateAdmin} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <input className="vi-input" type="text" placeholder="Full Name" value={adminName} onChange={(e) => setAdminName(e.target.value)} required />
              <input className="vi-input" type="email" placeholder="Email Address" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} required />
              <input className="vi-input" type="password" placeholder="Password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} required />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
                <button type="button" onClick={() => setIsAddAdminModalOpen(false)} style={{ padding: "8px 14px", borderRadius: "var(--vi-r-sm)", border: "1px solid var(--vi-border-strong)", backgroundColor: "var(--vi-surface)" }}>Cancel</button>
                <button type="submit" disabled={creatingAdmin} style={{ padding: "8px 16px", borderRadius: "var(--vi-r-sm)", border: "none", backgroundColor: "#7C3AED", color: "var(--vi-surface)", fontWeight: "600" }}>
                  {creatingAdmin ? "Creating..." : "Create Admin"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(userToDelete)}
        onClose={() => setUserToDelete(null)}
        onConfirm={confirmDeleteUser}
        title="Delete this user?"
        description="Their account and access are removed permanently. This can't be undone."
        confirmLabel="Delete user"
        busyLabel="Deleting…"
        icon={<Trash2 size={18} />}
        busy={isDeleting}
      >
        {userToDelete && (
          <div className="vi-person" style={{ padding: "12px 14px", borderRadius: 12, background: "var(--vi-surface-muted)" }}>
            <span className="vi-avatar">{(userToDelete.name || "?").charAt(0).toUpperCase()}</span>
            <span className="vi-person__text">
              <span className="vi-person__name">{userToDelete.name}</span>
              <span className="vi-person__email">{userToDelete.email}</span>
            </span>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
};

export default UserManagement;
