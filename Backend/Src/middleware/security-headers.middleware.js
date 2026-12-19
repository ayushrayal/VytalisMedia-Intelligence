/**
 * HTTP security headers (Phase 4 - P4.4). Dependency-free equivalent of the commonly used Helmet defaults that are
 * safe for this app (SPA served by the API, same-origin XHR, images from Meta CDNs).
 *
 * - Content-Security-Policy is sent in REPORT-ONLY mode by default so nothing can break before it has been checked in
 *   a browser; set CSP_ENFORCE=true to enforce it (frame-ancestors / object-src / base-uri are always meaningful).
 *   Phase 5: checked in Chrome. The only violation was the Google Fonts stylesheet imported by src/index.css, so
 *   fonts.googleapis.com (stylesheet) and fonts.gstatic.com (font files) are allowed explicitly.
 * - Strict-Transport-Security only on HTTPS requests in production (trust proxy decides req.secure).
 * - API responses are marked Cache-Control: no-store (analytics and account data must not be cached by browsers or
 *   shared proxies).
 */

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = (req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader(
    process.env.CSP_ENFORCE === "true" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only",
    CSP
  );
  if (process.env.NODE_ENV === "production" && req.secure) {
    res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  }
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
};

module.exports = { securityHeaders, CSP };
