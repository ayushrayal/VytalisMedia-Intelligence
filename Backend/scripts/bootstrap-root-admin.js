#!/usr/bin/env node
/**
 * Controlled Root Administrator bootstrap (Phase 1 - P0.4).
 *
 * Replaces the removed self-service `POST /api/profile/upgrade-role` flow. Run by an operator with
 * database access, only for first-time setup:
 *
 *   node scripts/bootstrap-root-admin.js --email owner@example.com            (dry run, changes nothing)
 *   node scripts/bootstrap-root-admin.js --email owner@example.com --confirm  (applies the change)
 *
 * Safety rules:
 * - Refuses to run if ANY Root Administrator already exists (use the Root Admin UI/API instead).
 * - Promotes an EXISTING, active account only (create it through normal signup first).
 * - Writes a ROLE_CHANGED audit log entry.
 * - Uses MONGODB_URI from the environment / .env; never prints connection strings.
 */

const path = require("path");

const parseArgs = (argv) => {
  const args = { email: null, confirm: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--email") args.email = argv[++i] || null;
    else if (argv[i] === "--confirm") args.confirm = true;
  }
  return args;
};

/**
 * Core bootstrap logic (exported for tests). Requires an open Mongoose connection.
 *
 * @param {Object} options
 * @param {string} options.email - Email of the existing account to promote
 * @param {boolean} options.confirm - Apply the change (false = dry run)
 * @returns {Promise<{ status: string, message: string }>}
 */
const bootstrapRootAdmin = async ({ email, confirm }) => {
  const User = require("../Src/models/user.model");
  const { getNextSequenceValue } = require("../Src/models/counter.model");
  const { logAuditEvent } = require("../Src/utils/audit-logger.util");

  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail) {
    return { status: "error", message: "Usage: node scripts/bootstrap-root-admin.js --email <existing-user-email> [--confirm]" };
  }

  const existingRoot = await User.exists({ $or: [{ role: "root_admin" }, { isRootAdmin: true }] });
  if (existingRoot) {
    return {
      status: "refused",
      message: "A Root Administrator already exists. Bootstrap is disabled; use the Root Administrator account to manage roles.",
    };
  }

  const user = await User.findOne({ email: cleanEmail });
  if (!user) {
    return { status: "error", message: `No account found for ${cleanEmail}. Create it through normal signup first.` };
  }
  if (user.status === "disabled") {
    return { status: "error", message: `Account ${cleanEmail} is disabled.` };
  }

  if (!confirm) {
    return { status: "dry-run", message: `Dry run: ${cleanEmail} (current role: ${user.role}) would become Root Administrator. Re-run with --confirm to apply.` };
  }

  const previousRole = user.role;
  user.role = "root_admin";
  user.isRootAdmin = true;
  if (typeof user.rootAdminRank !== "number") {
    user.rootAdminRank = await getNextSequenceValue("rootAdminRank");
  }
  await user.save();

  await logAuditEvent({
    actorId: user._id,
    targetUserId: user._id,
    action: "ROLE_CHANGED",
    oldValue: { role: previousRole },
    newValue: { role: "root_admin", isRootAdmin: true },
    metadata: { source: "scripts/bootstrap-root-admin.js" },
  });

  return { status: "applied", message: `${cleanEmail} is now the Root Administrator.` };
};

const main = async () => {
  require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
  const mongoose = require("mongoose");
  const args = parseArgs(process.argv.slice(2));

  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI is not set.");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    const result = await bootstrapRootAdmin(args);
    console.log(`[${result.status}] ${result.message}`);
    process.exitCode = result.status === "applied" || result.status === "dry-run" ? 0 : 1;
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  main().catch((err) => {
    console.error(`Bootstrap failed: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { bootstrapRootAdmin, parseArgs };
