import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { getInitial } from "../../utils/user-display.js";

const ROLE_LABELS = {
  root_admin: "Root Administrator",
  admin: "Administrator",
  client: "Client",
  member: "Team member",
};

/** Avatar pill with a small menu (profile, sign out). Closes on outside click and Escape. */
export const UserMenu = ({ user, onLogout, compact = false }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="vi-user" ref={rootRef}>
      <button
        type="button"
        className="vi-user__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={compact ? { padding: 4 } : undefined}
      >
        <span className="vi-avatar" aria-hidden="true">{getInitial(user)}</span>
        {!compact && (
          <>
            <span className="vi-user__name">{user?.name || "Account"}</span>
            <ChevronDown size={15} color="var(--vi-text-3)" />
          </>
        )}
        {compact && <span className="vi-sr-only">Account menu</span>}
      </button>

      {open && (
        <div className="vi-menu" role="menu">
          <div className="vi-menu__head">
            <div style={{ fontSize: 14, fontWeight: 600 }}>{user?.name || "Vytalis user"}</div>
            <div className="vi-caption" style={{ marginTop: 2 }}>{user?.email}</div>
            {user?.role && (
              <span className="vi-badge" style={{ marginTop: 8 }}>
                {ROLE_LABELS[user.role] || user.role}
              </span>
            )}
          </div>
          <Link to="/profile" role="menuitem" className="vi-menu__item" onClick={() => setOpen(false)}>
            <UserRound size={16} /> Profile & preferences
          </Link>
          <button
            type="button"
            role="menuitem"
            className="vi-menu__item vi-menu__item--danger"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
};

export default UserMenu;
