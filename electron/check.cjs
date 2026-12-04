"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const packageJson = JSON.parse(fs.readFileSync("package.json", "utf8"));
const main = fs.readFileSync("electron/main.cjs", "utf8");
const preload = fs.readFileSync("electron/preload.cjs", "utf8");
const html = fs.readFileSync("web/index.html", "utf8");
const workflow = fs.readFileSync(".github/workflows/build-windows.yml", "utf8");

new vm.Script(main, { filename: "electron/main.cjs" });
new vm.Script(preload, { filename: "electron/preload.cjs" });

assert.equal(packageJson.main, "electron/main.cjs");
assert.ok(packageJson.dependencies["better-sqlite3"]);
assert.ok(packageJson.devDependencies.electron);
assert.ok(packageJson.devDependencies["electron-builder"]);
assert.ok(packageJson.build.win.target.some(item => item.target === "nsis"));
assert.ok(packageJson.build.win.target.some(item => item.target === "portable"));

for (const marker of [
  "contextIsolation: true",
  "nodeIntegration: false",
  "sandbox: true",
  "journal-trade.sqlite3",
  "journal:load",
  "journal:save",
  "market:request",
  "redirect: \"error\"",
  "MAX_STATE_BYTES",
  "PORTABLE_EXECUTABLE_DIR"
]) {
  assert.ok(main.includes(marker), "Missing desktop security/storage marker: " + marker);
}
for (const marker of ["loadJournal", "saveJournal", "requestMarket"]) {
  assert.ok(preload.includes(marker), "Missing restricted preload API: " + marker);
}
assert.ok(html.includes("window.journalDesktop.saveJournal"), "Desktop state must be persisted through the SQLite bridge.");
assert.ok(html.includes("await window.journalDesktop.loadJournal()"), "Desktop state must load from SQLite.");
assert.ok(html.includes("await appFetch(\"https://biquote.io/api/active\""), "BiQuote must use the desktop market bridge.");
assert.ok(html.includes("fetchImpl:appFetch"), "LBank must use the desktop market bridge.");
assert.ok(html.includes("Content-Security-Policy"), "Renderer must use a restrictive content security policy.");
assert.ok(html.includes("https://openapi.lbank.com https://biquote.io"), "Renderer network access must be limited to public market APIs.");
assert.ok(workflow.includes("npm run build:win"));
assert.ok(workflow.includes("*nsis.exe"));
assert.ok(workflow.includes("*portable.exe"));

const cloudflareMarkers = /cloudflare|wrangler|workers\.dev|JOURNAL_LBANK_PROXY_URL|LBANK_PROXY_URL/i;
for (const [name, content] of [["electron/main.cjs", main], ["electron/preload.cjs", preload], ["package.json", JSON.stringify(packageJson)]]) {
  assert.ok(!cloudflareMarkers.test(content), "Cloudflare reference remains in " + name);
}

console.log("PASS: Electron security boundary, SQLite bridge, market API allowlist, NSIS/Portable targets, and no Cloudflare references.");
