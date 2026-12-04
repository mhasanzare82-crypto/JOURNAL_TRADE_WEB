const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("web/lbank-feed.js", "utf8");
const sandbox = {
  window: { setTimeout, clearTimeout, setInterval, clearInterval },
  AbortController, setTimeout, clearTimeout, setInterval, clearInterval,
  Date, Number, String, Error, TypeError, Object, Array, Map, Set,
  Promise, Math, BigInt, JSON
};
vm.runInNewContext(source, sandbox, { filename: "web/lbank-feed.js" });
const feed = sandbox.window.LBankFeed;

class FakeWebSocket {
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    FakeWebSocket.instances.push(this);
  }
  send(value) { this.sent.push(value); }
  close() {
    this.readyState = 3;
    if (this.onclose) this.onclose({ code: 1000 });
  }
  open() { this.readyState = 1; if (this.onopen) this.onopen(); }
  message(value) { if (this.onmessage) this.onmessage({ data: JSON.stringify(value) }); }
}

async function waitForSocket(index) {
  for (let i = 0; i < 30; i += 1) {
    if (FakeWebSocket.instances[index]) return FakeWebSocket.instances[index];
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  throw new Error("Fake WebSocket instance was not created.");
}

async function main() {
  let chartRequest;
  const chartResponse = await feed.request("/api/v3/market/symbols", { category: "linear" }, {
    fetchImpl: async (url, options) => {
      chartRequest = { url, options };
      return { ok: true, json: async () => ({ code: 200, data: { list: [] } }) };
    },
    now: () => 1700000000123,
    timeoutMs: 1000
  });
  assert.equal(chartResponse.code, 200);
  assert.equal(chartRequest.url, "https://openapi.lbank.com/api/v3/market/symbols");
  assert.equal(chartRequest.options.method, "POST");
  assert.equal(chartRequest.options.headers["ex-timestamp"], "1700000000123000000");

  const symbols = await feed.getLinearUsdtSymbols({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ symbols: ["GOLDUSDT", "SILVERUSDT", "BTCUSDT", "ETHBTC", "bad symbol"] })
    })
  });
  assert.deepEqual(Array.from(symbols), ["GOLDUSDT", "SILVERUSDT", "BTCUSDT"]);

  feed.resetDiagnostics();
  const allPairs = Array.from({ length: 1688 }, (_, index) =>
    index === 0 ? "GOLDUSDT" : index === 1 ? "SILVERUSDT" : "COIN" + index + "USDT"
  );
  let resolved = false;
  const pending = feed.fetchAll({
    WebSocketImpl: FakeWebSocket,
    pairs: allPairs,
    now: () => 1700000000123,
    timeoutMs: 3000
  }).then(rows => { resolved = true; return rows; });

  const ws = await waitForSocket(0);
  assert.equal(ws.url, "wss://openapi.lbank.com/wss/openapi/public");
  ws.open();
  const requests = ws.sent.map(value => JSON.parse(value)).filter(value => value.op === "sub");
  assert.equal(requests.length, 1, "all perpetual symbols must be sent in one subscription message");
  assert.equal(requests[0].tps.length, 1);
  assert.equal(requests[0].tps[0].t, "tick");
  assert.equal(requests[0].tps[0].ch, "linear");
  assert.deepEqual(Array.from(requests[0].tps[0].p.pairs), allPairs);

  ws.message({
    tid: requests[0].tid,
    data: { op: "sub", code: 200, message: "success" }
  });
  ws.message({
    tps: { t: "tick", ch: "linear", p: { pairs: ["GOLDUSDT"] } },
    data: { s: "GOLDUSDT", p: "2345.67", m: "2345.50", t: 1700000000123 }
  });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(resolved, false, "first ticker must not finish the all-symbol request");

  for (let index = 1; index < allPairs.length; index += 1) {
    ws.message({
      tps: { t: "tick", ch: "linear", p: { pairs: [allPairs[index]] } },
      data: { s: allPairs[index], p: String(index + 1), m: String(index + 0.9), t: 1700000000123 }
    });
  }
  const quotes = await pending;
  assert.equal(quotes.length, allPairs.length);
  assert.equal(feed.getDiagnostics().expectedPairs, allPairs.length);
  assert.equal(feed.getDiagnostics().receivedPairs, allPairs.length);
  assert.equal(feed.getDiagnostics().missingPairs.length, 0);
  assert.equal(feed.getDiagnostics().subscriptionMessagesSent, 1);
  assert.equal(feed.getDiagnostics().subscriptionTopicsSent, 1);
  assert.equal(feed.getDiagnostics().subscriptionAckCount, 1);
  assert.equal(quotes.find(row => row.symbol === "GOLDUSDT").price, 2345.67);

  const fallback = feed.parseTickerMessage({
    data: { s: "SILVERUSDT", p: "0", m: "31.25", t: 1700000000123 }
  }, 1700000000123);
  assert.equal(fallback[0].price, 31.25);
  assert.equal(fallback[0].priceKind, "Mark Price");
  assert.equal(feed.parseTickerMessage({ data: { s: "BTCUSDT", p: "0", m: "0" } }, 1).length, 0);

  feed.close();
  feed.resetDiagnostics();
  const partialPending = feed.fetchAll({
    WebSocketImpl: FakeWebSocket,
    pairs: ["GOLDUSDT", "SILVERUSDT"],
    now: () => 1700000000123,
    timeoutMs: 40
  });
  const partialSocket = await waitForSocket(1);
  partialSocket.open();
  partialSocket.message({
    data: { s: "GOLDUSDT", p: "2345.67", m: "2345.50", t: 1700000000123 }
  });
  const partial = await partialPending;
  assert.equal(partial.length, 1);
  assert.equal(feed.getDiagnostics().receivedPairs, 1);
  assert.deepEqual(Array.from(feed.getDiagnostics().missingPairs), ["SILVERUSDT"]);
  assert.equal(partialSocket.readyState, 1, "partial timeout must keep the socket open for late tickers");

  feed.close();
  console.log("PASS: one LBank subscription requests all 1,688 perpetual symbols; first ticker does not finish collection; all ticker rows aggregate; partial timeout preserves the live socket and reports missing symbols.");
}

main().catch(error => {
  feed.close();
  console.error(error);
  process.exitCode = 1;
});
