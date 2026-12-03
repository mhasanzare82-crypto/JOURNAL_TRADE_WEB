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
  "https://lbkperp.lbank.com", "/cfd/openApi/v1/pub/marketData?productGroup=SwapU",
  'method: "GET"', "row.lastPrice", "row.markedPrice",
  "https://openapi.lbank.com", "ex-timestamp", "TIMEOUT_MS = 20000",
  "effectiveRefreshMs", "scheduleRefresh",
  "intervalMessage", 'min="1"', 'max="3600"'
]) {
  if (!all.includes(required)) throw new Error("Missing required implementation marker: " + required);
}
if (!html.includes("Promise.allSettled([getLbank(),getBiQuote()])")) {
  throw new Error("LBank and BiQuote must refresh independently.");
}
if (html.includes("getBybit") || html.includes("bybit.com") || html.includes("Bybit Perpetual")) {
  throw new Error("Bybit integration must not be added.");
}
for (const legacy of ["connectLbankStream", "startLbankStream", "lbankSocket", "wss://openapi.lbank.com"]) {
  if (all.includes(legacy)) throw new Error("Unexpected legacy LBank WebSocket code: " + legacy);
}
if (html.includes("PRICE_REFRESH_MS") || html.includes("setInterval(refresh,5000)")) {
  throw new Error("Fixed refresh interval remains instead of the user setting.");
}
if (!html.includes("scheduleRefresh();persist()")) {
  throw new Error("Changing the refresh interval must persist and reschedule polling.");
}
for (const required of [
  'id="runMarketDiagnostics"', 'id="marketDiagnostics"',
  "runMarketDiagnostics", "اتصال و دریافت LBank",
  "اتصال و دریافت BiQuote", "استخراج و نمایش در جدول"
]) {
  if (!html.includes(required)) throw new Error("Missing diagnostic feature: " + required);
}
console.log("PASS: web app syntax, isolated LBank service, chart, BiQuote, journal, and refresh settings.");
