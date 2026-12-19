/**
 * Phase 1 - P0.3: client IP resolution for rate limiting behind the configured proxy.
 * Express apps here sit behind a simulated Render hop: the test client plays the proxy, so the LAST
 * X-Forwarded-For entry is the address the proxy appended and the earlier entries are client-controlled.
 * Redis is intentionally not connected, so limits use the in-memory fallback (same window and maximum).
 */
process.env.NODE_ENV = "production";
delete process.env.TRUST_PROXY;
delete process.env.TRUST_CLOUDFLARE;

const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { resolveTrustProxySetting, isCloudflareAddress, resetCloudflareRanges } = require("../Src/config/proxy.config");
const { createRateLimiter, getClientIp, resetMemoryFallback } = require("../Src/middleware/rate-limit.middleware");

const buildApp = (trustProxy) => {
  const app = express();
  app.set("trust proxy", trustProxy);
  app.get("/ip", (req, res) => res.json({ ip: getClientIp(req) }));
  app.post("/login", createRateLimiter({ windowMs: 60000, maxRequests: 5, keyPrefix: "test:login" }), (req, res) => res.status(401).json({ success: false }));
  return app;
};

const call = (app, method, path, headers) =>
  new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const req = http.request({ host: "127.0.0.1", port: server.address().port, method, path, headers }, (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => server.close(() => resolve({ status: res.statusCode, body: d ? JSON.parse(d) : null })));
      });
      req.on("error", reject);
      req.end();
    });
  });

describe("trust proxy configuration", () => {
  test("defaults to exactly one hop in production and none in development", () => {
    assert.equal(resolveTrustProxySetting({ NODE_ENV: "production" }), 1);
    assert.equal(resolveTrustProxySetting({ RENDER: "true" }), 1);
    assert.equal(resolveTrustProxySetting({ NODE_ENV: "development" }), false);
  });

  test("never trusts every proxy, even if TRUST_PROXY=true is configured", () => {
    assert.equal(resolveTrustProxySetting({ NODE_ENV: "production", TRUST_PROXY: "true" }), 1);
    assert.equal(resolveTrustProxySetting({ NODE_ENV: "development", TRUST_PROXY: "true" }), false);
  });

  test("accepts explicit hop counts and address lists", () => {
    assert.equal(resolveTrustProxySetting({ TRUST_PROXY: "2" }), 2);
    assert.equal(resolveTrustProxySetting({ TRUST_PROXY: "false" }), false);
    assert.equal(resolveTrustProxySetting({ TRUST_PROXY: "loopback, 10.0.0.0/8" }), "loopback, 10.0.0.0/8");
  });
});

describe("client IP resolution", () => {
  beforeEach(() => {
    delete process.env.TRUST_CLOUDFLARE;
    resetMemoryFallback();
    resetCloudflareRanges();
  });

  test("forged leading X-Forwarded-For entries are ignored; the proxy-appended address is used", async () => {
    const res = await call(buildApp(1), "GET", "/ip", { "x-forwarded-for": "203.0.113.50, 198.51.100.7" });
    assert.equal(res.body.ip, "198.51.100.7");
  });

  test("without a trusted proxy, X-Forwarded-For is ignored entirely", async () => {
    const res = await call(buildApp(false), "GET", "/ip", { "x-forwarded-for": "203.0.113.50" });
    assert.equal(res.body.ip, "127.0.0.1");
  });

  test("CF-Connecting-IP is ignored unless TRUST_CLOUDFLARE=true", async () => {
    const res = await call(buildApp(1), "GET", "/ip", { "x-forwarded-for": "173.245.48.10", "cf-connecting-ip": "203.0.113.9" });
    assert.equal(res.body.ip, "173.245.48.10");
  });

  test("with TRUST_CLOUDFLARE=true, CF-Connecting-IP is used only when the request arrived from a Cloudflare address", async () => {
    process.env.TRUST_CLOUDFLARE = "true";
    const viaCloudflare = await call(buildApp(1), "GET", "/ip", { "x-forwarded-for": "173.245.48.10", "cf-connecting-ip": "203.0.113.9" });
    assert.equal(viaCloudflare.body.ip, "203.0.113.9");

    const directToOrigin = await call(buildApp(1), "GET", "/ip", { "x-forwarded-for": "198.51.100.7", "cf-connecting-ip": "203.0.113.9" });
    assert.equal(directToOrigin.body.ip, "198.51.100.7", "forged CF header from a non-Cloudflare address must be ignored");

    const garbage = await call(buildApp(1), "GET", "/ip", { "x-forwarded-for": "173.245.48.10", "cf-connecting-ip": "not-an-ip" });
    assert.equal(garbage.body.ip, "173.245.48.10");
  });

  test("Cloudflare range matching covers IPv4 and IPv6 and rejects other addresses", () => {
    assert.equal(isCloudflareAddress("104.16.1.1"), true);
    assert.equal(isCloudflareAddress("2606:4700::1111"), true);
    assert.equal(isCloudflareAddress("198.51.100.7"), false);
    assert.equal(isCloudflareAddress("garbage"), false);
  });

  test("rotating forged X-Forwarded-For values can no longer bypass the login limiter", async () => {
    const app = buildApp(1);
    const statuses = [];
    for (let i = 0; i < 8; i++) {
      statuses.push((await call(app, "POST", "/login", { "x-forwarded-for": `203.0.113.${i + 1}, 198.51.100.7` })).status);
    }
    assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429, 429, 429]);
  });

  test("different real clients keep independent limits", async () => {
    const app = buildApp(1);
    for (let i = 0; i < 5; i++) await call(app, "POST", "/login", { "x-forwarded-for": "198.51.100.7" });
    const other = await call(app, "POST", "/login", { "x-forwarded-for": "198.51.100.8" });
    assert.equal(other.status, 401);
  });
});
