import React, { useState } from "react";
import ViSelect from "../../../components/ui/vi-select.jsx";
import { http } from "../../../lib/http.js";
import { getErrorMessage } from "../../../utils/error.js";
import Input from "../../../components/ui/Input.jsx";
import Button from "../../../components/ui/Button.jsx";
import { UserPlus, AlertCircle, X } from "lucide-react";

export const AddMemberModal = ({ isOpen, onClose, clients = [], onMemberCreated }) => {
  const defaultClientId = clients.length === 1 ? clients[0]._id : "";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedClientId, setSelectedClientId] = useState(defaultClientId);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (clients.length === 1 && !selectedClientId) {
      setSelectedClientId(clients[0]._id);
    }
  }, [clients, selectedClientId]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const targetId = selectedClientId || (clients.length === 1 ? clients[0]._id : "");

    if (!name || !email || !password || !targetId) {
      setError("All required fields must be filled out.");
      return;
    }

    const selectedClient = clients.find((c) => c._id === targetId);
    if (selectedClient && selectedClient.activeMembersCount >= selectedClient.memberLimit) {
      setError("Maximum limit of 5 active members reached for this Client Organization.");
      return;
    }

    try {
      setLoading(true);
      const res = await http.post("/admin/members", {
        name,
        email,
        password,
        clientId: targetId,
      });

      if (res.data && res.data.member) {
        if (onMemberCreated) {
          onMemberCreated(res.data.member);
        }
        setName("");
        setEmail("");
        setPassword("");
        onClose();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="vi-modal-shell" onClick={() => !loading && onClose()}>
      <div className="vi-modal-card" style={{ maxWidth: 460 }} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "var(--vi-r-sm)",
                backgroundColor: "rgba(10, 132, 255, 0.1)",
                color: "var(--vi-blue)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <UserPlus size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: "700", color: "var(--vi-text)" }}>Add Team Member</h2>
              <p style={{ margin: 0, fontSize: "12px", color: "var(--vi-text-2)" }}>Create a member under a Client Organization</p>
            </div>
          </div>

          <button className="vi-btn vi-btn--ghost vi-btn--sm vi-icon-btn" aria-label="Close"
            type="button"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div style={{ padding: "10px 14px", backgroundColor: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.2)", borderRadius: "var(--vi-r-sm)", color: "var(--vi-negative)", fontSize: "13px", marginBottom: "16px", display: "flex", alignItems: "center", gap: "8px" }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div>
            <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "var(--vi-text)", marginBottom: "6px" }}>
              Target Client Organization *
            </label>
            {clients.length === 1 ? (
              <div
                style={{
                  height: "40px",
                  padding: "0 12px",
                  borderRadius: "var(--vi-r-sm)",
                  border: "1px solid var(--vi-border-strong)",
                  backgroundColor: "var(--vi-surface-hover)",
                  fontSize: "13.5px",
                  color: "var(--vi-text)",
                  fontWeight: "600",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                {clients[0].name}
              </div>
            ) : (
              <ViSelect
                variant="field"
                value={selectedClientId}
                onChange={(v) => setSelectedClientId(v)}
                disabled={loading}
                placeholder="Choose a client organization"
                ariaLabel="Client organization"
                options={clients.map((c) => {
                  const full = c.activeMembersCount >= c.memberLimit;
                  return {
                    value: c._id,
                    label: c.name,
                    hint: `${c.activeMembersCount || 0} of ${c.memberLimit || 5} members${full ? " · full" : ""}`,
                    disabled: full,
                  };
                })}
              />
            )}
          </div>

          <Input label="Member Full Name" placeholder="John Smith" value={name} onChange={(e) => setName(e.target.value)} required disabled={loading} />
          <Input label="Email Address" type="email" placeholder="member@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={loading} />
          <Input label="Password" type="password" placeholder="At least 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={loading} />

          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "12px", marginTop: "8px" }}>
            <button className="vi-btn vi-btn--secondary"
              type="button"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <Button type="submit" isLoading={loading} disabled={loading}>
              Create Member
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddMemberModal;
