const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("web/lbank-feed.js", "utf8");
const sandbox = { window: { setTimeout, clearTimeout }, AbortController, setTimeout, clearTimeout,
  Date, Number, String, Error, Object, Promise, Math, BigInt, JSON };
vm.runInNewContext(source, sandbox, { filename: "web/lbank-feed.js" });
const feed = sandbox.window.LBankFeed;
async function main() {
  let chartRequest;
  const response = await feed.request("/api/v3/market/kline", { category: "linear", symbol: "BTCUSDT", interval: "15m", limit: 300 }, {
    fetchImpl: async (url, options) => { chartRequest = { url, options }; return { ok: true, status: 200, json: async () => ({ code: 200, data: { list: [] } }) }; },
    now: () => 1700000000123, timeoutMs: 1000
  });
  assert.equal(response.code, 200);
  assert.equal(chartRequest.url, "https://openapi.lbank.com/api/v3/market/kline");
  assert.equal(chartRequest.options.method, "POST");
  assert.deepEqual(JSON.parse(chartRequest.options.body), { category: "linear", symbol: "BTCUSDT", interval: "15m", limit: 300 });
  assert.equal(chartRequest.options.headers["ex-timestamp"], "1700000000123000000");
  assert.equal(typeof feed.fetchAll, "undefined", "LBank ticker fetching must be removed from market prices");
  console.log("PASS: LBank chart REST transport remains; LBank market-price ticker fetching is removed.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
