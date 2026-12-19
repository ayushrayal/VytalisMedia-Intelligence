/**
 * Dashboard Routes for Vytalis Intelligence (Phase 3 - Task #16).
 * Defines aggregated dashboard analytics endpoints.
 */

const express = require("express");
const router = express.Router();
const dashboardController = require("../controllers/dashboard.controller");
const { protect, requireEffectivePermission } = require("../middleware/auth.middleware");
const { metaDateError } = require("../validators/meta-analytics.validator");
const { sendError } = require("../utils/api-response.util");
const { requireOrganizationAccess } = require("../middleware/organization-auth.middleware");
const { rejectRepeatedDateParams } = require("../utils/query-input.util");

// Protect all dashboard routes with JWT authentication & multi-tenant organization isolation
router.use(protect);
router.use(requireOrganizationAccess);
router.use(rejectRepeatedDateParams); // Phase 5: repeated date params are a 400, not a 500

/**
 * @route   GET /api/dashboard/overview
 * @desc    Fetch aggregated Meta, Shopify, and Attribution overview analytics in one parallel call
 * @access  Private
 */
// Phase 5: same date rules as the Meta routes (the query is passed to the Meta, Shopify and Attribution services).
const validateDashboardDates = (req, res, next) => {
  const q = req.query || {};
  const preset = q.datePreset ?? q.date_preset;
  const from = q.dateFrom ?? q.date_from;
  const to = q.dateTo ?? q.date_to;
  if (preset && (from || to)) {
    return sendError(res, 400, "Ambiguous date parameters. Cannot supply both datePreset and custom date range (dateFrom/dateTo)");
  }
  if ((from && !to) || (!from && to)) {
    return sendError(res, 400, "Both dateFrom and dateTo must be provided for a custom date range");
  }
  const error = metaDateError(preset, from, to);
  return error ? sendError(res, 400, error) : next();
};

router.get("/overview", requireEffectivePermission("dashboard.view"), validateDashboardDates, dashboardController.getOverviewAggregation);

module.exports = router;
