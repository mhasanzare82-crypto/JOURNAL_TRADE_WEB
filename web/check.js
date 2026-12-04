const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("web/index.html", "utf8");
const feed = fs.readFileSync("web/lbank-feed.js", "utf8");
const config = fs.readFileSync("web/lbank-config.js", "utf8");
const worker = fs.readFileSync("worker/src/index.mjs", "utf8");
const scripts = [...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/gi)];
if (scripts.length !== 1) throw new Error("Expected exactly one inline application script.");
new vm.Script(scripts[0][1], { filename: "web/index.html" });
new vm.Script(feed, { filename: "web/lbank-feed.js" });
new vm.Script(config, { filename: "web/lbank-config.js" });

const all = html + "\\n" + feed + "\\n" + config + "\\n" + worker;
for (const required of [
  'id="dashboard"', 'id="tradeForm"', 'id="history"',
  'id="lbankChart"', 'id="lbankSymbolSearch"', 'id="lbankSymbolResults"',
  'id="lbankChartCanvas"', 'src="./lbank-config.js"', 'src="./lbank-feed.js"',
  "localStorage", "getLbank", "getBiQuote", "lbankRequest",
  "GOLDUSDT", "item.c", "item.m", '"/api/lbank"',
  "/api/v3/market/tickers-full", 'category: "linear"',
  "effectiveRefreshMs", "scheduleRefresh",
  "intervalMessage", 'min="1"', 'max="3600"',
  "JOURNAL_LBANK_PROXY_URL", "CLOUDFLARE Worker",
  "نمایش قیمت‌های دریافتی در جدول"
]) {
  if (!all.includes(required)) throw new Error("Missing required implementation marker: " + required);
}
if (/https:\\/\\/openapi\\.lbank\\.com/.test(feed) || /https:\\/\\/openapi\\.lbank\\.com/.test(html)) {
  throw new Error("Browser code must never call LBank directly.");
}
if (!feed.includes('fetchImpl(proxyBase + "/api/lbank"')) {
  throw new Error("Browser market data must pass through the configured Worker endpoint.");
}
if (!worker.includes('const UPSTREAM_ORIGIN = "https://openapi.lbank.com"') ||
    !worker.includes('"ex-timestamp": timestampNs') ||
    !worker.includes('"/api/v3/market/tickers-full"')) {
  throw new Error("Worker must generate the nanosecond timestamp and forward the approved LBank endpoints.");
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
  "runMarketDiagnostics", "نتیجه تست واسط و قیمت‌های LBank",
  "resetDiagnostics", "responseTickerCount", "acceptedQuoteCount", "requestsSent",
  "fetchLinearUsdtSymbols", "symbolListRequestsSent", "۸ مرحله",
  "بارگذاری ماژول دریافت قیمت", "ثبت قیمت‌ها و نمایش قیمت‌های دریافتی در جدول"
]) {
  if (!all.includes(required)) throw new Error("Missing diagnostic feature: " + required);
}
const manifest = JSON.parse(fs.readFileSync("web/lbank-symbols.json", "utf8"));
if (!Array.isArray(manifest.symbols) || manifest.symbols.length <= 2 || !manifest.symbols.includes("GOLDUSDT")) {
  throw new Error("Generated LBank active futures symbol manifest is invalid.");
}
console.log("PASS: syntax, Worker-only market feed, eight-stage diagnostics, symbol manifest (" +
  manifest.symbols.length + " symbols), chart, BiQuote, journal, and refresh settings.");
