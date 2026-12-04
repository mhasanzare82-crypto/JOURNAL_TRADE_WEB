const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("web/lbank-feed.js", "utf8");
const sandbox = {
  window: { setTimeout, clearTimeout, setInterval, clearInterval },
  AbortController,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  Date,
  Number,
  String,
  Error,
  TypeError,
  Object,
  Array,
  Map,
  Promise,
  Math,
  BigInt,
  JSON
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
  open() {
    this.readyState = 1;
    if (this.onopen) this.onopen();
  }
  message(value) {
    if (this.onmessage) this.onmessage({ data: JSON.stringify(value) });
  }
}

async function waitForSocket(index) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (FakeWebSocket.instances[index]) return FakeWebSocket.instances[index];
    await new Promise(resolve => setImmediate(resolve));
  }
  throw new Error("Fake WebSocket instance was not created.");
}

async function main() {
  const request = feed.request;
  let chartRequest;
  const chartResponse = await request("/api/v3/market/symbols", { category: "linear" }, {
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

  const pending = feed.fetchAll({
    WebSocketImpl: FakeWebSocket,
    pairs: ["GOLDUSDT"],
    now: () => 1700000000123,
    timeoutMs: 1000,
    fetchImpl: async () => ({ ok: true, json: async () => ({ code: 200, data: { list: [] } }) })
  });
  const ws = await waitForSocket(0);
  assert.equal(ws.url, "wss://openapi.lbank.com/wss/openapi/public");
  ws.open();
  const subscription = JSON.parse(ws.sent[0]);
  assert.equal(subscription.op, "sub");
  assert.equal(subscription.tps[0].t, "tick");
  assert.equal(subscription.tps[0].ch, "linear");
  assert.deepEqual(Array.from(subscription.tps[0].p.pairs), ["GOLDUSDT"]);

  ws.message({
    ts: 1700000000123,
    tps: { t: "tick", ch: "linear", p: { pairs: ["GOLDUSDT"] } },
    data: { s: "GOLDUSDT", p: "2345.67", m: "2345.50", t: 1700000000123 }
  });
  const quotes = await pending;
  assert.equal(quotes.length, 1);
  assert.equal(quotes[0].symbol, "GOLDUSDT");
  assert.equal(quotes[0].price, 2345.67);
  assert.equal(quotes[0].priceKind, "Last Price");
  assert.equal(quotes[0].markPrice, 2345.5);
  assert.equal((await feed.fetchAll({ pairs: ["GOLDUSDT"] }))[0].price, 2345.67);

  const fallback = feed.parseTickerMessage({
    data: { s: "SILVERUSDT", p: "0", m: "31.25", t: 1700000000123 }
  }, 1700000000123);
  assert.equal(fallback[0].price, 31.25);
  assert.equal(fallback[0].priceKind, "Mark Price");
  assert.equal(feed.parseTickerMessage({ data: { s: "BTCUSDT", p: "0", m: "0" } }, 1).length, 0);

  const symbolList = await feed.getLinearUsdtSymbols({
    fetchImpl: async (url, options) => ({
      ok: true,
      json: async () => ({ code: 200, data: { list: [
        { symbol: "GOLDUSDT", status: "online", state: 1, quoteCoin: "USDT" },
        { symbol: "SILVERUSDT", status: "online", state: 1, quoteCoin: "USDT" },
        { symbol: "BTCUSDT", status: "online", state: 1, quoteCoin: "USDT" },
        { symbol: "OFFLINEUSDT", status: "offline", state: 1, quoteCoin: "USDT" },
        { symbol: "HALTEDUSDT", status: "online", state: 0, quoteCoin: "USDT" },
        { symbol: "ETHBTC", status: "online", state: 1, quoteCoin: "BTC" }
      ] } })
    })
  });
  assert.deepEqual(Array.from(symbolList), ["BTCUSDT", "GOLDUSDT", "SILVERUSDT"]);

  feed.close();
  feed.resetDiagnostics();
  const manyPairs = Array.from({ length: 65 }, (_, index) => "COIN" + index + "USDT");
  const manyPending = feed.fetchAll({
    WebSocketImpl: FakeWebSocket,
    pairs: manyPairs,
    now: () => 1700000000123,
    timeoutMs: 1000,
    fetchImpl: async () => ({ ok: true, json: async () => ({ code: 200, data: { list: [] } }) })
  });
  const manySocket = await waitForSocket(1);
  manySocket.open();
  const manySubscription = JSON.parse(manySocket.sent[0]);
  assert.equal(manySubscription.tps.length, 3);
  assert.deepEqual(manySubscription.tps.map(topic => topic.p.pairs.length), [30, 30, 5]);
  assert.equal(manySubscription.tps[0].ch, "linear");
  manySocket.message({
    tps: { t: "tick", ch: "linear", p: { pairs: ["COIN0USDT"] } },
    data: { s: "COIN0USDT", p: "1.25", m: "1.24", t: 1700000000123 }
  });
  const manyQuotes = await manyPending;
  assert.equal(manyQuotes[0].symbol, "COIN0USDT");
  assert.equal(feed.getDiagnostics().subscribedPairs.length, 65);
  feed.close();
  console.log("PASS: direct LBank V3 futures WebSocket, all active USDT futures symbol discovery, 30-pair subscription batching, ticker parsing, mark-price fallback, and REST chart request.");
}

main().catch(error => {
  feed.close();
  console.error(error);
  process.exitCode = 1;
});
