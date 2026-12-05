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
console.log("PASS: Electron LBank IPC allowlist, isolated preload, native Node fetch, and CoinMarketCap cooldown wiring.");
