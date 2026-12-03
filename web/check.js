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
  'id="farazChart"',
  'id="marketPrices"',
  "localStorage",
  "getBiQuote",
  "https://biquote.io/api/active",
  "https://biquote.io/api/latest?",
  "effectiveRefreshMs",
  "scheduleRefresh",
  "intervalMessage",
  'min="1"',
  'max="3600"'
]) {
  if (!html.includes(required)) throw new Error("Missing required web feature marker: " + required);
}
if (/lbank|LBank|LBANK|openapi\.lbank|runtime-config/i.test(html)) {
  throw new Error("Removed exchange-specific code or configuration remains in the web application.");
}
if (html.includes("getBybit") || html.includes("bybit.com") || html.includes("Bybit Perpetual")) {
  throw new Error("Bybit integration must be removed from the web application.");
}
if (!html.includes("const prices=await getBiQuote()")) {
  throw new Error("The shared refresh must continue to use the BiQuote price provider.");
}
if (!html.includes("scheduleRefresh();persist()")) {
  throw new Error("Changing the refresh interval must persist and reschedule polling.");
}
console.log("PASS: JavaScript syntax, BiQuote price feed, trade screens, and refresh settings.");
