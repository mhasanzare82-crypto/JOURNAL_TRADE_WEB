import assert from "node:assert/strict";
import { createBybitFeed } from "./bybit-feed.js";
const stamp = "2026-12-05T00:00:00.000Z";
let request;
const feed = createBybitFeed({ now: () => stamp, fetchImpl: async (url, options) => {
  request = { url, options };
  return { ok: true, status: 200, json: async () => ({ retCode: 0, retMsg: "OK", time: 1764892800000,
    result: { category: "spot", list: [
      { symbol: "BTCUSDT", lastPrice: "101.2500", price24hPcnt: "0.025", turnover24h: "5000" },
      { symbol: "ETHUSDT", lastPrice: "3200", price24hPcnt: "-0.01", turnover24h: "2500" },
      { symbol: "ETHBTC", lastPrice: "0.05" }, { symbol: "BADUSDT", lastPrice: "0" }
    ] } }) };
}});
const quotes = await feed.getBybit({ force: true });
assert.equal(request.url, "https://api.bybit.com/v5/market/tickers?category=spot");
assert.equal(request.options.method, "GET");
assert.equal(quotes.length, 2);
assert.equal(quotes[0].symbol, "BTCUSDT");
assert.equal(quotes[0].price, 101.25);
assert.equal(quotes[0].priceText, "101.2500");
assert.equal(quotes[0].change24hPct, 2.5);
assert.equal(quotes[0].volume24h, 5000);
assert.equal(quotes[0].source, "Bybit");
assert.equal(quotes[0].status, "Live");
const invalid = createBybitFeed({ fetchImpl: async () => ({ ok: true, status: 200,
  json: async () => ({ retCode: 10001, retMsg: "Invalid category", result: { list: [] } }) }) });
await assert.rejects(() => invalid.getBybit({ force: true }), /Bybit API/);
console.log("PASS: Bybit public spot ticker request, USDT filtering, quote normalization, decimal scale, and API error handling.");
