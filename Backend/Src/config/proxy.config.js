/**
 * Reverse-proxy trust configuration (Phase 1 - P0.3).
 *
 * TRUST_PROXY   Number of proxy hops in front of the app whose X-Forwarded-For entries Express may trust,
 *               or a comma-separated list of trusted proxy addresses/subnets (Express syntax).
 *               Default: 1 hop in production / on Render (Render's load balancer), otherwise none.
 *               "true" (trust every hop) is rejected because it lets clients choose their own IP.
 * TRUST_CLOUDFLARE  "true" only when traffic genuinely reaches Render through Cloudflare's proxy.
 *               CF-Connecting-IP is then honoured only for requests delivered by a Cloudflare address.
 * CLOUDFLARE_IP_RANGES  Optional comma-separated CIDR override for Cloudflare's published ranges.
 */

const net = require("node:net");
const logger = require("../utils/logger.util");

// Published at https://www.cloudflare.com/ips-v4/ and https://www.cloudflare.com/ips-v6/ (checked 2026-12-18).
const DEFAULT_CLOUDFLARE_RANGES = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

/**
 * Resolves the value for Express `app.set("trust proxy", ...)`.
 *
 * @param {Object} [env=process.env]
 * @returns {number|string|boolean}
 */
const resolveTrustProxySetting = (env = process.env) => {
  const raw = env.TRUST_PROXY !== undefined ? String(env.TRUST_PROXY).trim() : "";
  const isProd = env.NODE_ENV === "production" || Boolean(env.RENDER);
  const defaultValue = isProd ? 1 : false;

  if (raw === "") return defaultValue;
  if (raw.toLowerCase() === "false" || raw === "0") return false;
  if (raw.toLowerCase() === "true") {
    logger.warn(
      `TRUST_PROXY=true would trust every proxy hop and allow clients to forge their IP address; ignoring it and using ${defaultValue === false ? "no proxy trust" : `${defaultValue} hop`}. Set the exact hop count instead.`
    );
    return defaultValue;
  }
  if (/^\d+$/.test(raw)) return Number(raw);
  // Explicit address / subnet list (e.g. "loopback, 10.0.0.0/8") is passed through to Express.
  return raw;
};

let cloudflareBlockList = null;

const buildCloudflareBlockList = (env = process.env) => {
  const list = new net.BlockList();
  const ranges = env.CLOUDFLARE_IP_RANGES
    ? env.CLOUDFLARE_IP_RANGES.split(",").map((r) => r.trim()).filter(Boolean)
    : DEFAULT_CLOUDFLARE_RANGES;
  for (const cidr of ranges) {
    const [address, prefix] = cidr.split("/");
    const family = net.isIP(address);
    if (!family || prefix === undefined) {
      logger.warn(`Ignoring invalid Cloudflare CIDR '${cidr}'`);
      continue;
    }
    list.addSubnet(address, Number(prefix), family === 6 ? "ipv6" : "ipv4");
  }
  return list;
};

/** True when CF-Connecting-IP may be considered (deployment is fronted by Cloudflare). */
const isCloudflareTrusted = (env = process.env) => String(env.TRUST_CLOUDFLARE || "").toLowerCase() === "true";

/**
 * Checks whether an address belongs to Cloudflare's published ranges.
 *
 * @param {string} ip - Normalised IP address
 * @returns {boolean}
 */
const isCloudflareAddress = (ip) => {
  const family = net.isIP(ip || "");
  if (!family) return false;
  if (!cloudflareBlockList) cloudflareBlockList = buildCloudflareBlockList();
  return cloudflareBlockList.check(ip, family === 6 ? "ipv6" : "ipv4");
};

/** Test helper: rebuilds the Cloudflare range list from the current environment. */
const resetCloudflareRanges = () => {
  cloudflareBlockList = null;
};

module.exports = {
  DEFAULT_CLOUDFLARE_RANGES,
  resolveTrustProxySetting,
  isCloudflareTrusted,
  isCloudflareAddress,
  resetCloudflareRanges,
};
