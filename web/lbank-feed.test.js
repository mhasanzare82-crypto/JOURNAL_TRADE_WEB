const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("web/lbank-feed.js", "utf8");
const sandbox = { window: {}, AbortController, setTimeout, clearTimeout, BigInt, Date, Number, String, Error, TypeError, Object, Array };
vm.runInNewContext(source, sandbox, { filename: "web/lbank-feed.js" });
const feed = sandbox.window.LBankFeed;

async function main() {
  assert.equal(feed.makeTimestamp(1700000000123), "1700000000123000000");

  let captured;
  const mockFetch = async (url, options) => {
    captured = { url, options };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        code: 200,
        message: "Success",
        data: { list: [
          { s: "BTCUSDT", c: "42000.5", m: "41999.5", t: "1700000000000" },
          { s: "ETHUSDT", c: "0", m: "2200.25", t: "1700000000000" },
          { s: "BTC_USD", c: "10", m: "10", t: "1700000000000" },
          { s: "BADUSDT", c: "NaN", m: "", t: "0" }
        ] }
      })
    };
  };

  const quotes = await feed.fetchAll({ fetchImpl: mockFetch, now: () => 1700000000123, timeoutMs: 1000 });
  assert.equal(captured.url, "https://openapi.lbank.com/api/v3/market/tickers-full");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers["ex-timestamp"], "1700000000123000000");
  assert.deepEqual(JSON.parse(captured.options.body), { category: "linear" });
  assert.equal(quotes.length, 2);
  assert.equal(quotes[0].symbol, "BTCUSDT");
  assert.equal(quotes[0].price, 42000.5);
  assert.equal(quotes[0].priceKind, "Last Price");
  assert.equal(quotes[0].markPrice, 41999.5);
  assert.equal(quotes[1].symbol, "ETHUSDT");
  assert.equal(quotes[1].price, 2200.25);
  assert.equal(quotes[1].priceKind, "Mark Price");

  await assert.rejects(
    () => feed.fetchAll({ fetchImpl: async () => ({ ok: true, json: async () => ({ code: 10001, message: "bad request" }) }) }),
    /LBank API خطا داد/
  );
  await assert.rejects(
    () => feed.fetchAll({ fetchImpl: async () => ({ ok: true, json: async () => ({ code: 200, data: {} }) }) }),
    /data\.list/
  );
  await assert.rejects(
    () => feed.fetchAll({ fetchImpl: async () => ({ ok: false, status: 403 }) }),
    /HTTP 403/
  );
  await assert.rejects(
    () => feed.fetchAll({ fetchImpl: async () => { throw new Error("CORS blocked"); } }),
    /شبکه یا CORS/
  );

  console.log("PASS: LBank timestamp, POST payload, response parsing, USDT filtering, last/mark price fallback, and error handling.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
