const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("web/lbank-feed.js", "utf8");
const sandbox = { window: { setTimeout, clearTimeout }, AbortController, setTimeout, clearTimeout,
  Date, Number, String, Error, Object, Promise, Math, BigInt, JSON };
vm.runInNewContext(source, sandbox, { filename: "web/lbank-feed.js" });
const feed = sandbox.window.LBankFeed;
async function main() {
  let chartRequest, tickerRequest;
  const response = await feed.request("/api/v3/market/kline", { category: "linear", symbol: "BTCUSDT", interval: "15m", limit: 300 }, {
    fetchImpl: async (url, options) => { chartRequest = { url, options }; return { ok: true, status: 200, json: async () => ({ code: 200, data: { list: [] } }) }; },
    now: () => 1700000000123, timeoutMs: 1000
  });
  assert.equal(response.code, 200);
  assert.equal(chartRequest.url, "https://openapi.lbank.com/api/v3/market/kline");
  assert.equal(chartRequest.options.method, "POST");
  assert.deepEqual(JSON.parse(chartRequest.options.body), { category: "linear", symbol: "BTCUSDT", interval: "15m", limit: 300 });
  assert.equal(chartRequest.options.headers["ex-timestamp"], "1700000000123000000");

  const quotes = await feed.fetchAll({ fetchImpl: async (url, options) => {
    tickerRequest = { url, options };
    return { ok: true, status: 200, json: async () => ({ code: 200, data: [
      { s: "BTCUSDT", c: "101.2500", m: "101.2", b: "101.1", a: "101.3", p: "0.025", t: 1700000000000 },
      { s: "ETHUSDT", c: "3200", p: "-0.01", t: 1700000000000 },
      { s: "ETHBTC", c: "0.05" }, { s: "BADUSDT", c: "0" }
    ] }) };
  }, now: () => 1700000000123, timeoutMs: 1000 });
  assert.equal(tickerRequest.url, "https://openapi.lbank.com/api/v3/market/tickers-full");
  assert.deepEqual(JSON.parse(tickerRequest.options.body), { category: "linear" });
  assert.equal(quotes.length, 2);
  assert.equal(quotes[0].symbol, "BTCUSDT");
  assert.equal(quotes[0].price, 101.25);
  assert.equal(quotes[0].priceText, "101.2500");
  assert.equal(quotes[0].source, "LBank Perpetual");
  assert.equal(quotes[0].change24hPct, 2.5);
  assert.equal(feed.getDiagnostics().acceptedQuoteCount, 2);
  console.log("PASS: LBank public linear tickers, quote normalization, diagnostics, and independent chart REST transport.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
