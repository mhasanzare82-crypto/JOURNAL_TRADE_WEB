import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const source = await readFile(new URL("./lbank-market-feed.js", import.meta.url), "utf8");
const { createLbankMarketFeed } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
let calls = 0;
const feed = createLbankMarketFeed({
  now: () => "2026-12-05T00:00:00.000Z",
  fetchAll: async () => {
    calls += 1;
    return [{ symbol: "BTCUSDT", price: "100.25", priceText: "100.2500", updatedAt: "2026-12-05T00:00:00.000Z" }];
  }
});
const quotes = await feed.getLbank({ force: true });
assert.equal(quotes.length, 1);
assert.equal(quotes[0].source, "LBank Perpetual");
assert.equal(quotes[0].price, 100.25);
assert.equal(quotes[0].priceText, "100.2500");
assert.equal(await feed.getLbank(), quotes, "LBank must reuse its independent 60-second cache");
assert.equal(calls, 1);
const failed = createLbankMarketFeed({ fetchAll: async () => [] });
await assert.rejects(() => failed.getLbank({ force: true }), /هیچ قیمت معتبر/);
console.log("PASS: LBank provider contract, normalization, independent cache, and empty-response validation.");
