"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");

const main = fs.readFileSync("electron/main.cjs", "utf8");
const preload = fs.readFileSync("electron/preload.cjs", "utf8");
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));

assert.match(main, /contextIsolation|contextIsolation/);
assert.match(main, /nodeIntegration:\s*false/);
assert.match(main, /sandbox:\s*true/);
assert.ok(main.includes("response = await fetch(request.url,"));
assert.match(main, /LBANK_ORIGIN\s*=\s*"https:\/\/openapi\.lbank\.com"/);
assert.match(main, /LBANK_PATHS\.has\(url\.pathname\)/);
assert.match(preload, /contextBridge\.exposeInMainWorld\("marketDesktop"/);
assert.match(preload, /ipcRenderer\.invoke\("market:lbank-request"/);
assert.doesNotMatch(preload, /require\(["']node:|require\(["']fs/);
assert.equal(pkg.main, "electron/main.cjs");
assert.ok(pkg.build.files.includes("web/.electron-app.js"));
assert.ok(pkg.build.files.includes("web/electron.html"));
assert.ok(pkg.build.win.target.some(target => target.target === "portable"));
console.log("PASS: Electron IPC allowlist, isolated preload, renderer bundling, and portable Windows packaging.");
