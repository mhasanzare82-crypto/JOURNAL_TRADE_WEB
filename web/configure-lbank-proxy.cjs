const fs = require("node:fs");
let value = String(process.env.LBANK_PROXY_URL || "").trim().replace(/\/+$/, "");
if (value) {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("LBANK_PROXY_URL must use HTTPS.");
}
const output = '(function (root) { "use strict"; root.JOURNAL_LBANK_PROXY_URL = ' +
  JSON.stringify(value) + '; })(typeof window !== "undefined" ? window : globalThis);\n';
fs.writeFileSync("web/lbank-config.js", output, "utf8");
console.log(value ? "Configured LBank Worker endpoint." : "LBANK_PROXY_URL is not set; the history tab will request Worker configuration before downloading.");
