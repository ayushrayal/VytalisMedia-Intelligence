const jwt = require("jsonwebtoken");

/*
 * Phase 4 - P4.4: token types are explicit and enforced.
 * Access tokens carry typ "access", refresh tokens typ "refresh"; verification pins HS256 and rejects the other type.
 * Previously, when JWT_REFRESH_SECRET_TOKEN was not set, a 7-day refresh token was also a valid access token
 * (same secret, verify only checked the signature). Legacy tokens issued before this change are still accepted for
 * their remaining lifetime: an untyped token is an access token only if it has no sessionId, and a refresh token
 * only if it has one.
 */
const ALGORITHMS = ["HS256"];

const invalidTokenType = () => {
  const err = new Error("Invalid token type");
  err.name = "JsonWebTokenError";
  return err;
};

/**
 * Generates a short-lived Access Token (15 minutes).
 * Payload strictly contains { id }.
 *
 * @param {Object} payload - Object containing user id
 * @returns {string} Signed JWT access token
 */
const generateAccessToken = (payload) => {
  const secret = process.env.JWT_SECRET_TOKEN;
  if (!secret) {
    throw new Error("JWT_SECRET_TOKEN is not configured in environment.");
  }

  return jwt.sign({ id: payload.id, typ: "access" }, secret, { expiresIn: "15m", algorithm: "HS256" });
};

/**
 * Generates a long-lived Refresh Token (7 days).
 * Payload contains { id, sessionId }.
 *
 * @param {Object} payload - Object containing user id and refresh sessionId
 * @returns {string} Signed JWT refresh token
 */
const generateRefreshToken = (payload) => {
  const secret = process.env.JWT_REFRESH_SECRET_TOKEN || process.env.JWT_SECRET_TOKEN;
  if (!secret) {
    throw new Error("JWT_SECRET_TOKEN is not configured in environment.");
  }

  return jwt.sign(
    { id: payload.id, sessionId: payload.sessionId, typ: "refresh" },
    secret,
    { expiresIn: "7d", algorithm: "HS256" }
  );
};

/**
 * Verifies an Access Token.
 *
 * @param {string} token - JWT access token
 * @returns {Object} Decoded token payload
 */
const verifyAccessToken = (token) => {
  const secret = process.env.JWT_SECRET_TOKEN;
  if (!secret) {
    throw new Error("JWT_SECRET_TOKEN is not configured in environment.");
  }

  const decoded = jwt.verify(token, secret, { algorithms: ALGORITHMS });
  if (decoded.typ === "refresh" || (decoded.typ === undefined && decoded.sessionId)) throw invalidTokenType();
  if (decoded.typ !== undefined && decoded.typ !== "access") throw invalidTokenType();
  return decoded;
};

/**
 * Verifies a Refresh Token.
 *
 * @param {string} token - JWT refresh token
 * @returns {Object} Decoded token payload
 */
const verifyRefreshToken = (token) => {
  const secret = process.env.JWT_REFRESH_SECRET_TOKEN || process.env.JWT_SECRET_TOKEN;
  if (!secret) {
    throw new Error("JWT_SECRET_TOKEN is not configured in environment.");
  }

  const decoded = jwt.verify(token, secret, { algorithms: ALGORITHMS });
  if (decoded.typ === "access" || (decoded.typ === undefined && !decoded.sessionId)) throw invalidTokenType();
  if (decoded.typ !== undefined && decoded.typ !== "refresh") throw invalidTokenType();
  return decoded;
};

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
};
