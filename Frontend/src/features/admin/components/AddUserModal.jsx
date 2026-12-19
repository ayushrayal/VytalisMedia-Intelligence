import React, { useState } from "react";
import { X, User, Mail, Lock, Layers, Tag, AlertCircle, Loader2 } from "lucide-react";
import { http } from "../../../lib/http.js";

/**
 * AddUserModal Component.
 * Modal form allowing administrators to create a new client user and assign initial Meta account details.
 */
export const AddUserModal = ({ isOpen, onClose, onUserCreated }) => {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    metaAccountId: "",
    metaAccountName: "",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleChange = (e) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const { name, email, password, metaAccountId, metaAccountName } = formData;

    if (!name.trim() || !email.trim() || !password.trim() || !metaAccountId.trim() || !metaAccountName.trim()) {
      setError("Please fill in all required fields.");
      return;
    }

    if (!email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    try {
      setLoading(true);

      const res = await http.post("/admin/users", {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        metaAccountId: metaAccountId.trim(),
        metaAccountName: metaAccountName.trim(),
      });

      if (res.data && res.data.user) {
        onUserCreated(res.data.user);
        setFormData({
          name: "",
          email: "",
          password: "",
          metaAccountId: "",
          metaAccountName: "",
        });
        onClose();
      }
    } catch (err) {
      console.error("[Add User Error]:", err);
      const apiMsg = err.response?.data?.message || err.message || "Failed to create user.";
      setError(apiMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="vi-modal-shell" onClick={onClose}>
      <div className="vi-modal-card" style={{ maxWidth: 480, padding: 0 }} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "20px 24px",
            borderBottom: "1px solid var(--vi-surface-muted)",
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: "18px", fontWeight: "700", color: "var(--vi-text)", letterSpacing: "-0.3px" }}>
              Add New User
            </h3>
            <p style={{ margin: "2px 0 0 0", fontSize: "13px", color: "var(--vi-text-2)" }}>
              Create a new client account with assigned Meta credentials.
            </p>
          </div>
          <button className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn" aria-label="Close"
            type="button"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: "24px" }}>
          {error && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "12px 14px",
                backgroundColor: "#FEF2F2",
                border: "1px solid #FEE2E2",
                borderRadius: "var(--vi-r-sm)",
                color: "var(--vi-negative)",
                fontSize: "13px",
                marginBottom: "20px",
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {/* Full Name */}
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "var(--vi-text-2)", marginBottom: "6px" }}>
                Full Name
              </label>
              <div style={{ position: "relative" }}>
                <User size={16} color="#94A3B8" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)" }} />
                <input className="vi-input"
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="e.g. Sarah Jenkins"
                  required
                />
              </div>
            </div>

            {/* Email Address */}
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "var(--vi-text-2)", marginBottom: "6px" }}>
                Email Address
              </label>
              <div style={{ position: "relative" }}>
                <Mail size={16} color="#94A3B8" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)" }} />
                <input className="vi-input"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="sarah@example.com"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "var(--vi-text-2)", marginBottom: "6px" }}>
                Temporary Password
              </label>
              <div style={{ position: "relative" }}>
                <Lock size={16} color="#94A3B8" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)" }} />
                <input className="vi-input"
                  type="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="••••••••"
                  minLength={6}
                  required
                />
              </div>
            </div>

            {/* Meta Account ID */}
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "var(--vi-text-2)", marginBottom: "6px" }}>
                Meta Account ID
              </label>
              <div style={{ position: "relative" }}>
                <Layers size={16} color="#94A3B8" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)" }} />
                <input className="vi-input"
                  type="text"
                  name="metaAccountId"
                  value={formData.metaAccountId}
                  onChange={handleChange}
                  placeholder="act_1234567890"
                  required
                />
              </div>
            </div>

            {/* Meta Account Name */}
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "var(--vi-text-2)", marginBottom: "6px" }}>
                Meta Account Name
              </label>
              <div style={{ position: "relative" }}>
                <Tag size={16} color="#94A3B8" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)" }} />
                <input className="vi-input"
                  type="text"
                  name="metaAccountName"
                  value={formData.metaAccountName}
                  onChange={handleChange}
                  placeholder="Main Ad Account"
                  required
                />
              </div>
            </div>
          </div>

          {/* Buttons */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: "12px",
              marginTop: "24px",
              paddingTop: "16px",
              borderTop: "1px solid var(--vi-surface-muted)",
            }}
          >
            <button className="vi-btn vi-btn--secondary"
              type="button"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button className="vi-btn vi-btn--primary"
              type="submit"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Creating...</span>
                </>
              ) : (
                <span>Create User</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
