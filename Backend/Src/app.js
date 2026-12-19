// Phase 4 - P4.5: register the MongoDB query-timing plugin before any model is compiled.
require("./utils/mongoose-metrics.util");

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const path = require("path");
const mongoose = require("mongoose");

const authRoutes = require("./routes/auth.routes");
const metaRoutes = require("./routes/meta.routes");
const shopifyRoutes = require("./routes/shopify.routes");
const attributionRoutes = require("./routes/attribution.routes");
const profileRoutes = require("./routes/profile.routes");
const adminRoutes = require("./routes/admin.routes");
const clientTeamRoutes = require("./routes/client-team.routes");
const metricsRoutes = require("./routes/metrics.routes");
const dashboardRoutes = require("./routes/dashboard.routes");
const errorHandler = require("./middleware/error.middleware");
const { apiRateLimiter } = require("./middleware/rate-limit.middleware");
const { sendSuccess, sendError } = require("./utils/api-response.util");
const cacheUtil = require("./utils/cache.util");
const { resolveTrustProxySetting } = require("./config/proxy.config");
const { requestContext } = require("./middleware/request-context.middleware");
const { securityHeaders } = require("./middleware/security-headers.middleware");

const app = express();
app.disable("x-powered-by");


// Set Trust Proxy from the deployment's real proxy chain (see config/proxy.config.js).
// Default: 1 hop (Render's load balancer) in production; never "trust every hop".
app.set("trust proxy", resolveTrustProxySetting());

// ==========================================
// MIDDLEWARES
// ==========================================

// Request id, access log and HTTP metrics first, so every later log line carries the request id (Phase 4 - P4.5)
app.use(requestContext);
// Security headers (Phase 4 - P4.4)
app.use(securityHeaders);

// Strict credentialed CORS handling (never wildcard '*').
// Phase 4 - P4.4: only explicitly listed origins (defaults + FRONTEND_URL). Previously ANY *.onrender.com site was
// accepted with credentials, i.e. any app hosted on Render could call this API in the user's session. Localhost
// origins are accepted outside production only. The production frontend is served by this app (same origin).
const defaultOrigins = ["https://vytalismedia-intelligence.onrender.com", "https://vytalismedia.com"];
const devOrigins = ["http://localhost:5173", "http://localhost:5000", "http://127.0.0.1:5173", "http://127.0.0.1:5000"];

const envOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean)
  : [];

const allowedOriginsList = Array.from(
  new Set([...defaultOrigins, ...envOrigins, ...(process.env.NODE_ENV === "production" ? [] : devOrigins)])
);

app.use(
  cors({
    origin: (origin, callback) => {
      // No Origin header: same-origin navigation / GET, static assets, server-to-server calls
      if (!origin) return callback(null, true);
      if (allowedOriginsList.includes(origin)) return callback(null, true);
      // Reject without throwing (no Express 500); the browser blocks the response
      return callback(null, false);
    },
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

// ==========================================
// HEALTH CHECK (Excluded from Rate Limiting)
// ==========================================

// Liveness check: always 200 while the process serves HTTP, so a Redis or MongoDB outage does not make the
// platform restart a process that recovers on its own. Dependency state is reported for monitoring.
app.get("/api/health", (req, res) => {
  const redis = cacheUtil.getStatus();
  return sendSuccess(res, 200, "Vytalis Intelligence API Healthy", {
    status: "healthy",
    timestamp: new Date().toISOString(),
    dependencies: {
      mongodb: mongoose.connection.readyState === 1 ? "up" : "down",
      redis: redis.ready ? "up" : "down",
      redisOutageSince: redis.outageSince,
    },
  });
});

// Readiness check (Phase 4 - P4.5): 503 while MongoDB is unavailable, so a load balancer can stop routing traffic
// to an instance that cannot serve requests (Redis outages are tolerated: degraded mode, see Phase 1).
app.get("/api/health/ready", (req, res) => {
  const mongoUp = mongoose.connection.readyState === 1;
  const redis = cacheUtil.getStatus();
  const body = {
    status: mongoUp ? "ready" : "not_ready",
    dependencies: { mongodb: mongoUp ? "up" : "down", redis: redis.ready ? "up" : "down" },
  };
  return mongoUp
    ? sendSuccess(res, 200, "Ready", body)
    : res.status(503).json({ success: false, message: "Not ready", data: body, meta: null, errors: null });
});

// ==========================================
// API ROUTES
// ==========================================

// Authentication endpoints have dedicated strict rate limiters
app.use("/api/auth", authRoutes);

// General authenticated business API routes protected by configurable API rate limiter
app.use("/api/meta", apiRateLimiter, metaRoutes);
app.use("/api/shopify", apiRateLimiter, shopifyRoutes);
app.use("/api/attribution", apiRateLimiter, attributionRoutes);
app.use("/api/profile", apiRateLimiter, profileRoutes);
app.use("/api/admin", apiRateLimiter, adminRoutes);
app.use("/api/client", apiRateLimiter, clientTeamRoutes);
app.use("/api/metrics", apiRateLimiter, metricsRoutes);
app.use("/api/dashboard", apiRateLimiter, dashboardRoutes);

// Unknown API paths keep the standard JSON envelope (Phase 5; previously Express's HTML 404 page).
app.use("/api", (req, res) => sendError(res, 404, "API endpoint not found."));


// ==========================================
// REACT FRONTEND
// ==========================================

const frontendPath = path.join(__dirname, "public");

// Vite build output under /assets has content-hashed file names: cache for a year without revalidation (Phase 5).
// A missing hashed file is a plain 404 instead of the SPA page, so a tab left open across a deploy fails cleanly.
app.use("/assets", express.static(path.join(frontendPath, "assets"), { maxAge: "1y", immutable: true, index: false }));
app.use("/assets", (req, res) => res.status(404).end());

// index.html and the other un-hashed files are revalidated on every load so a new deploy is picked up at once.
const noCache = (res) => res.setHeader("Cache-Control", "no-cache");
app.use(express.static(frontendPath, { setHeaders: noCache }));

// ==========================================
// REACT ROUTER FALLBACK
// ==========================================

app.use((req, res, next) => {
  if (req.method !== "GET") {
    return next();
  }

  if (req.path.startsWith("/api/")) {
    return next();
  }

  res.sendFile(path.join(frontendPath, "index.html"), { headers: { "Cache-Control": "no-cache" } });
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use(errorHandler);

module.exports = app;