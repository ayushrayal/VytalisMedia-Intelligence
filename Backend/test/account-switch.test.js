/**
 * Phase 1 - P0.6: active-account switching.
 * Mongoose reads are stubbed (no database). Document save() is intentionally NOT stubbed: without a
 * connection a real save() stays pending, so any code path that still saves the shared cached user
 * document twice would fail with ParallelSaveError (or hang) and these tests would catch it.
 */
process.env.NODE_ENV = "production";
process.env.JWT_SECRET_TOKEN = "test-access-secret";

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");

const User = require("../Src/models/user.model");
const Organization = require("../Src/models/organization.model");
const GlobalSettings = require("../Src/models/global-settings.model");
const AdminAssignment = require("../Src/models/admin-assignment.model");
const { generateAccessToken } = require("../Src/utils/jwt.util");
const { clearAllUserCaches } = require("../Src/utils/user-cache.util");
const { resetMemoryFallback } = require("../Src/middleware/rate-limit.middleware");
const app = require("../Src/app");

// Fail fast instead of buffering for 10 s if anything touches the (absent) database unexpectedly.
mongoose.set("bufferTimeoutMS", 1500);

let server;
let client;
let org;
let updateCalls;
const originals = {};

const call = (method, path, body) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: server.address().port,
        method,
        path,
        headers: { "content-type": "application/json", cookie: `access_token=${generateAccessToken({ id: client._id })}` },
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

/** Emulates MongoDB's filtered update against the in-memory client document. */
const fakeUpdateOne = async (filter, update) => {
  updateCalls.push({ filter, update });
  if (String(filter._id) !== String(client._id)) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
  const metaId = filter["integrations.meta.accountId"];
  const shopName = filter["integrations.shopify.accountName"];
  if (metaId && !client.integrations.meta.some((a) => a.accountId === metaId)) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
  if (shopName && !client.integrations.shopify.some((a) => a.accountName === shopName)) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
  await new Promise((r) => setTimeout(r, 5));
  return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
};

describe("active account switching", () => {
  before(async () => {
    originals.userFindById = User.findById;
    originals.userUpdateOne = User.updateOne;
    originals.orgFindById = Organization.findById;
    originals.orgFindOne = Organization.findOne;
    originals.gsFindOne = GlobalSettings.findOne;
    originals.aaFindOne = AdminAssignment.findOne;
    User.findById = async (id) => (String(id) === String(client._id) ? client : null);
    User.updateOne = fakeUpdateOne;
    Organization.findById = () => ({ lean: async () => org });
    Organization.findOne = () => ({ lean: async () => org });
    GlobalSettings.findOne = () => ({ lean: () => ({ maxTimeMS: async () => ({ globalDeniedPermissions: [] }) }) });
    AdminAssignment.findOne = () => ({ lean: async () => null }); // no supervising admin
    server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  });

  after(async () => {
    User.findById = originals.userFindById;
    User.updateOne = originals.userUpdateOne;
    Organization.findById = originals.orgFindById;
    Organization.findOne = originals.orgFindOne;
    GlobalSettings.findOne = originals.gsFindOne;
    AdminAssignment.findOne = originals.aaFindOne;
    await new Promise((r) => server.close(r));
  });

  beforeEach(() => {
    clearAllUserCaches();
    resetMemoryFallback();
    updateCalls = [];
    const orgId = new mongoose.Types.ObjectId();
    client = new User({
      name: "Client",
      email: "client@example.test",
      password: "x",
      role: "client",
      organizationId: orgId,
      assignedPermissions: [
        { key: "meta.view", allowed: true },
        { key: "shopify.view", allowed: true },
      ],
      integrations: {
        meta: [
          { accountId: "1111111111", accountName: "Brand A" },
          { accountId: "2222222222", accountName: "Brand B" },
        ],
        shopify: [
          { accountName: "brand-a.myshopify.com", shopName: "Brand A" },
          { accountName: "brand-b.myshopify.com", shopName: "Brand B" },
        ],
      },
      preferences: { activeMetaAccount: "1111111111", activeShopifyAccount: "brand-a.myshopify.com" },
    });
    client.isNew = false;
    // Last activity 10 minutes ago: the first request also refreshes lastActiveAt (the original ParallelSaveError trigger).
    client.lastActiveAt = new Date(Date.now() - 10 * 60 * 1000);
    org = { _id: orgId, ownerId: client._id, status: "active", name: "Org" };
  });

  test("switching after 5+ minutes idle succeeds (previously: concurrent save -> ParallelSaveError -> 500)", async () => {
    const res = await call("PATCH", "/api/meta/accounts/active", { accountId: "2222222222" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.activeMetaAccount, "2222222222");

    const prefUpdate = updateCalls.find((c) => c.update.$set["preferences.activeMetaAccount"]);
    assert.ok(prefUpdate, "selection persisted with an atomic update");
    assert.equal(prefUpdate.filter["integrations.meta.accountId"], "2222222222", "write is guarded by account ownership");
    assert.ok(updateCalls.some((c) => c.update.$set.lastActiveAt), "lastActiveAt updated atomically, not via save()");

    const after = await call("GET", "/api/meta/accounts");
    assert.equal(after.status, 200);
    assert.equal(after.body.data.activeMetaAccount, "2222222222");
  });

  test("two tabs switching at the same time both succeed without save conflicts", async () => {
    const [a, b] = await Promise.all([
      call("PATCH", "/api/meta/accounts/active", { accountId: "2222222222" }),
      call("PATCH", "/api/meta/accounts/active", { accountId: "1111111111" }),
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
  });

  test("switching to an account that is not connected to the organisation is rejected", async () => {
    const res = await call("PATCH", "/api/meta/accounts/active", { accountId: "9999999999" });
    assert.equal(res.status, 404);
    assert.equal(client.preferences.activeMetaAccount, "1111111111");
    assert.equal(updateCalls.filter((c) => c.update.$set["preferences.activeMetaAccount"]).length, 0);
  });

  test("an account removed between check and write is not activated", async () => {
    User.updateOne = async (filter, update) => {
      updateCalls.push({ filter, update });
      return update.$set["preferences.activeMetaAccount"] ? { acknowledged: true, matchedCount: 0, modifiedCount: 0 } : { matchedCount: 1 };
    };
    try {
      const res = await call("PATCH", "/api/meta/accounts/active", { accountId: "2222222222" });
      assert.equal(res.status, 404);
      assert.equal(client.preferences.activeMetaAccount, "1111111111");
    } finally {
      User.updateOne = fakeUpdateOne;
    }
  });

  test("Shopify store switching uses the same safe path", async () => {
    const res = await call("PATCH", "/api/shopify/accounts/active", { accountName: "brand-b.myshopify.com" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.activeShopifyAccount, "brand-b.myshopify.com");
    const prefUpdate = updateCalls.find((c) => c.update.$set["preferences.activeShopifyAccount"]);
    assert.equal(prefUpdate.filter["integrations.shopify.accountName"], "brand-b.myshopify.com");
  });
});
