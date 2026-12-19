/**
 * Regression tests for src/lib/http.js (run with: npm test).
 * Uses Node's built-in test runner and a scripted fetch mock; no network, no browser.
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { http, invalidateAccountScopedRequests } from "./http.js";

const HANG_TIMEOUT_MS = 2000;
let server; // scripted fake backend state
let authExpiredEvents = 0;

globalThis.window = {
  dispatchEvent: (event) => {
    if (event?.type === "vytalis:auth-expired") authExpiredEvents += 1;
    return true;
  },
};

const jsonResponse = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: (name) => (name.toLowerCase() === "content-type" ? "application/json" : null) },
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const tick = (ms = 2) => new Promise((resolve) => setTimeout(resolve, ms));

/** Fails the test instead of hanging forever when a promise never settles (the original bug). */
const settleWithin = (promise, label) =>
  Promise.race([
    promise.then(
      (value) => ({ settled: "resolved", value }),
      (error) => ({ settled: "rejected", error })
    ),
    new Promise((resolve) => setTimeout(() => resolve({ settled: "HUNG", label }), HANG_TIMEOUT_MS)),
  ]);

beforeEach(() => {
  authExpiredEvents = 0;
  server = {
    tokenValid: false,
    refreshStatus: 200, // status returned by /auth/refresh
    refreshCalls: 0,
    dataCalls: 0,
    alwaysUnauthorized: false,
  };
  globalThis.fetch = async (url) => {
    await tick();
    if (url.endsWith("/auth/refresh")) {
      server.refreshCalls += 1;
      await tick(10);
      if (server.refreshStatus === 200) server.tokenValid = true;
      return jsonResponse(server.refreshStatus, { success: server.refreshStatus === 200 });
    }
    server.dataCalls += 1;
    if (!server.tokenValid || server.alwaysUnauthorized) {
      return jsonResponse(401, { success: false, message: "Not authorized, token failed" });
    }
    return jsonResponse(200, { success: true, message: "ok", data: { url }, meta: null, errors: null });
  };
});

test("GET retries and resolves after a successful token refresh (regression: previously hung forever)", async () => {
  const outcome = await settleWithin(http.get("/meta/accounts"), "single GET");
  assert.equal(outcome.settled, "resolved", "request must not hang after refresh");
  assert.equal(outcome.value.data.url, "/api/meta/accounts");
  assert.equal(server.refreshCalls, 1);
  assert.equal(server.dataCalls, 2, "original request + exactly one retry");
  assert.equal(authExpiredEvents, 0);
});

test("simultaneous GETs during expiry share one refresh and all resolve", async () => {
  const urls = ["/meta/accounts", "/shopify/accounts", "/meta/analytics/overview?datePreset=last_7d", "/profile/kpi-preferences"];
  const outcomes = await Promise.all(urls.map((u) => settleWithin(http.get(u), u)));
  for (const o of outcomes) assert.equal(o.settled, "resolved");
  assert.equal(server.refreshCalls, 1, "refresh is single-flight");
  assert.equal(server.dataCalls, urls.length * 2);
});

test("identical concurrent GETs are still de-duplicated, including across the refresh retry", async () => {
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => settleWithin(http.get("/meta/accounts"), "dup")));
  for (const o of [a, b, c]) assert.equal(o.settled, "resolved");
  assert.equal(server.dataCalls, 2, "one original fetch + one retry shared by all three callers");
  assert.equal(server.refreshCalls, 1);
});

test("normal (already authenticated) GET de-duplication is preserved", async () => {
  server.tokenValid = true;
  const [a, b] = await Promise.all([http.get("/meta/analytics/campaigns"), http.get("/meta/analytics/campaigns")]);
  assert.deepEqual(a.data, b.data);
  assert.equal(server.dataCalls, 1);
  await http.get("/meta/analytics/campaigns");
  assert.equal(server.dataCalls, 2, "a later call (after completion) fetches again");
});

test("failed refresh (expired refresh token) rejects with 401 and signs the user out once", async () => {
  server.refreshStatus = 401;
  const outcome = await settleWithin(http.get("/meta/accounts"), "expired session");
  assert.equal(outcome.settled, "rejected");
  assert.equal(outcome.error.status, 401);
  assert.equal(server.refreshCalls, 1);
  assert.equal(server.dataCalls, 1, "no retry without a new session");
  assert.equal(authExpiredEvents, 1);
});

test("401 again after a successful refresh does not loop", async () => {
  server.alwaysUnauthorized = true;
  const outcome = await settleWithin(http.get("/meta/accounts"), "still unauthorized");
  assert.equal(outcome.settled, "rejected");
  assert.equal(outcome.error.status, 401);
  assert.equal(server.refreshCalls, 1, "exactly one refresh attempt");
  assert.equal(server.dataCalls, 2, "exactly one retry");
  assert.equal(authExpiredEvents, 1);
});

test("refresh temporarily unavailable (503) keeps the user signed in and returns a retryable error", async () => {
  server.refreshStatus = 503;
  const outcome = await settleWithin(http.get("/meta/accounts"), "session store down");
  assert.equal(outcome.settled, "rejected");
  assert.equal(outcome.error.status, 503);
  assert.equal(outcome.error.code, "SESSION_REFRESH_UNAVAILABLE");
  assert.equal(authExpiredEvents, 0, "a transient outage must not log the user out");
});

test("login failures do not trigger a refresh", async () => {
  globalThis.fetch = async (url) => {
    if (url.endsWith("/auth/refresh")) server.refreshCalls += 1;
    return jsonResponse(401, { success: false, message: "Invalid email or password" });
  };
  const outcome = await settleWithin(http.post("/auth/login", { email: "a@b.c", password: "x" }), "login");
  assert.equal(outcome.settled, "rejected");
  assert.equal(outcome.error.status, 401);
  assert.equal(server.refreshCalls, 0);
});

// Phase 5: an account disabled during an active session is signed out like an expired session.
test("403 ACCOUNT_DISABLED signs the user out once; an ordinary permission 403 does not", async () => {
  globalThis.fetch = async (url) => {
    if (url.includes("/meta/")) {
      return jsonResponse(403, { success: false, message: "Your account has been disabled.", data: null, meta: null, errors: { code: "ACCOUNT_DISABLED" } });
    }
    return jsonResponse(403, { success: false, message: "You don't have permission to access User Management.", data: null, meta: null, errors: null });
  };
  const disabled = await settleWithin(http.get("/meta/accounts"), "disabled");
  assert.equal(disabled.settled, "rejected");
  assert.equal(disabled.error.status, 403);
  assert.equal(disabled.error.message, "Your account has been disabled.");
  assert.equal(authExpiredEvents, 1);
  const forbidden = await settleWithin(http.get("/admin/users/admins"), "forbidden");
  assert.equal(forbidden.settled, "rejected");
  assert.equal(forbidden.error.status, 403);
  assert.equal(authExpiredEvents, 1, "a permission denial must not sign the user out");
});

// ---------------------------------------------------------------------------
// Phase 1 - P0.6: account switching must never surface the previous account's data
// ---------------------------------------------------------------------------

const installAccountAwareBackend = () => {
  const backend = { activeAccount: "acct_A", calls: [] };
  globalThis.fetch = async (url) => {
    const accountAtRequestStart = backend.activeAccount; // backend reads the active account when the request starts
    backend.calls.push({ url, account: accountAtRequestStart });
    await tick(30);
    return jsonResponse(200, { success: true, data: { account: accountAtRequestStart } });
  };
  return backend;
};

test("a GET in flight during an account switch resolves with the new account's data", async () => {
  const backend = installAccountAwareBackend();
  const pending = http.get("/meta/analytics/overview?datePreset=last_7d");
  await tick(5);
  backend.activeAccount = "acct_B"; // PATCH /accounts/active completed
  invalidateAccountScopedRequests(); // done by AccountContext after a successful switch
  const res = await pending;
  assert.equal(res.data.account, "acct_B");
});

test("a request made right after a switch does not join the pre-switch in-flight request", async () => {
  const backend = installAccountAwareBackend();
  const before = http.get("/meta/analytics/campaigns?datePreset=last_7d");
  await tick(5);
  backend.activeAccount = "acct_B";
  invalidateAccountScopedRequests();
  const afterSwitch = http.get("/meta/analytics/campaigns?datePreset=last_7d");
  const [a, b] = await Promise.all([before, afterSwitch]);
  assert.equal(b.data.account, "acct_B");
  assert.equal(a.data.account, "acct_B", "the older caller is upgraded to the new account's response too");
  assert.equal(backend.calls.filter((c) => c.account === "acct_B").length, 1, "one post-switch fetch shared by both callers");
});

test("without a switch, de-duplication and single fetch behaviour are unchanged", async () => {
  const backend = installAccountAwareBackend();
  const [a, b] = await Promise.all([http.get("/meta/analytics/adsets"), http.get("/meta/analytics/adsets")]);
  assert.equal(a.data.account, "acct_A");
  assert.equal(b.data.account, "acct_A");
  assert.equal(backend.calls.length, 1);
});
