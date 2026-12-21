/**
 * Read-only diagnostic: which purchase-field combination does Windsor reject for demographic / placement queries?
 *
 * Usage (from Backend/, with WINDSOR_API_KEY in .env):
 *   node scripts/diagnose-windsor-breakdown-fields.js <metaAccountId> [campaignId] [datePreset]
 *
 * Runs the Audience and campaign-breakdown queries with: omni only, pixel only, and omni + pixel together
 * (the Phase 3 combination that produced "Windsor Provider API failed with status 400: BAD REQUEST" in production).
 * Prints status, duration and row count only. The API key and URLs are never printed.
 */
require("dotenv").config();
const axios = require("axios");
const { buildWindsorRequest } = require("../Src/utils/request-builder.util");

const [accountId, campaignId, datePreset = "last_7d"] = process.argv.slice(2);
if (!accountId) {
  console.error("Usage: node scripts/diagnose-windsor-breakdown-fields.js <metaAccountId> [campaignId] [datePreset]");
  process.exit(1);
}

const OMNI = ["actions_omni_purchase", "action_values_omni_purchase"];
const PIXEL = ["actions_purchase", "action_values_purchase"];
const PURCHASE_SETS = { omni: OMNI, pixel: PIXEL, "omni+pixel": [...OMNI, ...PIXEL] };

const QUERIES = [
  ["audience", ["age", "gender", "spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm", "frequency", "currency", "actions_add_to_cart", "actions_initiate_checkout"], []],
];
if (campaignId) {
  const scope = [["campaign_id", "eq", campaignId]];
  QUERIES.push(
    ["campaign age", ["age", "spend", "impressions", "reach", "clicks", "currency"], scope],
    ["campaign gender", ["gender", "spend", "impressions", "reach", "clicks", "currency"], scope],
    ["campaign placement", ["publisher_platform", "platform_position", "spend", "impressions", "reach", "clicks", "currency"], scope]
  );
}

(async () => {
  for (const [name, base, scope] of QUERIES) {
    for (const [setName, purchase] of Object.entries(PURCHASE_SETS)) {
      const url = buildWindsorRequest({
        connector: "facebook",
        fields: [...base, ...purchase],
        datePreset,
        filters: [["account_id", "eq", accountId], ...scope],
      });
      const started = Date.now();
      try {
        const res = await axios.get(url, { timeout: 60000 });
        const rows = Array.isArray(res.data?.data) ? res.data.data.length : "?";
        console.log(`OK    ${name.padEnd(20)} ${setName.padEnd(11)} ${Date.now() - started}ms rows=${rows}`);
      } catch (err) {
        const detail = err.response ? `${err.response.status} ${JSON.stringify(err.response.data).slice(0, 200)}` : err.code || err.message;
        console.log(`FAIL  ${name.padEnd(20)} ${setName.padEnd(11)} ${Date.now() - started}ms ${detail}`);
      }
    }
  }
})();
