import React, { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import { useIsFetching } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import LogoutConfirmationModal from "../components/shared/LogoutConfirmationModal.jsx";
import ContextualLoader from "../components/ui/ContextualLoader.jsx";
import useEffectivePermissions from "../hooks/useEffectivePermissions.js";
import { http } from "../lib/http.js";
import { clearAnalyticsCache } from "../lib/query-client.js";
import { buildNavigation, resolveLocation } from "./navigation-config.js";
import Sidebar from "./shell/sidebar.jsx";
import UserMenu from "./shell/user-menu.jsx";
import { MobileTopBar, SectionTabs, TabBar, MoreSheet } from "./shell/mobile-nav.jsx";

const COLLAPSE_KEY = "vytalis_sidebar_collapsed";

const readCollapsedPreference = () => {
  try {
    const stored = window.localStorage.getItem(COLLAPSE_KEY);
    if (stored === "1") return true;
    if (stored === "0") return false;
  } catch {
    /* storage unavailable: fall back to the viewport default */
  }
  return typeof window !== "undefined" && window.innerWidth < 1280;
};

/**
 * Application shell for every signed-in page.
 * >= 1024 px: floating sidebar (expandable / icon rail) and a slim top bar with breadcrumbs and the account menu.
 * <  1024 px: compact header, section tabs and a floating bottom tab bar with a "More" sheet.
 * Navigation, permissions and hidden-feature rules come from navigation-config (unchanged keys).
 */
export const DashboardLayout = ({ user, setUser }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const logoutTriggerRef = useRef(null);
  const { hasPermission } = useEffectivePermissions(user);

  const [collapsed, setCollapsed] = useState(readCollapsedPreference);
  const [moreOpen, setMoreOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Phase 2 - P2.1: pages keep their data on screen while new filters load; this thin bar shows requests in flight.
  const isFetchingAnalytics = useIsFetching() > 0;

  const nav = useMemo(() => buildNavigation({ user, hasPermission }), [user, hasPermission]);
  const { section, page } = resolveLocation(nav, pathname);

  useEffect(() => {
    document.title = page ? `${section?.label && section.label !== "Analytics" ? `${section.label} · ` : ""}${page.label} — Vytalis` : "Vytalis Intelligence";
  }, [section, page]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const handleLogout = async () => {
    try {
      await http.post("/auth/logout");
    } catch {
      // Ignore API logout errors and continue with client cleanup.
    } finally {
      clearAnalyticsCache(); // never keep one user's analytics in memory for the next sign-in
      if (setUser) setUser(null);
      navigate("/login");
    }
  };

  const handleConfirmLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    await handleLogout();
  };

  const openLogout = useCallback(() => {
    setMoreOpen(false);
    setIsLogoutModalOpen(true);
  }, []);
  const closeMore = useCallback(() => setMoreOpen(false), []);

  const todayLabel = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const mobileTitle = section?.children ? section.shortLabel || section.label : page?.label;

  return (
    <div className="vi-shell">
      {isFetchingAnalytics && <div className="vi-fetch-bar" role="progressbar" aria-label="Loading data" />}

      <Sidebar
        nav={nav}
        user={user}
        collapsed={collapsed}
        onToggleCollapsed={toggleCollapsed}
        onLogout={openLogout}
        logoutTriggerRef={logoutTriggerRef}
      />

      <div className="vi-main">
        <MobileTopBar title={mobileTitle} user={user} onLogout={openLogout} />
        <SectionTabs section={section} />

        <header className="vi-topbar">
          {section?.label ? (
            <nav className="vi-crumbs" aria-label="Breadcrumb">
              <span>{section.label}</span>
              <ChevronRight size={14} />
              <strong>{page?.label}</strong>
            </nav>
          ) : (
            <span className="vi-crumbs">{todayLabel}</span>
          )}
          <div className="vi-topbar__right">
            <UserMenu user={user} onLogout={openLogout} />
          </div>
        </header>

        <main className="vi-content" id="main-content">
          {/* Pages are loaded on demand (Phase 2 - P2.6); the shell stays mounted while a page chunk loads. */}
          <Suspense fallback={<ContextualLoader isLoading section="overview" minHeight="auto" />}>
            <Outlet context={{ user, setUser }} />
          </Suspense>
        </main>
      </div>

      <TabBar nav={nav} moreOpen={moreOpen} onOpenMore={() => setMoreOpen(true)} />
      <MoreSheet nav={nav} user={user} open={moreOpen} onClose={closeMore} onLogout={openLogout} />

      <LogoutConfirmationModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleConfirmLogout}
        isLoggingOut={isLoggingOut}
        triggerRef={logoutTriggerRef}
      />
    </div>
  );
};

export default DashboardLayout;
