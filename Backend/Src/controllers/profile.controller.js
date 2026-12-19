const { sendSuccess, sendError } = require("../utils/api-response.util");
const logger = require("../utils/logger.util");
const { logAuditEvent } = require("../utils/audit-logger.util");
const User = require("../models/user.model");
const { invalidateUserCache } = require("../utils/user-cache.util");

/**
 * Phase 4 - P4.2 / P4.3: preference updates use an atomic single-path update instead of req.user.save().
 * req.user is the cached document shared by the user's concurrent requests; saving it concurrently raised Mongoose
 * ParallelSaveError (500) and could write paths changed by another request. After the update the cached copy is
 * refreshed locally and invalidated on every instance.
 */
const updatePreferencePath = async (user, path, value) => {
  await User.updateOne({ _id: user._id }, { $set: { [`preferences.${path}`]: value } });
  if (!user.preferences) user.preferences = {};
  user.preferences[path] = value;
  invalidateUserCache(user._id);
};

/**
 * GET /api/profile
 * Get current authenticated user profile
 */
const getProfile = async (req, res, next) => {
  try {
    return sendSuccess(res, 200, "Profile retrieved successfully", {
      user: req.user.toJSON ? req.user.toJSON() : req.user,
      attributionEnabled: Boolean(req.user.attributionEnabled),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/profile/upgrade-role
 * Self-service role upgrades are permanently disabled (Phase 1 - P0.4).
 *
 * Previously any authenticated user who knew a shared ADMIN_UPGRADE_KEY could promote themselves to
 * admin (or root admin). Role changes are now only possible through:
 * - PATCH /api/admin/users/:userId/role and POST /api/admin/admins (Root Administrator only), or
 * - the operator-run bootstrap script `node scripts/bootstrap-root-admin.js` (only when no Root Administrator exists).
 *
 * The route is kept so attempts get a clear 403 envelope, are rate limited and are audit logged.
 * The request body (which may contain a guessed key) is never logged or stored.
 */
const upgradeRole = async (req, res, next) => {
  try {
    logger.warn(`Blocked self-service role upgrade attempt by user ${req.user._id} (role: ${req.user.role})`);

    await logAuditEvent({
      actorId: req.user._id,
      targetUserId: req.user._id,
      organizationId: req.user.organizationId || null,
      action: "ROLE_UPGRADE_BLOCKED",
      oldValue: { role: req.user.role },
      newValue: null,
      metadata: { endpoint: "POST /api/profile/upgrade-role" },
    });

    return sendError(
      res,
      403,
      "Self-service role upgrades are disabled. Please ask the Root Administrator to change your role."
    );
  } catch (error) {
    next(error);
  }
};

const ALLOWED_META_METRICS = [
  "amount-spent",
  "impressions",
  "reach",
  "purchases",
  "purchase-value",
  "clicks",
  "ctr",
  "cpm",
  "cpc",
  "frequency",
  "add-to-cart",
  "checkout-initiated",
  "purchase-roas",
  "cost-per-purchase",
];

const ALLOWED_SHOPIFY_METRICS = [
  "grossSales",
  "netSales",
  "orders",
  "discounts",
  "customers",
  "aov",
  "prepaid",
  "cod",
  "cancelled",
];

/**
 * GET /api/profile/kpi-preferences
 * Retrieve authenticated user's KPI card preferences for Business Dashboard
 */
const getKpiPreferences = async (req, res, next) => {
  try {
    const kpiPrefs = req.user.preferences?.kpiPreferences || {
      meta: ["amount-spent", "impressions", "purchases", "purchase-value", "reach"],
      shopify: ["grossSales", "netSales", "orders", "discounts", "customers"],
    };

    return sendSuccess(res, 200, "KPI preferences retrieved successfully", kpiPrefs);
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/profile/kpi-preferences
 * Save authenticated user's KPI card preferences for Business Dashboard
 */
const updateKpiPreferences = async (req, res, next) => {
  try {
    const { meta, shopify } = req.body || {};

    if (!Array.isArray(meta) || meta.length === 0 || meta.length > 5) {
      return sendError(res, 400, "Meta metrics selection must contain between 1 and 5 items.");
    }

    if (!Array.isArray(shopify) || shopify.length === 0 || shopify.length > 5) {
      return sendError(res, 400, "Shopify metrics selection must contain between 1 and 5 items.");
    }

    // Whitelist Validation
    const validMeta = meta.filter((id) => ALLOWED_META_METRICS.includes(id));
    const validShopify = shopify.filter((id) => ALLOWED_SHOPIFY_METRICS.includes(id));

    if (validMeta.length === 0) {
      return sendError(res, 400, "Invalid Meta metric selection.");
    }
    if (validShopify.length === 0) {
      return sendError(res, 400, "Invalid Shopify metric selection.");
    }

    await updatePreferencePath(req.user, "kpiPreferences", { meta: validMeta, shopify: validShopify });
    logger.info(`KPI preferences updated for user ${req.user._id}`);

    return sendSuccess(res, 200, "KPI preferences updated successfully", req.user.preferences.kpiPreferences);
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/profile/navigation-preferences
 * Save authenticated user's personal navigation UI preferences (hiddenFeatures array)
 */
const updateNavigationPreferences = async (req, res, next) => {
  try {
    const { hiddenFeatures } = req.body || {};

    if (!Array.isArray(hiddenFeatures)) {
      return sendError(res, 400, "hiddenFeatures must be an array of feature keys.");
    }

    await updatePreferencePath(
      req.user,
      "hiddenFeatures",
      hiddenFeatures.filter((item) => typeof item === "string").slice(0, 200)
    );
    logger.info(`Navigation preferences updated for user ${req.user._id}`);

    return sendSuccess(
      res,
      200,
      "Navigation preferences updated successfully",
      {
        user: req.user.toJSON ? req.user.toJSON() : req.user,
        hiddenFeatures: req.user.preferences.hiddenFeatures,
      }
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProfile,
  upgradeRole,
  getKpiPreferences,
  updateKpiPreferences,
  updateNavigationPreferences,
};
