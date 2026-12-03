const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("web/lbank-feed.js", "utf8");
const sandbox = { window: {}, AbortController, setTimeout, clearTimeout, BigInt, Date, Number, String, Error, TypeError, Object, Array };
vm.runInNewContext(source, sandbox, { filename: "web/lbank-feed.js" });
const feed = sandbox.window.LBankFeed;

async function main() {
  let captured;
  const mockFetch = async (url, options) => {
    captured = { url, options };
    return {
      ok: true,
      status: 200,
      json: async () => ([
        { symbol: "BTCUSDT", lastPrice: "42000.5", markedPrice: "41999.5" },
        { symbol: "ETHUSDT", lastPrice: "0", markedPrice: "2200.25" },
        { symbol: "BTC_USD", lastPrice: "10", markedPrice: "10" },
        { symbol: "BADUSDT", lastPrice: "NaN", markedPrice: "" }
      ])
    };
  };

  const quotes = await feed.fetchAll({ fetchImpl: mockFetch, now: () => 1700000000123, timeoutMs: 1000 });
  assert.equal(captured.url, "https://lbkperp.lbank.com/cfd/openApi/v1/pub/marketData?productGroup=SwapU");
  assert.equal(captured.options.method, "GET");
  assert.equal(captured.options.headers.Accept, "application/json");
  assert.equal(Object.keys(captured.options.headers).length, 1);
  assert.equal(captured.options.body, undefined);
  assert.equal(quotes.length, 2);
  assert.equal(quotes[0].symbol, "BTCUSDT");
  assert.equal(quotes[0].price, 42000.5);
  assert.equal(quotes[0].priceKind, "Last Price");
  assert.equal(quotes[0].markPrice, 41999.5);
  assert.equal(quotes[1].symbol, "ETHUSDT");
  assert.equal(quotes[1].price, 2200.25);
  assert.equal(quotes[1].priceKind, "Mark Price");

  await assert.rejects(
    () => feed.fetchAll({ fetchImpl: async () => ({ ok: true, json: async () => ({ success: false, msg: "bad request" }) }) }),
    /LBank API/
  );
  await assert.rejects(
    () => feed.fetchAll({ fetchImpl: async () => ({ ok: true, json: async () => ({ data: {} }) }) }),
    /ساختار پاسخ/
  );
  await assert.rejects(
    () => feed.fetchAll({ fetchImpl: async () => ({ ok: false, status: 403 }) }),
    /HTTP 403/
  );
  await assert.rejects(
    () => feed.fetchAll({ fetchImpl: async () => { throw new Error("CORS blocked"); } }),
    /اتصال مستقیم مرورگر/
  );

  let chartRequest;
  await feed.request("/api/v3/market/symbols", { category: "linear" }, {
    fetchImpl: async (url, options) => {
      chartRequest = { url, options };
      return { ok: true, json: async () => ({ code: 200, data: { list: [] } }) };
    },
    now: () => 1700000000123,
    timeoutMs: 1000
  });
  assert.equal(chartRequest.url, "https://openapi.lbank.com/api/v3/market/symbols");
  assert.equal(chartRequest.options.method, "POST");
  assert.equal(chartRequest.options.headers["ex-timestamp"], "1700000000123000000");

  console.log("PASS: direct LBank futures GET feed, last/mark parsing, symbol filtering, errors, and preserved chart API request.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
