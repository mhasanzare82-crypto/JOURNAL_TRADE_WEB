const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("web/lbank-feed.js", "utf8");
const sandbox = {
  window: { setTimeout, clearTimeout, JOURNAL_LBANK_PROXY_URL: "https://worker.test" },
  AbortController, setTimeout, clearTimeout,
  Date, Number, String, Error, TypeError, Object, Array, Map, Set,
  Promise, Math, BigInt, JSON
};
vm.runInNewContext(source, sandbox, { filename: "web/lbank-feed.js" });
const feed = sandbox.window.LBankFeed;

async function main() {
  let requestCapture;
  const chartResponse = await feed.request("/api/v3/market/symbols", { category: "linear" }, {
    proxyUrl: "https://worker.test",
    fetchImpl: async (url, options) => {
      requestCapture = { url, options };
      return { ok: true, json: async () => ({ code: 200, data: { list: [] } }) };
    },
    timeoutMs: 1000
  });
  assert.equal(chartResponse.code, 200);
  assert.equal(requestCapture.url, "https://worker.test/api/lbank");
  assert.equal(requestCapture.options.method, "POST");
  assert.deepEqual(JSON.parse(requestCapture.options.body), {
    path: "/api/v3/market/symbols",
    params: { category: "linear" }
  });
  assert.equal(requestCapture.options.headers["ex-timestamp"], undefined,
    "the browser must not create LBank upstream authentication/timestamp headers");

  let symbolListCalls = 0;
  const symbols = await feed.fetchLinearUsdtSymbols({
    proxyUrl: "https://worker.test",
    timeoutMs: 1000,
    fetchImpl: async (url, options) => {
      symbolListCalls += 1;
      assert.equal(url, "https://worker.test/api/lbank");
      assert.deepEqual(JSON.parse(options.body), {
        path: "/api/v3/market/symbols", params: { category: "linear" }
      });
      return { ok: true, json: async () => ({ code: 200, data: { list: [
        { symbol: "GOLDUSDT", status: "online", category: "linear", quoteCoin: "USDT" },
        { symbol: "BTCUSDT", status: "online", category: "linear", quoteCoin: "USDT" },
        { symbol: "ETHUSDT", status: "online", category: "linear", quoteCoin: "USDT" },
        { symbol: "ETHBTC", status: "online", category: "linear", quoteCoin: "BTC" },
        { symbol: "OLDUSDT", status: "offline", category: "linear", quoteCoin: "USDT" }
      ] } }) };
    }
  });
  assert.equal(symbolListCalls, 1);
  assert.deepEqual(Array.from(symbols), ["BTCUSDT", "ETHUSDT", "GOLDUSDT"]);
  assert.equal(feed.getDiagnostics().symbolListRequestsSent, 1);
  assert.equal(feed.getDiagnostics().contractCount, 3);

  const fullRows = [
    { s: "GOLDUSDT", t: "1700000000123", c: "2345.67", m: "2345.50", b: "2345.60", a: "2345.70", f: "0.0001" },
    { s: "SILVERUSDT", t: "1700000000123", c: "31.25", m: "31.20" },
    { s: "BTCUSDT", t: "1700000000123", c: "65000", m: "64990" },
    { s: "ETHBTC", t: "1700000000123", c: "0.05", m: "0.05" },
    { s: "BADUSDT", t: "1700000000123", c: "0", m: "0" }
  ];
  let tickerRequest;
  const quotes = await feed.fetchAll({
    proxyUrl: "https://worker.test",
    now: () => 1700000000123,
    timeoutMs: 1000,
    fetchImpl: async (url, options) => {
      tickerRequest = { url, options };
      return { ok: true, json: async () => ({ code: 200, message: "Success", data: { list: fullRows } }) };
    }
  });
  assert.equal(tickerRequest.url, "https://worker.test/api/lbank");
  assert.deepEqual(JSON.parse(tickerRequest.options.body), {
    path: "/api/v3/market/tickers-full", params: { category: "linear" }
  });
  assert.equal(quotes.length, 3);
  assert.deepEqual(Array.from(quotes.map(row => row.symbol)), ["GOLDUSDT", "SILVERUSDT", "BTCUSDT"]);
  assert.equal(quotes[0].price, 2345.67);
  assert.equal(quotes[0].priceKind, "Last Price");
  assert.equal(quotes[0].markPrice, 2345.5);
  assert.equal(quotes[0].fundingRate, "0.0001");
  assert.equal(feed.getDiagnostics().requestsSent, 1);
  assert.equal(feed.getDiagnostics().responseTickerCount, 5);
  assert.equal(feed.getDiagnostics().acceptedQuoteCount, 3);

  let filteredRequestCount = 0;
  const filtered = await feed.fetchAll({
    proxyUrl: "https://worker.test",
    pairs: ["GOLDUSDT", "SILVERUSDT"],
    fetchImpl: async () => {
      filteredRequestCount += 1;
      return { ok: true, json: async () => ({ code: 200, data: { list: fullRows } }) };
    }
  });
  assert.equal(filteredRequestCount, 1);
  assert.deepEqual(Array.from(filtered.map(row => row.symbol)), ["GOLDUSDT", "SILVERUSDT"]);

  const markFallback = feed.parseTickerRows({
    data: { list: [{ s: "SILVERUSDT", c: "0", m: "31.25", t: "1700000000123" }] }
  }, 1700000000123);
  assert.equal(markFallback[0].price, 31.25);
  assert.equal(markFallback[0].priceKind, "Mark Price");

  const bidAskFallback = feed.parseTickerRows({
    data: { list: [{ s: "TESTUSDT", c: "0", m: "0", b: "10", a: "12" }] }
  }, 1700000000123);
  assert.equal(bidAskFallback[0].price, 11);
  assert.equal(bidAskFallback[0].priceKind, "Bid/Ask Mid");

  let failed = false;
  try {
    await feed.fetchAll({
      proxyUrl: "https://worker.test",
      fetchImpl: async () => ({ ok: true, json: async () => ({ code: 1001, message: "bad request" }) })
    });
  } catch (error) {
    failed = /LBank API خطا داد/.test(error.message);
  }
  assert.equal(failed, true);
  assert.equal(feed.getDiagnostics().lastError.length > 0, true);

  let missingProxy = false;
  delete sandbox.window.JOURNAL_LBANK_PROXY_URL;
  try {
    await feed.fetchAll({ proxyUrl: "" });
  } catch (error) {
    missingProxy = /آدرس Cloudflare Worker تنظیم نشده/.test(error.message);
  }
  assert.equal(missingProxy, true, "missing proxy configuration must fail clearly and never fall back to direct browser requests");

  feed.close();
  console.log("PASS: browser feed uses the configured Worker only; one proxy request fetches all linear tickers; price parsing and error handling work.");
}

main().catch(error => {
  feed.close();
  console.error(error);
  process.exitCode = 1;
});
