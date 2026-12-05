"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { buildV2Parameters, buildV2Url } = require("./lbank-private.cjs");

const input = {
  apiKey: "test-api-key",
  secretKey: "test-secret-key",
  path: "/cfd/openApi/v1/prv/account",
  params: { asset: "USDT", productGroup: "SwapU" },
  timestamp: "1764936000123",
  echostr: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6"
};
const actual = buildV2Parameters(input);
const canonical = [
  "api_key=test-api-key",
  "asset=USDT",
  "echostr=" + input.echostr,
  "productGroup=SwapU",
  "signature_method=HmacSHA256",
  "timestamp=1764936000123"
].join("&");
const prepared = crypto.createHash("md5").update(canonical).digest("hex").toUpperCase();
const expected = crypto.createHmac("sha256", input.secretKey).update(prepared).digest("hex");
assert.equal(actual.sign, expected);
assert.equal(actual.signature_method, "HmacSHA256");
assert.equal(actual.timestamp, input.timestamp);
assert.throws(() => buildV2Parameters({ ...input, timestamp: "123" }));
assert.throws(() => buildV2Parameters({ ...input, echostr: "short" }));
const url = new URL(buildV2Url("https://lbkperp.lbank.com", input.path, actual));
assert.equal(url.hostname, "lbkperp.lbank.com");
assert.equal(url.pathname, input.path);
assert.equal(url.searchParams.get("productGroup"), "SwapU");
assert.equal(url.searchParams.get("sign"), expected);
console.log("PASS: LBank V2 sorted parameters, uppercase MD5, HMAC-SHA256, timestamp/echostr validation, and URL encoding.");
