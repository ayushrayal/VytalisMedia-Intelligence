/**
 * Phase 1 - P0.4: self-service privilege escalation is removed; legitimate Root Admin role management is intact.
 * Mongoose model calls are stubbed per test (no database). Redis is not connected (in-memory rate limits).
 */
process.env.NODE_ENV = "production";
process.env.JWT_SECRET_TOKEN = "test-access-secret";
process.env.ADMIN_UPGRADE_KEY = "legacy-upgrade-key"; // even with the old key configured, nothing may be upgraded

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");

const User = require("../Src/models/user.model");
const AuditLog = require("../Src/models/audit-log.model");
const { generateAccessToken } = require("../Src/utils/jwt.util");
const { resetMemoryFallback } = require("../Src/middleware/rate-limit.middleware");
const { clearAllUserCaches } = require("../Src/utils/user-cache.util");
const app = require("../Src/app");

let server;
const users = new Map();
const auditEntries = [];
const saved = [];
const originals = {};

const makeUser = (fields) => {
  const doc = new User({ name: "U", password: "x", status: "active", ...fields });
  doc.isNew = false;
  doc.save = async function () {
    saved.push({ id: String(this._id), role: this.role, isRootAdmin: this.isRootAdmin });
    return this;
  };
  users.set(String(doc._id), doc);
  return doc;
};

const call = (method, path, user, body) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: server.address().port,
        method,
        path,
        headers: { "content-type": "application/json", cookie: `access_token=${generateAccessToken({ id: user._id })}` },
      },
      (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => resolve({ status: res.statusCode, body: d ? JSON.parse(d) : null }));
      }
    );
    req.on("error", reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });

describe("role upgrade protection", () => {
  before(async () => {
    originals.findById = User.findById;
    originals.updateOne = User.updateOne;
    originals.exists = User.exists;
    originals.auditCreate = AuditLog.create;
    User.findById = async (id) => users.get(String(id)) || null;
    User.updateOne = async () => ({ acknowledged: true, matchedCount: 1, modifiedCount: 1 });
    User.exists = async () => null; // "no root admin exists" - the most dangerous case for the old endpoint
    AuditLog.create = async (entry) => {
      auditEntries.push(entry);
      return entry;
    };
    server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  });

  after(async () => {
    Object.assign(User, { findById: originals.findById, updateOne: originals.updateOne, exists: originals.exists });
    AuditLog.create = originals.auditCreate;
    await new Promise((r) => server.close(r));
  });

  beforeEach(() => {
    users.clear();
    saved.length = 0;
    auditEntries.length = 0;
    resetMemoryFallback();
    clearAllUserCaches();
  });

  for (const role of ["client", "member", "admin"]) {
    test(`a ${role} cannot promote themselves with the (formerly valid) upgrade key`, async () => {
      const u = makeUser({ email: `${role}@example.test`, role });
      const res = await call("POST", "/api/profile/upgrade-role", u, { key: "legacy-upgrade-key" });
      assert.equal(res.status, 403);
      assert.equal(res.body.success, false);
      assert.equal(u.role, role);
      assert.equal(u.isRootAdmin, false);
      assert.equal(saved.length, 0, "no user document may be saved");
      assert.equal(auditEntries.length, 1);
      assert.equal(auditEntries[0].action, "ROLE_UPGRADE_BLOCKED");
      assert.equal(JSON.stringify(auditEntries[0]).includes("legacy-upgrade-key"), false, "the submitted key is never stored");
    });
  }

  test("upgrade attempts are rate limited", async () => {
    const u = makeUser({ email: "spammer@example.test", role: "client" });
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await call("POST", "/api/profile/upgrade-role", u, { key: `guess-${i}` })).status);
    assert.deepEqual(statuses, [403, 403, 403, 403, 403, 429, 429]);
  });

  test("a client cannot use the Root Admin role-change API on themselves", async () => {
    const u = makeUser({ email: "client2@example.test", role: "client" });
    const res = await call("PATCH", `/api/admin/users/${u._id}/role`, u, { role: "admin" });
    assert.equal(res.status, 403);
    assert.equal(u.role, "client");
  });

  test("an admin cannot use the Root Admin role-change API", async () => {
    const admin = makeUser({ email: "admin2@example.test", role: "admin" });
    const res = await call("PATCH", `/api/admin/users/${admin._id}/role`, admin, { role: "root_admin" });
    assert.equal(res.status, 403);
    assert.equal(admin.role, "admin");
  });

  test("a Root Admin still passes the role-change authorization guard (legitimate path preserved)", async () => {
    const root = makeUser({ email: "root@example.test", role: "root_admin", isRootAdmin: true });
    // The controller then validates its own input; reaching it (any status other than 401/403/429) proves the guard allows root.
    const res = await call("PATCH", `/api/admin/users/not-a-valid-id/role`, root, { role: "admin" });
    assert.notEqual(res.status, 401);
    assert.notEqual(res.status, 403);
    assert.notEqual(res.status, 429);
  });
});

describe("controlled bootstrap script", () => {
  const { bootstrapRootAdmin, parseArgs } = require("../scripts/bootstrap-root-admin");

  test("parses arguments; dry run by default", () => {
    assert.deepEqual(parseArgs(["--email", "a@b.c"]), { email: "a@b.c", confirm: false });
    assert.deepEqual(parseArgs(["--email", "a@b.c", "--confirm"]), { email: "a@b.c", confirm: true });
  });

  test("refuses when a Root Administrator already exists", async () => {
    const original = User.exists;
    User.exists = async () => ({ _id: new mongoose.Types.ObjectId() });
    try {
      const result = await bootstrapRootAdmin({ email: "x@example.test", confirm: true });
      assert.equal(result.status, "refused");
    } finally {
      User.exists = original;
    }
  });

  test("dry run changes nothing", async () => {
    const originalExists = User.exists;
    const originalFindOne = User.findOne;
    const u = makeUser({ email: "owner@example.test", role: "client" });
    User.exists = async () => null;
    User.findOne = async () => u;
    try {
      const result = await bootstrapRootAdmin({ email: "owner@example.test", confirm: false });
      assert.equal(result.status, "dry-run");
      assert.equal(u.role, "client");
      assert.equal(saved.length, 0);
    } finally {
      User.exists = originalExists;
      User.findOne = originalFindOne;
    }
  });
});
