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
    timeoutMs: 1000
  });
  const ws = FakeWebSocket.instances[0];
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

  feed.close();
  console.log("PASS: direct LBank V3 futures WebSocket subscription, live ticker parsing, mark-price fallback, and preserved chart REST request.");
}

main().catch(error => {
  feed.close();
  console.error(error);
  process.exitCode = 1;
});
