import {
  LayoutGrid,
  BarChart3,
  Megaphone,
  Layers,
  Image as ImageIcon,
  Users,
  MapPin,
  ShoppingCart,
  Package,
  Target,
  Trophy,
  TrendingDown,
  Shield,
  ArrowLeftRight,
  Boxes,
  UserRound,
} from "lucide-react";
import { PERMISSION_KEYS } from "../config/permission-registry.js";
import { MetaIcon, ShopifyIcon, GoogleIcon } from "../components/shared/brand-icons.jsx";

/**
 * Navigation model shared by the desktop sidebar, the mobile tab bar, the "More" sheet and the mobile section tabs.
 * Permission keys and hidden-feature keys are unchanged from the previous layout, so access rules are identical.
 */

const ANALYTICS = [
  { key: "overview", label: "Overview", route: "/overview", permissionKey: PERMISSION_KEYS.DASHBOARD_VIEW, icon: LayoutGrid },
  {
    key: "meta",
    label: "Meta Ads",
    shortLabel: "Meta",
    icon: MetaIcon,
    basePath: "/meta",
    permissionKey: PERMISSION_KEYS.META_VIEW,
    children: [
      { route: "/meta/overview", label: "Overview", permissionKey: PERMISSION_KEYS.META_OVERVIEW, icon: BarChart3 },
      { route: "/meta/campaigns", label: "Campaigns", permissionKey: PERMISSION_KEYS.META_CAMPAIGNS, icon: Megaphone },
      { route: "/meta/adsets", label: "Ad Sets", permissionKey: PERMISSION_KEYS.META_ADSETS, icon: Layers },
      { route: "/meta/creatives", label: "Creatives", permissionKey: PERMISSION_KEYS.META_CREATIVES, icon: ImageIcon },
      { route: "/meta/winning-creatives", label: "Winning Creatives", permissionKey: PERMISSION_KEYS.META_WINNING_CREATIVES, icon: Trophy },
      { route: "/meta/poor-performers", label: "Poor Performers", permissionKey: PERMISSION_KEYS.META_POOR_PERFORMERS, icon: TrendingDown },
      { route: "/meta/audience", label: "Audience", permissionKey: PERMISSION_KEYS.META_AUDIENCE, icon: Users },
      { route: "/meta/places", label: "Places", permissionKey: PERMISSION_KEYS.META_PLACES, icon: MapPin },
      { route: "/meta/compare", label: "Compare", permissionKey: PERMISSION_KEYS.META_COMPARE, icon: ArrowLeftRight },
    ],
  },
  {
    key: "shopify",
    label: "Shopify",
    icon: ShopifyIcon,
    basePath: "/shopify",
    permissionKey: PERMISSION_KEYS.SHOPIFY_VIEW,
    children: [
      { route: "/shopify/overview", label: "Overview", permissionKey: PERMISSION_KEYS.SHOPIFY_OVERVIEW, icon: BarChart3 },
      { route: "/shopify/orders", label: "Orders", permissionKey: PERMISSION_KEYS.SHOPIFY_ORDERS, icon: ShoppingCart },
      { route: "/shopify/products", label: "Products", permissionKey: PERMISSION_KEYS.SHOPIFY_PRODUCTS, icon: Package },
      { route: "/shopify/inventory", label: "Inventory", permissionKey: PERMISSION_KEYS.SHOPIFY_INVENTORY, icon: Boxes },
      { route: "/shopify/customers", label: "Customers", permissionKey: PERMISSION_KEYS.SHOPIFY_CUSTOMERS, icon: Users },
      { route: "/shopify/location", label: "Locations", permissionKey: PERMISSION_KEYS.SHOPIFY_LOCATION, icon: MapPin },
      { route: "/shopify/compare", label: "Compare", permissionKey: PERMISSION_KEYS.SHOPIFY_COMPARE, icon: ArrowLeftRight },
    ],
  },
  { key: "attribution", label: "Attribution", route: "/attribution", permissionKey: PERMISSION_KEYS.ATTRIBUTION_VIEW, icon: Target },
];

const INTEGRATIONS = [
  { route: "/integrations/meta", label: "Meta", permissionKey: PERMISSION_KEYS.META_VIEW, icon: MetaIcon },
  { route: "/integrations/shopify", label: "Shopify", permissionKey: PERMISSION_KEYS.SHOPIFY_VIEW, icon: ShopifyIcon },
  { route: "/integrations/google", label: "Google", permissionKey: null, icon: GoogleIcon },
];

/**
 * Builds the navigation the current user may see.
 * @returns {{ analytics: Array, integrations: Array, admin: Array, account: Array }}
 */
export const buildNavigation = ({ user, hasPermission }) => {
  const hidden = Array.isArray(user?.preferences?.hiddenFeatures) ? user.preferences.hiddenFeatures : [];
  const isHidden = (key, permKey) => hidden.includes(key) || (permKey ? hidden.includes(permKey) : false);

  const analytics = [];
  ANALYTICS.forEach((item) => {
    if (isHidden(item.key, item.permissionKey)) return;
    if (item.route) {
      if (item.permissionKey && !hasPermission(item.permissionKey)) return;
      analytics.push(item);
      return;
    }
    const children = (item.children || []).filter((child) => hasPermission(child.permissionKey));
    if (!hasPermission(item.permissionKey) || children.length === 0) return;
    analytics.push({ ...item, children });
  });

  const integrations = INTEGRATIONS.filter((item) => !item.permissionKey || hasPermission(item.permissionKey));

  const admin = [];
  const isAdmin = Boolean(user && (user.role === "root_admin" || user.role === "admin" || user.isRootAdmin === true));
  if (isAdmin) admin.push({ route: "/admin/users", label: "User Management", icon: Shield });
  if (user?.role === "client") admin.push({ route: "/team", label: "Team", icon: Users });

  const account = [{ route: "/profile", label: "Profile", icon: UserRound }];

  return { analytics, integrations, admin, account };
};

/** Finds the section and page for a pathname (breadcrumbs, mobile title and section tabs). */
export const resolveLocation = (nav, pathname) => {
  for (const item of nav.analytics) {
    if (item.route && pathname.startsWith(item.route)) return { section: null, page: item };
    if (item.children && pathname.startsWith(item.basePath)) {
      const page = item.children.find((c) => pathname.startsWith(c.route)) || null;
      return { section: item, page };
    }
  }
  const groups = [
    ["Integrations", nav.integrations],
    ["Management", nav.admin],
    ["Account", nav.account],
  ];
  for (const [label, list] of groups) {
    const page = list.find((c) => pathname.startsWith(c.route));
    if (page) return { section: { label }, page };
  }
  if (pathname.startsWith("/user-management")) return { section: { label: "Management" }, page: { label: "User Management" } };
  if (pathname.startsWith("/team-management")) return { section: { label: "Management" }, page: { label: "Team" } };
  return { section: null, page: null };
};
