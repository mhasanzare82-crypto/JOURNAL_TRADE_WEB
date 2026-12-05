"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const main = fs.readFileSync("electron/main.cjs", "utf8");
const preload = fs.readFileSync("electron/preload.cjs", "utf8");
const feed = fs.readFileSync("web/modules/market-feed.js", "utf8");
const app = fs.readFileSync("web/app.js", "utf8");

assert.match(main, /ipcMain\.handle\("market:lbank-request"/);
assert.match(main, /await fetch\(request\.url/);
assert.match(main, /LBANK_ORIGIN\s*=\s*"https:\/\/openapi\.lbank\.com"/);
assert.match(main, /LBANK_PATHS\.has\(url\.pathname\)/);
assert.match(main, /AbortSignal\.timeout\(LBANK_TIMEOUT_MS\)/);
assert.match(main, /preload: path\.join\(__dirname, "preload\.cjs"\)/);
assert.match(main, /contextIsolation: true/);
assert.match(main, /nodeIntegration: false/);
assert.match(main, /sandbox: true/);
assert.match(preload, /contextBridge\.exposeInMainWorld\("marketDesktop"/);
assert.match(preload, /ipcRenderer\.invoke\("market:lbank-request"/);
assert.doesNotMatch(preload, /require\(["']node:|require\(["']fs/);
assert.match(feed, /window\.marketDesktop\.fetchLbank/);
assert.match(feed, /nextAllowedAt/);
assert.match(feed, /retryAfterMs/);
assert.match(app, /getCoinMarketCap:marketFeed\.getCoinMarketCapCached/);


assert.match(main, /safeStorage\.encryptString/);
assert.match(main, /safeStorage\.decryptString/);
assert.match(main, /lbank-private:test-connection/);
assert.match(main, /PRIVATE_LBANK_PATHS/);
assert.match(main, /prv\/account/);
assert.match(main, /apiVersion: "V2"/);
assert.match(preload, /contextBridge\.exposeInMainWorld\("lbankPrivate"/);
assert.match(preload, /lbank-private:save-account/);
assert.match(preload, /lbank-private:test-connection/);
assert.match(fs.readFileSync("web/modules/lbank-private-account.js", "utf8"), /window\.lbankPrivate/);
assert.match(fs.readFileSync("web/index.html", "utf8"), /lbankApiKey/);

console.log("PASS: Electron LBank IPC allowlist, encrypted credential vault, private account test, isolated preload, and market cooldown wiring.");

assert.match(main, /https:\/\/lbkperp\.lbank\.com/);
assert.match(main, /cfd\/openApi\/v1\/prv\/account/);
assert.match(main, /buildV2Parameters/);
assert.match(main, /timestamp: String\(serverTimestamp\)/);
assert.match(main, /PRIVATE_LBANK_TIMEOUT_MS = 120000/);
assert.match(main, /"signature_method": "HmacSHA256"/);
assert.match(main, /"echostr"/);
assert.match(main, /return \{ payload, headers: response\.headers, status: response\.status \}/);
assert.match(main, /Date\.now\(\)/);

assert.match(fs.readFileSync("electron/lbank-private.cjs", "utf8"), /createHash\("md5"\)/);
assert.match(fs.readFileSync("electron/lbank-private.cjs", "utf8"), /createHmac\("sha256"/);
