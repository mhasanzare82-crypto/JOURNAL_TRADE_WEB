const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("web/index.html", "utf8");
const feed = fs.readFileSync("web/lbank-feed.js", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
if (scripts.length !== 1) throw new Error("Expected exactly one inline application script.");
new vm.Script(scripts[0][1], { filename: "web/index.html" });
new vm.Script(feed, { filename: "web/lbank-feed.js" });

const all = html + "\n" + feed;
for (const required of [
  'id="dashboard"', 'id="tradeForm"', 'id="history"',
  'id="lbankChart"', 'id="lbankSymbolSearch"', 'id="lbankSymbolResults"',
  'id="lbankChartCanvas"', 'src="./lbank-feed.js"',
  "localStorage", "getLbank", "getBiQuote", "lbankRequest",
  "GOLDUSDT", "item.c", "item.m",
  "https://openapi.lbank.com", "ex-timestamp", "DEFAULT_TIMEOUT_MS = 15000",
  "/api/v3/market/tickers-full", 'category: "linear"',
  "effectiveRefreshMs", "scheduleRefresh",
  "intervalMessage", 'min="1"', 'max="3600"'
]) {
  if (!all.includes(required)) throw new Error("Missing required implementation marker: " + required);
}
if (feed.includes("wss://") || feed.includes("WebSocket") ||
    feed.includes("subscriptionMessagesSent") || feed.includes("chunkPairs")) {
  throw new Error("LBank price feed must use the single REST tickers-full request, not WebSocket.");
}
if (!feed.includes('request(TICKERS_PATH, { category: "linear" }, config)')) {
  throw new Error("LBank must request all linear tickers in one API call.");
}
if (!html.includes("Promise.allSettled([getLbank(),getBiQuote()])")) {
  throw new Error("LBank and BiQuote must refresh independently.");
}
if (html.includes("getBybit") || html.includes("bybit.com") || html.includes("Bybit Perpetual")) {
  throw new Error("Bybit integration must not be added.");
}
if (html.includes("PRICE_REFRESH_MS") || html.includes("setInterval(refresh,5000)")) {
  throw new Error("Fixed refresh interval remains instead of the user setting.");
}
if (!html.includes("scheduleRefresh();persist()")) {
  throw new Error("Changing the refresh interval must persist and reschedule polling.");
}
for (const required of [
  'id="runMarketDiagnostics"', 'id="marketDiagnostics"',
  "runMarketDiagnostics", "نتیجه تست یک‌جای قراردادها و قیمت‌های LBank", "نمایش چند نماد دریافتی از LBank در جدول",
  "resetDiagnostics", "responseTickerCount", "acceptedQuoteCount", "requestsSent", "fetchLinearUsdtSymbols", "symbolListRequestsSent", "۸ مرحله", "نمایش قیمت‌های دریافتی در جدول"
]) {
  if (!all.includes(required)) throw new Error("Missing diagnostic feature: " + required);
}
const manifest = JSON.parse(fs.readFileSync("web/lbank-symbols.json", "utf8"));
if (!Array.isArray(manifest.symbols) || manifest.symbols.length <= 2 || !manifest.symbols.includes("GOLDUSDT")) {
  throw new Error("Generated LBank active futures symbol manifest is invalid.");
}
console.log("PASS: web app syntax, LBank symbol manifest (" + manifest.symbols.length +
  " symbols), direct all-linear-tickers REST feed, chart, BiQuote, journal, and refresh settings.");
