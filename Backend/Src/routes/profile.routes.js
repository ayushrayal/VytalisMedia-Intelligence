const express = require("express");
const router = express.Router();
const profileController = require("../controllers/profile.controller");
const { protect } = require("../middleware/auth.middleware");
const { createRateLimiter } = require("../middleware/rate-limit.middleware");

// Strict limiter for the disabled self-service upgrade endpoint (blocks key guessing / log flooding).
const roleUpgradeRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  keyPrefix: "profile:upgrade-role",
  errorMessage: "Too many role upgrade attempts. Please try again later.",
});

// Protect all Profile endpoints with JWT authentication
router.use(protect);

/**
 * @route   GET /api/profile
 * @desc    Get current user profile
 * @access  Private
 */
router.get("/", profileController.getProfile);

/**
 * @route   POST /api/profile/upgrade-role
 * @desc    Disabled: self-service role upgrades are rejected with 403 and audit logged
 * @access  Private
 */
router.post("/upgrade-role", roleUpgradeRateLimiter, profileController.upgradeRole);

/**
 * @route   GET /api/profile/kpi-preferences
 * @desc    Get dashboard KPI card preferences
 * @access  Private
 */
router.get("/kpi-preferences", profileController.getKpiPreferences);

/**
 * @route   PUT /api/profile/kpi-preferences
 * @desc    Update dashboard KPI card preferences
 * @access  Private
 */
router.put("/kpi-preferences", profileController.updateKpiPreferences);

/**
 * @route   PUT /api/profile/navigation-preferences
 * @desc    Update personal navigation UI preferences (hiddenFeatures)
 * @access  Private
 */
router.put("/navigation-preferences", profileController.updateNavigationPreferences);

module.exports = router;
