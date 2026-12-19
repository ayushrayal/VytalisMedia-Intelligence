const express = require("express");
const router = express.Router();
const adminController = require("../controllers/admin.controller");
const { protect, requireRootAdmin, requireAdmin, requireEffectivePermission } = require("../middleware/auth.middleware");

// All user management routes require JWT Authentication & Admin/RootAdmin authority
router.use(protect);
router.use(requireAdmin);


/**
 * Operational metrics (Phase 4 - P4.5): per-instance counters and p50/p95 timings (HTTP routes, cache, Windsor,
 * MongoDB). Root Administrator only; contains no customer data.
 */
router.get("/system/metrics", requireRootAdmin, (req, res) => {
  const metrics = require("../utils/metrics.util");
  const cacheUtil = require("../utils/cache.util");
  const { sendSuccess } = require("../utils/api-response.util");
  return sendSuccess(res, 200, "System metrics", {
    ...metrics.snapshot(),
    redis: cacheUtil.getStatus(),
  });
});

/**
 * Admins Management Routes
 */
router.get("/users/counts", adminController.getUserCounts);
router.get("/users/admins", requireEffectivePermission("user_management.admins"), adminController.getAllAdmins);
router.post("/admins", requireRootAdmin, adminController.createAdmin);

/**
 * Clients Management Routes
 */
router.get("/users/clients", requireEffectivePermission("user_management.clients"), adminController.getAllClients);
router.post("/clients", requireEffectivePermission("user_management.clients"), adminController.createClient);
// Backward compatibility fallback for POST /api/admin/users
router.post("/users", requireEffectivePermission("user_management.clients"), adminController.createClient);

/**
 * Members Management Routes
 */
router.get("/users/members", requireEffectivePermission("user_management.members"), adminController.getAllMembers);
router.post("/members", requireEffectivePermission("user_management.members"), adminController.createMember);

/**
 * Permissions, Status, & Role Management Routes
 */
router.patch("/users/:userId/permissions", requireEffectivePermission("user_management.members"), adminController.updateUserPermissions);
router.patch("/users/:userId/status", requireEffectivePermission("user_management.members"), adminController.updateUserStatus);
router.patch("/users/:userId/role", requireRootAdmin, adminController.updateUserRole);
router.delete("/users/:userId", requireEffectivePermission("user_management.members"), adminController.deleteUser);

/**
 * Global System Restrictions & Metric Registry Routes
 */
router.get("/global-settings", adminController.getGlobalSettings);
router.patch("/global-settings", requireRootAdmin, adminController.updateGlobalSettings);
router.get("/metric-registry", adminController.getMetricRegistry);

/**
 * Admin Organization Assignment Routes
 */
router.post("/organizations/:organizationId/admins", requireRootAdmin, adminController.assignAdminToOrganization);
router.delete("/organizations/:organizationId/admins/:adminId", requireRootAdmin, adminController.unassignAdminFromOrganization);

module.exports = router;
