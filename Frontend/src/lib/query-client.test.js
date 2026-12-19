/**
 * Unit tests for the analytics query cache (Phase 2 - P2.1 / P2.2 / P2.5).
 * Run with: node --test src/lib/query-client.test.js
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  fetchCached,
  setActiveAccountScope,
  beginAccountSwitch,
  markAccountScopeReady,
  setCacheOwner,
  queryClient,
  isAbortError,
  __resetQueryCacheForTests,
} from "./query-client.js";
import { restoreCreativeMetadata } from "../features/meta/services/meta.api.js";

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// Simulated backend: answers with the server-side active account at the time it *responds*.
const makeServer = () => {
  const server = { active: { meta: "A", shopify: "S1" }, calls: [], delays: [] };
  server.request = (provider, path) => (signal) => {
    server.calls.push({ provider, path, signal });
    const delay = server.delays.shift() ?? 5;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve({ data: { account: server.active[provider], path } }), delay);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        const err = new Error("aborted");
        err.name = "AbortError";
        reject(err);
      });
    });
  };
  return server;
};

let server;
beforeEach(() => {
  __resetQueryCacheForTests();
  setCacheOwner("user-1");
  setActiveAccountScope({ meta: "A", shopify: "S1" });
  markAccountScopeReady();
  server = makeServer();
});

const getMeta = (path, opts) => fetchCached("meta", path, server.request("meta", path), opts);

test("a cached response is reused across navigation (no second request)", async () => {
  const first = await getMeta("/meta/analytics/overview?datePreset=last_7d");
  const second = await getMeta("/meta/analytics/overview?datePreset=last_7d");
  assert.equal(server.calls.length, 1);
  assert.deepEqual(second, first);
});

test("identical concurrent requests share one network call", async () => {
  const results = await Promise.all([
    getMeta("/meta/analytics/campaigns?datePreset=last_7d"),
    getMeta("/meta/analytics/campaigns?datePreset=last_7d"),
    getMeta("/meta/analytics/campaigns?datePreset=last_7d"),
  ]);
  assert.equal(server.calls.length, 1);
  assert.equal(results[0], results[2]);
});

test("different filters are different cache entries", async () => {
  await getMeta("/meta/analytics/campaigns?datePreset=last_7d");
  await getMeta("/meta/analytics/campaigns?datePreset=last_30d");
  assert.equal(server.calls.length, 2);
});

test("manual refresh (fresh) asks the server again", async () => {
  await getMeta("/meta/analytics/overview?datePreset=last_7d");
  await getMeta("/meta/analytics/overview?datePreset=last_7d", { fresh: true });
  assert.equal(server.calls.length, 2);
});

test("cache entries are isolated per account and switching back reuses the earlier account's entry", async () => {
  const a = await getMeta("/meta/analytics/overview?datePreset=last_7d");
  assert.equal(a.data.account, "A");

  const toB = beginAccountSwitch("meta");
  server.active.meta = "B";
  toB.finish("B");
  const b = await getMeta("/meta/analytics/overview?datePreset=last_7d");
  assert.equal(b.data.account, "B");
  assert.equal(server.calls.length, 2);

  const toA = beginAccountSwitch("meta");
  server.active.meta = "A";
  toA.finish("A");
  const again = await getMeta("/meta/analytics/overview?datePreset=last_7d");
  assert.equal(again.data.account, "A");
  assert.equal(server.calls.length, 2, "account A entry is still cached");
});

test("a Meta switch does not touch Shopify cache entries", async () => {
  const path = "/shopify/overview?date_preset=last_7d";
  await fetchCached("shopify", path, server.request("shopify", path));
  const sw = beginAccountSwitch("meta");
  server.active.meta = "B";
  sw.finish("B");
  await fetchCached("shopify", path, server.request("shopify", path));
  assert.equal(server.calls.filter((c) => c.provider === "shopify").length, 1);
});

test("a response in flight across an account switch is never cached for the previous account", async () => {
  server.delays.push(40); // slow first request
  const path = "/meta/analytics/campaigns?datePreset=last_7d";
  const pending = getMeta(path);
  await tick(5);

  const sw = beginAccountSwitch("meta");
  await tick(5);
  server.active.meta = "B"; // server-side switch happens while the old request is still in flight
  sw.finish("B");

  const result = await pending;
  assert.equal(result.data.account, "B", "the caller receives data for the account that is now active");
  assert.equal(server.calls[0].signal.aborted, true, "the obsolete request was cancelled");

  const cachedForA = queryClient.getQueryData(["meta", "A", path]);
  assert.equal(cachedForA, undefined, "nothing was stored under account A");
  assert.equal(queryClient.getQueryData(["meta", "B", path]).data.account, "B");
});

test("requests started during a switch wait for it and use the new account", async () => {
  const sw = beginAccountSwitch("meta");
  const pending = getMeta("/meta/analytics/adsets?datePreset=last_7d");
  await tick(10);
  assert.equal(server.calls.length, 0, "no request while the switch is pending");
  server.active.meta = "B";
  sw.finish("B");
  const res = await pending;
  assert.equal(res.data.account, "B");
});

test("a failed switch keeps the previous account scope", async () => {
  const sw = beginAccountSwitch("meta");
  sw.fail();
  const res = await getMeta("/meta/analytics/overview?datePreset=last_7d");
  assert.equal(res.data.account, "A");
  assert.ok(queryClient.getQueryData(["meta", "A", "/meta/analytics/overview?datePreset=last_7d"]));
});

test("aborting the only caller cancels the network request and caches nothing", async () => {
  server.delays.push(50);
  const controller = new AbortController();
  const path = "/meta/analytics/creatives?datePreset=last_7d";
  const pending = getMeta(path, { signal: controller.signal });
  await tick(5);
  controller.abort();
  await assert.rejects(pending, (err) => isAbortError(err));
  await tick(5);
  assert.equal(server.calls[0].signal.aborted, true);
  assert.equal(queryClient.getQueryData(["meta", "A", path]), undefined);
});

test("one caller aborting does not cancel the request for another caller", async () => {
  server.delays.push(30);
  const controller = new AbortController();
  const path = "/meta/analytics/creatives?datePreset=last_30d";
  const aborted = getMeta(path, { signal: controller.signal });
  const kept = getMeta(path);
  await tick(5);
  controller.abort();
  await assert.rejects(aborted, (err) => isAbortError(err));
  const res = await kept;
  assert.equal(res.data.account, "A");
  assert.equal(server.calls.length, 1);
  assert.equal(server.calls[0].signal.aborted, false);
});

test("rapid filter changes: only the latest request completes", async () => {
  const controllers = [];
  const promises = [];
  for (const preset of ["last_7d", "last_14d", "last_30d", "last_90d"]) {
    controllers.forEach((c) => c.abort());
    const c = new AbortController();
    controllers.push(c);
    server.delays.push(20);
    // Settle immediately so aborted requests are observed as they happen (no unhandled rejections).
    promises.push(
      getMeta(`/meta/analytics/campaigns?datePreset=${preset}`, { signal: c.signal }).then(
        (value) => ({ status: "fulfilled", value }),
        (reason) => ({ status: "rejected", reason })
      )
    );
    await tick(2);
  }
  const settled = await Promise.all(promises);
  assert.deepEqual(
    settled.map((s) => s.status),
    ["rejected", "rejected", "rejected", "fulfilled"]
  );
  assert.equal(server.calls.filter((c) => c.signal.aborted).length, 3);
});

test("nothing is cached while no active account is known", async () => {
  setActiveAccountScope({ meta: null });
  await getMeta("/meta/analytics/overview?datePreset=last_7d");
  await getMeta("/meta/analytics/overview?datePreset=last_7d");
  assert.equal(server.calls.length, 2);
});

test("an account change detected from the server drops that provider's cached entries", async () => {
  const path = "/meta/analytics/overview?datePreset=last_7d";
  await getMeta(path);
  setActiveAccountScope({ meta: "B" }); // e.g. another member switched the organisation's account
  assert.equal(queryClient.getQueryData(["meta", "A", path]), undefined);
});

test("a different signed-in user never sees the previous user's cache", async () => {
  const path = "/meta/analytics/overview?datePreset=last_7d";
  await getMeta(path);
  setCacheOwner("user-2");
  setActiveAccountScope({ meta: "A", shopify: "S1" });
  markAccountScopeReady();
  await getMeta(path);
  assert.equal(server.calls.length, 2);
});

test("requests made before the account lists load wait for them", async () => {
  setCacheOwner("user-3");
  const pending = getMeta("/meta/analytics/overview?datePreset=last_7d");
  await tick(10);
  assert.equal(server.calls.length, 0);
  setActiveAccountScope({ meta: "A", shopify: "S1" });
  markAccountScopeReady();
  await pending;
  assert.ok(queryClient.getQueryData(["meta", "A", "/meta/analytics/overview?datePreset=last_7d"]));
});

test("restoreCreativeMetadata puts object_story_spec back on every row of a creative", () => {
  const spec = { video_data: { video_id: "v1" } };
  const rows = [
    { creative_id: "c1", date: "2026-01-01", object_story_spec: spec },
    { creative_id: "c1", date: "2026-01-02" },
    { creative_id: "c2", date: "2026-01-01", object_story_spec: null },
    { creative_id: "c2", date: "2026-01-02" },
    { creative_id: "c3", date: "2026-01-01" },
  ];
  const restored = restoreCreativeMetadata(rows);
  assert.equal(restored[1].object_story_spec, spec);
  assert.equal(restored[3].object_story_spec, null);
  assert.equal("object_story_spec" in restored[4], false);
  assert.equal(restored[0], rows[0], "rows that already had the field are untouched");
});
