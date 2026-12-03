const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("web/index.html", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
if (scripts.length !== 1) throw new Error("Expected exactly one inline application script.");
new vm.Script(scripts[0][1], { filename: "web/index.html" });

for (const required of [
  'id="dashboard"',
  'id="tradeForm"',
  'id="history"',
  'id="lbankChart"',
  'id="lbankSymbolSearch"',
  'id="lbankSymbolResults"',
  'id="lbankChartCanvas"',
  "localStorage",
  "getLbank",
  "getBiQuote",
  "lbankRequest",
  'window.LBANK_PROXY_URL',
  'const proxyBase=String(window.LBANK_PROXY_URL||"")',
  'const url=proxyBase+path',
  'row.s',
  'row.c',
  'row.m',
  'row.t',
  "/api/v3/market/tickers-full",
  "/api/v3/market/symbols",
  "/api/v3/market/kline",
  "lbankLoadSymbols",
  "lbankLoadChart",
  "effectiveRefreshMs",
  "scheduleRefresh",
  "intervalMessage",
  "min=\"1\"",
  "max=\"3600\""
]) {
  if (!html.includes(required)) throw new Error("Missing required web feature marker: " + required);
}
if (!html.includes("Promise.allSettled([getLbank(),getBiQuote()])")) {
  throw new Error("Both LBank and BiQuote must be refreshed by the shared price refresh.");
}
if (html.includes("getBybit") || html.includes("bybit.com") || html.includes("Bybit Perpetual")) {
  throw new Error("Bybit integration must be removed from the web application.");
}
for (const legacy of ["connectLbankStream", "startLbankStream", "lbankSocket", "wss://openapi.lbank.com"]) {
  if (html.includes(legacy)) throw new Error("Legacy LBank WebSocket implementation remains: " + legacy);
}
if (html.includes("PRICE_REFRESH_MS") || html.includes("setInterval(refresh,5000)")) throw new Error("Fixed refresh interval remains instead of the user setting.");
if (!html.includes("scheduleRefresh();persist()")) throw new Error("Changing the refresh interval must persist and reschedule polling.");
console.log("Web application syntax, Cloudflare-proxied LBank REST integration, and configurable refresh interval checks passed.");

for (const required of [
  'id="runMarketDiagnostics"',
  'id="marketDiagnostics"',
  "runMarketDiagnostics",
  "مرحله اتصال به LBank ناموفق بود",
  "احتمال خطای CORS",
  "مرحله HTTP ناموفق بود",
  "مرحله JSON ناموفق بود",
  "مرحله کد API ناموفق بود",
  "تست داخلی ساختار پاسخ LBank",
  "اتصال و دریافت BiQuote",
  "استخراج و نمایش در جدول"
]) {
  if (!html.includes(required)) throw new Error("Missing market diagnostic check: " + required);
}
