const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("web/index.html", "utf8");
const scripts = [...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/gi)];
if (scripts.length !== 1) throw new Error("Expected exactly one inline application script.");
new vm.Script(scripts[0][1], { filename: "web/index.html" });

for (const required of [
  "id=\\"dashboard\\"",
  "id=\\"tradeForm\\"",
  "id=\\"history\\"",
  "id=\\"lbankChart\\"",
  "id=\\"lbankSymbolSearch\\"",
  "id=\\"lbankSymbolResults\\"",
  "id=\\"lbankChartCanvas\\"",
  "localStorage",
  "getLbank",
  "getBiQuote",
  "lbankRequest",
  "/api/v3/market/tickers-full",
  "/api/v3/market/symbols",
  "/api/v3/market/kline",
  "lbankLoadSymbols",
  "lbankLoadChart"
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
console.log("Web application syntax, LBank REST integration, and required feature checks passed.");
