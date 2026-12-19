const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const User = require("../models/user.model");
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} = require("../utils/jwt.util");
const cacheUtil = require("../utils/cache.util");
const logger = require("../utils/logger.util");

const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days


// A valid bcrypt hash of a random value: compared against when the e-mail is unknown so failed logins take the same
// time whether or not the account exists. Cost factor 10 matches the cost used for stored passwords in user.model.js.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 10);

/**
 * Error raised while the Redis session store is unreachable (Phase 1 - P0.2).
 * Policy: sign-in and token refresh fail closed with HTTP 503 (sessions are never issued or accepted
 * without the store), but existing sessions are NOT revoked and cookies are NOT cleared, so users stay
 * signed in and recover automatically once Redis reconnects.
 */
const sessionStoreUnavailableError = () => {
  const err = new Error("Sign-in service is temporarily unavailable. Please try again in a moment.");
  err.statusCode = 503;
  err.code = "SESSION_STORE_UNAVAILABLE";
  err.expose = true; // written for users: shown as-is by the error handler
  return err;
};

/**
 * Creates and stores a refresh session in Redis.
 * Structure: refresh_session:<sessionId> -> { userId, createdAt, expiresAt, revokedAt: null }
 *
 * @param {string} userId - User ID
 * @returns {Promise<{ sessionId: string, refreshToken: string }>} Session ID and signed refresh token
 */
const createRefreshSession = async (userId) => {
  const sessionId = crypto.randomBytes(32).toString("hex");
  const refreshToken = generateRefreshToken({ id: userId, sessionId });

  const sessionData = {
    userId: userId.toString(),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString(),
    revokedAt: null,
  };

  const redisKey = `refresh_session:${sessionId}`;
  const stored = await cacheUtil.set(redisKey, sessionData, REFRESH_TOKEN_TTL_SECONDS);

  // Session store unavailable: refuse to issue a refresh token that could never be redeemed.
  if (!stored) {
    throw sessionStoreUnavailableError();
  }

  return { sessionId, refreshToken };
};

/**
 * Registers a new user account.
 * Requires valid access code.
 *
 * @param {Object} payload - User signup data
 * @returns {Object} Object containing sanitized user record, access token, and refresh token
 */
const signupUser = async ({ name, email, password, accessCode }) => {
  const envAccessCode = process.env.ACCESS_CODE;
  if (!envAccessCode) {
    logger.error("ACCESS_CODE is not defined in environment variables");
    const err = new Error("System configuration error");
    err.statusCode = 500;
    throw err;
  }

  // Constant-time comparison (Phase 4 - P4.4): compare fixed-length digests so neither content nor length leaks
  // through response timing. No e-mail address in the log line.
  const digest = (value) => crypto.createHash("sha256").update(String(value || "").trim()).digest();
  if (typeof accessCode !== "string" || !crypto.timingSafeEqual(digest(accessCode), digest(envAccessCode))) {
    logger.warn("Failed signup attempt with an invalid access code");
    const err = new Error("Invalid access code");
    err.statusCode = 400;
    throw err;
  }

  // Do not create an account that cannot be signed in to while the session store is down.
  if (!cacheUtil.isReady()) {
    throw sessionStoreUnavailableError();
  }

  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    logger.warn("Duplicate signup attempt for an existing e-mail address");
    const err = new Error("User with this email already exists");
    err.statusCode = 409;
    throw err;
  }

  const createdUser = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    password: password,
  });

  const accessToken = generateAccessToken({ id: createdUser._id });
  const { refreshToken } = await createRefreshSession(createdUser._id);

  // Phase 4 - P4.3: reuse the created document (toJSON never includes the password) instead of reading it again.
  const json = createdUser.toJSON();
  json.effectivePermissions = await calculateAllEffectivePermissions(createdUser);

  return {
    user: json,
    accessToken,
    refreshToken,
  };
};

/**
 * Authenticates a user with email and password.
 *
 * @param {Object} payload - User login credentials
 * @returns {Object} Object containing sanitized user record, access token, and refresh token
 */
const loginUser = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select("+password");
  if (!user) {
    // Same bcrypt work as a real check, so response time does not reveal whether the e-mail exists (Phase 4 - P4.4).
    await bcrypt.compare(String(password || ""), DUMMY_PASSWORD_HASH);
    logger.warn("Failed login attempt for an unknown e-mail address");
    const err = new Error("Invalid email or password");
    err.statusCode = 401;
    throw err;
  }

  const isPasswordValid = await user.matchPassword(password);
  if (!isPasswordValid) {
    logger.warn(`Failed login attempt (invalid password) for user ID: ${user._id}`);
    const err = new Error("Invalid email or password");
    err.statusCode = 401;
    throw err;
  }

  // Disabled accounts cannot obtain a session (previously only API calls were blocked; sign-in still issued tokens).
  if (user.status === "disabled") {
    logger.warn(`Login refused for disabled user ${user._id}`);
    const err = new Error("Your account has been disabled.");
    err.statusCode = 403;
    throw err;
  }

  const accessToken = generateAccessToken({ id: user._id });
  const { refreshToken } = await createRefreshSession(user._id);

  // Phase 4 - P4.3: reuse the document (toJSON removes the password) instead of reading the user a second time.
  const json = user.toJSON();
  json.effectivePermissions = await calculateAllEffectivePermissions(user);

  return {
    user: json,
    accessToken,
    refreshToken,
  };
};

/**
 * Rotates an existing refresh token atomically and issues a new access token & refresh token.
 * Race-safe: Two concurrent refresh calls with the same token will result in exactly 1 success and 1 fail (401).
 *
 * @param {Object} payload
 * @param {string} payload.refreshToken - Raw refresh token from HttpOnly cookie
 * @returns {Object} Object containing sanitized user, new accessToken, and new refreshToken
 */
const refreshAccessToken = async ({ refreshToken }) => {
  if (!refreshToken) {
    const err = new Error("Refresh token missing");
    err.statusCode = 401;
    throw err;
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch (error) {
    logger.warn(`Invalid or expired refresh token signature: ${error.message}`);
    const err = new Error("Invalid or expired refresh token");
    err.statusCode = 401;
    throw err;
  }

  const { id: userId, sessionId } = decoded;

  if (!sessionId) {
    const err = new Error("Malformed refresh token payload");
    err.statusCode = 401;
    throw err;
  }

  // RACE-SAFE ATOMIC CONSUMPTION:
  // Atomically get and delete the session from Redis so concurrent requests fail.
  // Session store unreachable: the session cannot be verified either way. Answer 503 (retryable)
  // instead of 401 so the client keeps the user signed in rather than logging them out.
  if (!cacheUtil.isReady()) {
    throw sessionStoreUnavailableError();
  }

  const redisKey = `refresh_session:${sessionId}`;
  const existingSession = await cacheUtil.getDel(redisKey);

  if (!existingSession && !cacheUtil.isReady()) {
    // Redis dropped during the lookup: treat as unavailable, not as an invalid session.
    throw sessionStoreUnavailableError();
  }

  if (!existingSession) {
    logger.warn(`Refresh session reuse attempt or missing session for ID: ${sessionId}`);
    const err = new Error("Invalid or expired refresh token");
    err.statusCode = 401;
    throw err;
  }

  if (existingSession.revokedAt) {
    logger.warn(`Attempt to use revoked refresh session: ${sessionId}`);
    const err = new Error("Refresh session has been revoked");
    err.statusCode = 401;
    throw err;
  }

  const user = await User.findById(userId);
  if (!user) {
    logger.warn(`User lookup failed during refresh for ID: ${userId}`);
    const err = new Error("User no longer exists");
    err.statusCode = 401;
    throw err;
  }

  // A disabled account cannot renew its session (the old session was consumed above).
  if (user.status === "disabled") {
    logger.warn(`Session refresh refused for disabled user ${user._id}`);
    const err = new Error("Your account has been disabled.");
    err.statusCode = 403;
    throw err;
  }

  // REFRESH TOKEN ROTATION: Issue new access token, new refresh token & new Redis session
  const newAccessToken = generateAccessToken({ id: user._id });
  const { refreshToken: newRefreshToken } = await createRefreshSession(user._id);

  return {
    user,
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
};

/**
 * Revokes a user's refresh session in Redis and logs out user.
 *
 * @param {Object} payload
 * @param {string} payload.refreshToken - Raw refresh token from cookie
 */
const logoutUser = async ({ refreshToken }) => {
  if (!refreshToken) {
    return true;
  }

  try {
    const decoded = verifyRefreshToken(refreshToken);
    if (decoded && decoded.sessionId) {
      const redisKey = `refresh_session:${decoded.sessionId}`;
      await cacheUtil.delete(redisKey);
    }
  } catch (error) {
    // Ignore invalid/expired token errors during logout
    logger.warn(`Logout token verification error (non-fatal): ${error.message}`);
  }

  return true;
};

const { calculateAllEffectivePermissions } = require("../utils/permission-calculator.util");

/**
 * Retrieves user profile by user ID.
 * Automatically attaches calculated effectivePermissions.
 *
 * @param {string} userId - User ID from JWT payload
 * @returns {Object} User document object with effectivePermissions
 */
const getUserById = async (userId) => {
  const user = await User.findById(userId);
  if (!user) {
    logger.warn(`User lookup failed for ID: ${userId}`);
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }

  const json = user.toJSON();
  json.effectivePermissions = await calculateAllEffectivePermissions(user);
  return json;
};

module.exports = {
  signupUser,
  loginUser,
  refreshAccessToken,
  logoutUser,
  getUserById,
};
