/**
 * Audience and campaign / ad set / ad breakdown queries (UI refinement fix).
 *
 * Production failure: these queries requested the omni AND the pixel purchase fields together and Windsor answered
 * 400 BAD REQUEST. They now request the omni fields alone and fall back to the pixel fields only when Windsor
 * rejects the query; when both are rejected the user gets a specific 422 message, never empty data.
 */
const { describe, test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const windsorProvider = require("../Src/providers/windsor.provider");
const facebookAdapter = require("../Src/adapters/facebook.adapter");

const realFetchData = windsorProvider.fetchData;
const OMNI = ["actions_omni_purchase", "action_values_omni_purchase"];
const PIXEL = ["actions_purchase", "action_values_purchase"];

const rejection = () => {
  const err = new Error("Windsor Provider API failed with status 400: BAD REQUEST");
  err.statusCode = 400;
  err.code = "PROVIDER_REJECTED_QUERY";
  return err;
};

let calls;
const stub = (impl) => {
  calls = [];
  windsorProvider.fetchData = async (args) => {
    calls.push(args);
    return impl(args, calls.length);
  };
};

const hasAll = (fields, list) => list.every((f) => fields.includes(f));
const hasAny = (fields, list) => list.some((f) => fields.includes(f));

beforeEach(() => {
  calls = [];
});
afterEach(() => {
  windsorProvider.fetchData = realFetchData;
});

describe("audience query", () => {
  test("never requests omni and pixel purchase fields in the same Windsor call", async () => {
    stub(() => [{ age: "25-34", gender: "female", spend: "100", actions_omni_purchase: 2, action_values_omni_purchase: 500 }]);
    const rows = await facebookAdapter.fetchAudience({ activeMetaAccount: "1", datePreset: "last_7d" });
    assert.equal(calls.length, 1);
    assert.ok(hasAll(calls[0].fields, OMNI));
    assert.ok(!hasAny(calls[0].fields, PIXEL));
    assert.deepEqual(calls[0].filters, [["account_id", "eq", "1"]]);
    assert.equal(rows[0].purchases, 2);
    assert.equal(rows[0].purchase_conversion_value, 500);
    assert.equal(rows[0].purchase_definition, "omni");
  });

  test("falls back to pixel purchase fields once when Windsor rejects the omni query", async () => {
    stub((args, n) => {
      if (n === 1) throw rejection();
      return [{ age: "18-24", gender: "male", spend: 50, actions_purchase: 1, action_values_purchase: 90 }];
    });
    const rows = await facebookAdapter.fetchAudience({ activeMetaAccount: "1", datePreset: "last_7d" });
    assert.equal(calls.length, 2);
    assert.ok(hasAll(calls[1].fields, PIXEL));
    assert.ok(!hasAny(calls[1].fields, OMNI));
    assert.equal(rows[0].purchases, 1);
    assert.equal(rows[0].purchase_definition, "pixel");
  });

  test("returns a specific 422 (not empty data) when Windsor rejects both field sets", async () => {
    stub(() => {
      throw rejection();
    });
    await assert.rejects(facebookAdapter.fetchAudience({ activeMetaAccount: "1", datePreset: "last_7d" }), (err) => {
      assert.equal(err.statusCode, 422);
      assert.equal(err.expose, true);
      assert.doesNotMatch(err.message, /windsor/i);
      return true;
    });
    assert.equal(calls.length, 2);
  });

  test("does not retry on provider outages (5xx / timeouts)", async () => {
    stub(() => {
      const err = new Error("The analytics data provider is temporarily unavailable. Please try again shortly.");
      err.statusCode = 502;
      err.code = "PROVIDER_UNAVAILABLE";
      throw err;
    });
    await assert.rejects(facebookAdapter.fetchAudience({ activeMetaAccount: "1", datePreset: "last_7d" }), (err) => err.statusCode === 502);
    assert.equal(calls.length, 1);
  });
});

describe("breakdown queries", () => {
  const cases = [
    ["fetchCampaignBreakdowns", { campaignId: "c1" }, ["campaign_id", "eq", "c1"]],
    ["fetchAdSetBreakdowns", { adSetId: "s1" }, ["adset_id", "eq", "s1"]],
    ["fetchAdBreakdowns", { adId: "a1" }, ["ad_id", "eq", "a1"]],
  ];

  for (const [method, idArgs, scopeFilter] of cases) {
    for (const breakdown of ["age", "gender", "placement"]) {
      test(`${method} ${breakdown}: omni-only purchase fields, account + entity filter`, async () => {
        stub(() => [
          { age: "25-34", gender: "female", publisher_platform: "instagram", platform_position: "feed", spend: 100, actions_omni_purchase: 2, action_values_omni_purchase: 300 },
        ]);
        const rows = await facebookAdapter[method]({ activeMetaAccount: "9", breakdown, datePreset: "last_7d", ...idArgs });
        assert.equal(calls.length, 1);
        assert.ok(hasAll(calls[0].fields, OMNI));
        assert.ok(!hasAny(calls[0].fields, PIXEL));
        assert.deepEqual(calls[0].filters, [["account_id", "eq", "9"], scopeFilter]);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].purchases, 2);
        assert.equal(rows[0].purchaseValue, 300);
        assert.equal(rows[0].roas, 3);
        assert.equal(rows[0].purchaseDefinition, "omni");
      });
    }
  }

  test("placement breakdown requests publisher_platform and platform_position", async () => {
    stub(() => []);
    await facebookAdapter.fetchCampaignBreakdowns({ activeMetaAccount: "9", campaignId: "c1", breakdown: "placement", datePreset: "last_7d" });
    assert.ok(hasAll(calls[0].fields, ["publisher_platform", "platform_position"]));
  });

  test("unsupported dimension names fall back to age (unchanged behaviour)", async () => {
    stub(() => []);
    await facebookAdapter.fetchCampaignBreakdowns({ activeMetaAccount: "9", campaignId: "c1", breakdown: "region", datePreset: "last_7d" });
    assert.ok(calls[0].fields.includes("age"));
  });

  test("rejected by Windsor for both field sets: 422 naming the dimension", async () => {
    stub(() => {
      throw rejection();
    });
    await assert.rejects(
      facebookAdapter.fetchCampaignBreakdowns({ activeMetaAccount: "9", campaignId: "c1", breakdown: "gender", datePreset: "last_7d" }),
      (err) => err.statusCode === 422 && /gender breakdown/.test(err.message) && /campaign/.test(err.message)
    );
  });
});
