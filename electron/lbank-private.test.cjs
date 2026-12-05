"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { canonicalQueryString, signGet } = require("./lbank-private.cjs");

assert.equal(canonicalQueryString("symbol=BTCUSDT&side=BUY&recvWindow=&side=ASK"), "recvWindow=&side=ASK&side=BUY&symbol=BTCUSDT");
assert.equal(canonicalQueryString("b=+&a=2&b=%2B&a=1"), "a=1&a=2&b=%2B&b=+");
const headers = signGet({
  apiKey: "test-api-key",
  secretKey: "test-secret-key",
  path: "/api/v3/position/list",
  query: "category=linear&limit=1",
  timestamp: "1716508800000000000",
  nonce: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4"
});
const payload = "GET\n/api/v3/position/list\ncategory=linear&limit=1\n\n1716508800000000000\na1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4";
const expected = crypto.createHmac("sha256", "test-secret-key").update(payload).digest("hex");
assert.equal(headers["ex-signature"], expected);
assert.equal(headers["ex-api-key"], "test-api-key");
assert.match(headers["ex-timestamp"], /^\d{19}$/);
assert.equal(headers["ex-client-type"], "API");
assert.throws(() => signGet({ apiKey: "", secretKey: "x", path: "/", query: "", timestamp: "123", nonce: "n" }));
console.log("PASS: LBank V3 canonical query ordering, HMAC-SHA256 signing, headers, and input validation.");
