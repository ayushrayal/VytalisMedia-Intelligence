const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
require("dotenv").config();

const mongoose = require("mongoose");
const app = require("./Src/app");
const connectDB = require("./Src/config/db");
const cacheUtil = require("./Src/utils/cache.util");
const logger = require("./Src/utils/logger.util");
const { runRbacMigration } = require("./Src/utils/migration.util");
const { startInvalidationListener, stopInvalidationListener } = require("./Src/utils/distributed-invalidation.util");

const PORT = process.env.PORT || 5000;
const SHUTDOWN_TIMEOUT_MS = Number(process.env.SHUTDOWN_TIMEOUT_MS) || 10000;
const MIGRATION_LOCK_KEY = "lock:startup:rbac-migration";
const MIGRATION_LOCK_TTL_SECONDS = 300;

let server = null;
let shuttingDown = false;

/**
 * Phase 4 - P4.7 / P4.2: the idempotent RBAC & Organization migration runs at most once at a time across instances
 * (Redis lock), so two instances booting together cannot both create an Organization for the same client.
 * Set SKIP_STARTUP_MIGRATION=true once every user has been migrated to skip the full user scan on boot.
 * Without Redis (degraded mode) it runs as before.
 */
const runStartupMigration = async () => {
    if (process.env.SKIP_STARTUP_MIGRATION === "true") {
        logger.info("Startup RBAC migration skipped (SKIP_STARTUP_MIGRATION=true)");
        return;
    }
    const token = `migration_${process.pid}_${Date.now()}`;
    const locked = await cacheUtil.acquireLock(MIGRATION_LOCK_KEY, token, MIGRATION_LOCK_TTL_SECONDS);
    if (!locked && cacheUtil.isReady()) {
        logger.info("Startup RBAC migration is running on another instance; skipping here");
        return;
    }
    try {
        await runRbacMigration();
    } finally {
        if (locked) await cacheUtil.releaseLock(MIGRATION_LOCK_KEY, token);
    }
};

/**
 * Graceful shutdown (Phase 4 - P4.2): on deploys / scale-down the platform sends SIGTERM. Stop accepting connections,
 * let in-flight requests finish (bounded by SHUTDOWN_TIMEOUT_MS), then close Redis and MongoDB.
 */
const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received: shutting down gracefully`);
    const forceExit = setTimeout(() => {
        logger.warn("Graceful shutdown timed out; exiting");
        process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();
    try {
        if (server) await new Promise((resolve) => server.close(() => resolve()));
        await stopInvalidationListener();
        await cacheUtil.disconnect();
        await mongoose.connection.close();
    } catch (err) {
        logger.error(`Error during shutdown: ${err.message}`);
    }
    process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection", reason instanceof Error ? reason : String(reason));
});

const startServer = async () => {
    try {
        // Connect Database
        await connectDB();

        // Connect Redis (non-blocking beyond REDIS_STARTUP_WAIT_MS; degraded mode if unreachable)
        await cacheUtil.connect();

        // Cross-instance cache invalidation (Phase 4 - P4.2)
        await startInvalidationListener();

        // Run Idempotent RBAC & Organization Migration (one instance at a time)
        await runStartupMigration();

        // Start Server
        server = app.listen(PORT, "0.0.0.0", () => {
            logger.info(`Server started on port ${PORT}`);
        });
        // Keep idle connections open longer than the platform load balancer does (avoids sporadic 502s on reuse).
        server.keepAliveTimeout = Number(process.env.KEEP_ALIVE_TIMEOUT_MS) || 65000;
        server.headersTimeout = server.keepAliveTimeout + 1000;
    } catch (error) {
        logger.error("Failed to start server", error);
        // Exit so the platform restarts the instance instead of leaving a process that never listens.
        process.exit(1);
    }
};

startServer();
