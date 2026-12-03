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
  "lbankProxyUrl",
  "const url=proxy+path;",
  "آدرس واسط LBank",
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
if (html.includes("https://openapi.lbank.com"+String.fromCharCode(34)+"+path")) throw new Error("Browser must not call LBank directly; route through the Cloudflare Worker.");
console.log("Web application syntax, Cloudflare proxy integration, LBank REST routes, and configurable refresh interval checks passed.");

for (const required of [
  'id="runMarketDiagnostics"',
  'id="marketDiagnostics"',
  "async function runMarketDiagnostics",
  "تست داخلی پردازش داده",
  "مشخصات درخواست",
  "اتصال مرورگر به LBank",
  "پاسخ OPTIONS",
  "وضعیت HTTP",
  "تبدیل JSON",
  "کد داخلی API",
  "استخراج نمادها و قیمت‌ها",
  "نتیجه دریافت قیمت",
  "AbortController",
  "tickers-full"
]) {
  if (!html.includes(required)) throw new Error("Missing staged LBank diagnostic check: " + required);
}
