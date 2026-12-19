import React, { useState, useEffect, useCallback, lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useNavigate,
  useOutletContext,
} from "react-router-dom";
import { http } from "../lib/http.js";
import { clearAnalyticsCache } from "../lib/query-client.js";
import { useRateLimitState } from "../hooks/useRateLimitState.js";
import AuthLayout from "../layouts/AuthLayout.jsx";
import DashboardLayout from "../layouts/DashboardLayout.jsx";
import Input from "../components/ui/Input.jsx";

import Button from "../components/ui/Button.jsx";
import PermissionRouteGuard from "../components/shared/PermissionRouteGuard.jsx";
import { PERMISSION_KEYS } from "../config/permission-registry.js";

// Pages are split into separate chunks and loaded on demand (Phase 2 - P2.6).
const Welcome = lazy(() => import("../features/onboarding/pages/Welcome.jsx"));
const DashboardOverview = lazy(() => import("../features/dashboard/pages/DashboardOverview.jsx"));
const MetaOverview = lazy(() => import("../features/meta/pages/MetaOverview.jsx"));
const Campaigns = lazy(() => import("../features/meta/pages/Campaigns.jsx"));
const AdSets = lazy(() => import("../features/meta/pages/AdSets.jsx"));
const Creatives = lazy(() => import("../features/meta/pages/Creatives.jsx"));
const WinningCreatives = lazy(() => import("../features/meta/pages/WinningCreatives.jsx"));
const PoorPerformers = lazy(() => import("../features/meta/pages/PoorPerformers.jsx"));
const Audience = lazy(() => import("../features/meta/pages/Audience.jsx"));
const Places = lazy(() => import("../features/meta/pages/Places.jsx"));
const MetaCompare = lazy(() => import("../features/meta/pages/MetaCompare.jsx"));
const MetaAccounts = lazy(() => import("../features/meta/pages/MetaAccounts.jsx"));
const ShopifyOverview = lazy(() => import("../features/shopify/pages/ShopifyOverview.jsx"));
const ShopifyOrders = lazy(() => import("../features/shopify/pages/ShopifyOrders.jsx"));
const ShopifyProducts = lazy(() => import("../features/shopify/pages/ShopifyProducts.jsx"));
const ShopifyCustomers = lazy(() => import("../features/shopify/pages/ShopifyCustomers.jsx"));
const ShopifyLocation = lazy(() => import("../features/shopify/pages/ShopifyLocation.jsx"));
const ShopifyInventory = lazy(() => import("../features/shopify/pages/ShopifyInventory.jsx"));
const ShopifyCompare = lazy(() => import("../features/shopify/pages/ShopifyCompare.jsx"));
const ShopifyAccounts = lazy(() => import("../features/shopify/pages/ShopifyAccounts.jsx"));
const AttributionOverview = lazy(() => import("../features/attribution/pages/AttributionOverview.jsx"));
const Profile = lazy(() => import("../features/profile/pages/Profile.jsx"));
const GoogleIntegration = lazy(() => import("../features/integrations/pages/GoogleIntegration.jsx"));
const UserManagement = lazy(() => import("../features/admin/pages/UserManagement.jsx"));
const ClientTeamManagement = lazy(() => import("../features/client/pages/ClientTeamManagement.jsx"));

// ==========================================
// AUTH FORM COMPONENTS
// ==========================================

const LoginPage = ({ setUser }) => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const { rateLimit, isLocked, countdownStr, handleApiError } = useRateLimitState();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLocked) return;

    if (!email || !password) {
      setError("Email and password are required.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      const res = await http.post("/auth/login", { email, password });
      if (res.data && res.data.user) {
        setUser(res.data.user);

        if (shouldRedirectToOnboarding(res.data.user)) {
          navigate("/welcome");
        } else {
          navigate("/overview");
        }
      }
    } catch (err) {
      handleApiError(err);
      if (err.status === 429 || err.rateLimit?.retryAfter) {
        setError("Too many login attempts.");
      } else {
        setError(err.message || "Invalid email or password.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <h2 style={{ margin: "0 0 8px 0", color: "var(--color-text-primary, #111827)", fontSize: "1.5rem", fontWeight: "700" }}>Welcome Back</h2>
      <p style={{ margin: "0 0 24px 0", color: "var(--color-text-secondary, #475569)", fontSize: "0.875rem" }}>
        Sign in to access your business analytics
      </p>

      {error && (
        <div style={{ padding: "10px 14px", backgroundColor: "var(--color-error-light, rgba(229, 72, 77, 0.10))", border: "1px solid rgba(229, 72, 77, 0.25)", borderRadius: "var(--radius-input, 8px)", color: "var(--color-error, #E5484D)", fontSize: "0.85rem", marginBottom: "16px" }}>
          <div>{error}</div>
          {isLocked && countdownStr && (
            <div style={{ marginTop: "6px", fontWeight: "600", fontSize: "0.85rem" }}>
              Try again in {countdownStr}
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <Input label="Email Address" type="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={isLocked || loading} />
        <Input label="Password" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={isLocked || loading} />

        {rateLimit && rateLimit.remaining !== null && !isLocked && (
          <div style={{ fontSize: "0.8rem", color: "var(--color-text-secondary, #64748B)", textAlign: "center", marginTop: "-4px" }}>
            {rateLimit.remaining} {rateLimit.remaining === 1 ? "attempt" : "attempts"} remaining
          </div>
        )}

        <Button type="submit" isLoading={loading} disabled={isLocked || loading} style={{ marginTop: "8px" }}>
          {isLocked ? `Locked · ${countdownStr}` : "Sign In →"}
        </Button>
      </form>

      <div style={{ marginTop: "24px", textAlign: "center", fontSize: "0.875rem", color: "var(--color-text-secondary, #475569)" }}>
        Don't have an account?{" "}
        <button
          onClick={() => navigate("/signup")}
          style={{ background: "none", border: "none", color: "var(--color-primary, #0A84FF)", cursor: "pointer", fontWeight: "600" }}
        >
          Sign Up
        </button>
      </div>
    </AuthLayout>
  );
};

const SignupPage = ({ setUser }) => {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const { rateLimit, isLocked, countdownStr, handleApiError } = useRateLimitState();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLocked) return;

    if (!name || !email || !password || !accessCode) {
      setError("All fields are required.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      const res = await http.post("/auth/signup", { name, email, password, accessCode });
      if (res.data && res.data.user) {
        setUser(res.data.user);
        navigate("/welcome");
      }
    } catch (err) {
      handleApiError(err);
      if (err.status === 429 || err.rateLimit?.retryAfter) {
        setError("Too many signup attempts.");
      } else {
        setError(err.message || "Registration failed.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <h2 style={{ margin: "0 0 8px 0", color: "var(--color-text-primary, #111827)", fontSize: "1.5rem", fontWeight: "700" }}>Create Vytalis Account</h2>
      <p style={{ margin: "0 0 24px 0", color: "var(--color-text-secondary, #475569)", fontSize: "0.875rem" }}>
        Register using your system access code
      </p>

      {error && (
        <div style={{ padding: "10px 14px", backgroundColor: "var(--color-error-light, rgba(229, 72, 77, 0.10))", border: "1px solid rgba(229, 72, 77, 0.25)", borderRadius: "var(--radius-input, 8px)", color: "var(--color-error, #E5484D)", fontSize: "0.85rem", marginBottom: "16px" }}>
          <div>{error}</div>
          {isLocked && countdownStr && (
            <div style={{ marginTop: "6px", fontWeight: "600", fontSize: "0.85rem" }}>
              Try again in {countdownStr}
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <Input label="Full Name" placeholder="Jane Doe" value={name} onChange={(e) => setName(e.target.value)} required disabled={isLocked || loading} />
        <Input label="Email Address" type="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={isLocked || loading} />
        <Input label="Password" type="password" placeholder="At least 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={isLocked || loading} />
        <Input label="System Access Code" placeholder="System access verification code" value={accessCode} onChange={(e) => setAccessCode(e.target.value)} required disabled={isLocked || loading} />

        {rateLimit && rateLimit.remaining !== null && !isLocked && (
          <div style={{ fontSize: "0.8rem", color: "var(--color-text-secondary, #64748B)", textAlign: "center", marginTop: "-4px" }}>
            {rateLimit.remaining} {rateLimit.remaining === 1 ? "attempt" : "attempts"} remaining
          </div>
        )}

        <Button type="submit" isLoading={loading} disabled={isLocked || loading} style={{ marginTop: "8px" }}>
          {isLocked ? `Locked · ${countdownStr}` : "Create Account →"}
        </Button>
      </form>

      <div style={{ marginTop: "24px", textAlign: "center", fontSize: "0.875rem", color: "var(--color-text-secondary, #475569)" }}>
        Already registered?{" "}
        <button
          onClick={() => navigate("/login")}
          style={{ background: "none", border: "none", color: "var(--color-primary, #0A84FF)", cursor: "pointer", fontWeight: "600" }}
        >
          Sign In
        </button>
      </div>
    </AuthLayout>
  );
};

/**
 * Helper determining whether a user should be redirected to Client Meta onboarding (/welcome).
 * Rules:
 * - Members, Admins, and Root Admins NEVER redirect to onboarding.
 * - Clients redirect to onboarding ONLY if activeMetaAccount preference is missing.
 */
const shouldRedirectToOnboarding = (user) => {
  if (!user) return false;
  if (user.role === "member" || user.role === "admin" || user.role === "root_admin" || user.isRootAdmin === true) {
    return false;
  }
  if (user.role === "client") {
    return !user.preferences?.activeMetaAccount;
  }
  return false;
};

const LoadingScreen = () => (
  <div style={{ minHeight: "100vh", backgroundColor: "var(--color-background, #FFFFFF)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--color-primary, #0A84FF)", fontSize: "1.2rem", fontWeight: "600" }}>
    Loading Vytalis Intelligence...
  </div>
);

const PublicRoute = ({ user, authLoading }) => {
  if (authLoading) return <LoadingScreen />;

  if (user) {
    if (shouldRedirectToOnboarding(user)) {
      return <Navigate to="/welcome" replace />;
    }
    return <Navigate to="/overview" replace />;
  }

  return <Outlet />;
};

const WelcomeRoute = ({ user, authLoading, restoreSession }) => {
  const navigate = useNavigate();

  if (authLoading) return <LoadingScreen />;

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Members, Admins, and Root Admins or onboarded Clients must never be on /welcome
  if (!shouldRedirectToOnboarding(user)) {
    return <Navigate to="/overview" replace />;
  }

  return (
    <Welcome
      onOnboarded={async () => {
        await restoreSession();
        navigate("/overview");
      }}
    />
  );
};

import { AccountProvider } from "../context/AccountContext.jsx";

const ProtectedRoute = ({ user, setUser, authLoading }) => {
  if (authLoading) return <LoadingScreen />;

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (shouldRedirectToOnboarding(user)) {
    return <Navigate to="/welcome" replace />;
  }

  return (
    <AccountProvider user={user}>
      <DashboardLayout user={user} setUser={setUser} />
    </AccountProvider>
  );
};

const AdminRouteGuard = ({ user: directUser }) => {
  const outletContext = useOutletContext() || {};
  const user = directUser || outletContext.user || null;

  if (!user) return <Navigate to="/login" replace />;

  // Only Root Admin and Admin can access User Management
  const isAllowed = Boolean(
    user && (user.role === "root_admin" || user.role === "admin" || user.isRootAdmin === true)
  );

  if (!isAllowed) {
    return <Navigate to="/overview" replace />;
  }

  return <UserManagement currentUser={user} />;
};

const ClientRouteGuard = ({ user: directUser }) => {
  const outletContext = useOutletContext() || {};
  const user = directUser || outletContext.user || null;

  if (!user) return <Navigate to="/login" replace />;

  if (user.role === "client") {
    return <ClientTeamManagement currentUser={user} />;
  }

  if (user.role === "root_admin" || user.role === "admin" || user.isRootAdmin === true) {
    return <Navigate to="/admin/users" replace />;
  }

  return <Navigate to="/overview" replace />;
};



const FallbackRoute = ({ user, authLoading }) => {
  if (authLoading) return null;
  if (user) {
    if (shouldRedirectToOnboarding(user)) {
      return <Navigate to="/welcome" replace />;
    }
    return <Navigate to="/overview" replace />;
  }
  return <Navigate to="/login" replace />;
};

// ==========================================
// MAIN ROUTER COMPONENT
// ==========================================

export const Router = () => {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const restoreSession = useCallback(async () => {
    try {
      setAuthLoading(true);
      const res = await http.get("/auth/me");
      if (res.data && res.data.user) {
        setUser(res.data.user);
      } else {
        setUser(null);
      }
    } catch (err) {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    restoreSession();

    const handleAuthExpired = () => {
      clearAnalyticsCache();
      setUser(null);
    };

    window.addEventListener("vytalis:auth-expired", handleAuthExpired);
    return () => {
      window.removeEventListener("vytalis:auth-expired", handleAuthExpired);
    };
  }, [restoreSession]);

  return (
    <BrowserRouter>
      {/* Dashboard pages have their own Suspense boundary inside DashboardLayout; this one covers the rest. */}
      <Suspense fallback={<LoadingScreen />}>
      <Routes>
        {/* Public Auth Routes */}
        <Route element={<PublicRoute user={user} authLoading={authLoading} />}>
          <Route path="/login" element={<LoginPage setUser={setUser} />} />
          <Route path="/signup" element={<SignupPage setUser={setUser} />} />
        </Route>

        {/* Onboarding Route */}
        <Route
          path="/welcome"
          element={
            <WelcomeRoute
              user={user}
              authLoading={authLoading}
              restoreSession={restoreSession}
            />
          }
        />

        {/* Protected Dashboard Shell Routes */}
        <Route element={<ProtectedRoute user={user} setUser={setUser} authLoading={authLoading} />}>
          {/* Global Analytics Overview */}
          <Route path="/overview" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.DASHBOARD_VIEW}><DashboardOverview user={user} /></PermissionRouteGuard>} />

          {/* Profile Route */}
          <Route path="/profile" element={<Profile user={user} setUser={setUser} />} />

          {/* Protected Admin / User Management Routes */}
          <Route path="/admin/users" element={<AdminRouteGuard user={user} />} />
          <Route path="/user-management" element={<AdminRouteGuard user={user} />} />
          <Route path="/admin" element={<Navigate to="/admin/users" replace />} />

          {/* Protected Client Team Management Routes */}
          <Route path="/team" element={<ClientRouteGuard user={user} />} />
          <Route path="/team-management" element={<ClientRouteGuard user={user} />} />


          {/* Protected Attribution Route */}
          <Route path="/attribution" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.ATTRIBUTION_VIEW}><AttributionOverview /></PermissionRouteGuard>} />

          {/* Meta Analytics Routes */}
          <Route path="/meta/overview" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_OVERVIEW}><MetaOverview /></PermissionRouteGuard>} />
          <Route path="/meta/campaigns" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_CAMPAIGNS}><Campaigns /></PermissionRouteGuard>} />
          <Route path="/meta/adsets" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_ADSETS}><AdSets /></PermissionRouteGuard>} />
          <Route path="/meta/creatives" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_CREATIVES}><Creatives /></PermissionRouteGuard>} />
          <Route path="/meta/winning-creatives" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_WINNING_CREATIVES}><WinningCreatives /></PermissionRouteGuard>} />
          <Route path="/meta/poor-performers" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_POOR_PERFORMERS}><PoorPerformers /></PermissionRouteGuard>} />
          <Route path="/meta/audience" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_AUDIENCE}><Audience /></PermissionRouteGuard>} />
          <Route path="/meta/places" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_PLACES}><Places /></PermissionRouteGuard>} />
          <Route path="/meta/compare" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.META_COMPARE}><MetaCompare /></PermissionRouteGuard>} />
          <Route path="/meta" element={<Navigate to="/meta/overview" replace />} />

          {/* Protected Shopify Analytics & Integration Routes */}
          <Route element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.SHOPIFY_VIEW} />}>
            <Route path="/shopify/overview" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.SHOPIFY_OVERVIEW}><ShopifyOverview /></PermissionRouteGuard>} />
            <Route path="/shopify/orders" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.SHOPIFY_ORDERS}><ShopifyOrders /></PermissionRouteGuard>} />
            <Route path="/shopify/products" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.SHOPIFY_PRODUCTS}><ShopifyProducts /></PermissionRouteGuard>} />
            <Route path="/shopify/inventory" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.SHOPIFY_INVENTORY}><ShopifyInventory /></PermissionRouteGuard>} />
            <Route path="/shopify/customers" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.SHOPIFY_CUSTOMERS}><ShopifyCustomers /></PermissionRouteGuard>} />
            <Route path="/shopify/location" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.SHOPIFY_LOCATION}><ShopifyLocation /></PermissionRouteGuard>} />
            <Route path="/shopify/compare" element={<PermissionRouteGuard permissionKey={PERMISSION_KEYS.SHOPIFY_COMPARE}><ShopifyCompare /></PermissionRouteGuard>} />
            <Route path="/shopify" element={<Navigate to="/shopify/overview" replace />} />
            <Route path="/integrations/shopify" element={<ShopifyAccounts />} />
          </Route>

          {/* Integrations Routes */}
          <Route path="/integrations/meta" element={<MetaAccounts />} />
          <Route path="/integrations/google" element={<GoogleIntegration />} />
          <Route path="/integrations" element={<Navigate to="/integrations/meta" replace />} />

          {/* Backwards Compatibility Redirects */}
          <Route path="/settings/accounts" element={<Navigate to="/integrations/meta" replace />} />
          <Route path="/settings" element={<Navigate to="/integrations/meta" replace />} />
        </Route>

        {/* Fallback Catch-all Route */}
        <Route path="*" element={<FallbackRoute user={user} authLoading={authLoading} />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default Router;
