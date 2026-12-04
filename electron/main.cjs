"use strict";

const { app, BrowserWindow, ipcMain, net, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const Database = require("better-sqlite3");

const APP_ID = "com.mhasanzare82.journaltrade";
const MAX_STATE_BYTES = 64 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 12 * 1024 * 1024;
const MARKET_HOSTS = new Map([
  ["openapi.lbank.com", /^\/api\/v3\/market\/(?:tickers-full|kline|symbols)$/],
  ["biquote.io", /^\/api\/(?:active|latest)$/]
]);

let database = null;
let mainWindow = null;

app.setName("Journal Trade");
app.setAppUserModelId(APP_ID);

// Portable builds keep their database beside the portable executable.
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  app.setPath("userData", path.join(process.env.PORTABLE_EXECUTABLE_DIR, "Journal Trade Data"));
}

function openDatabase() {
  const directory = app.getPath("userData");
  fs.mkdirSync(directory, { recursive: true });
  const filename = path.join(directory, "journal-trade.sqlite3");
  database = new Database(filename);
  database.pragma("journal_mode = WAL");
  database.pragma("foreign_keys = ON");
  database.pragma("busy_timeout = 5000");
  database.pragma("synchronous = FULL");
  database.exec(`
    CREATE TABLE IF NOT EXISTS journal_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      schema_version INTEGER NOT NULL,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const integrity = database.pragma("quick_check", { simple: true });
  if (integrity !== "ok") {
    throw new Error("SQLite integrity check failed: " + String(integrity));
  }
}

function ensureDatabase() {
  if (!database) throw new Error("Local database is not initialized.");
  return database;
}

ipcMain.handle("journal:load", () => {
  const row = ensureDatabase()
    .prepare("SELECT payload FROM journal_state WHERE id = 1")
    .get();
  if (!row) return null;
  const state = JSON.parse(row.payload);
  if (!state || !Array.isArray(state.trades)) {
    throw new Error("The local journal database contains an invalid state.");
  }
  return state;
});

ipcMain.handle("journal:save", (_event, state) => {
  const db = ensureDatabase();
  if (!state || typeof state !== "object" || !Array.isArray(state.trades)) {
    throw new TypeError("Invalid journal state.");
  }
  const payload = JSON.stringify(state);
  if (Buffer.byteLength(payload, "utf8") > MAX_STATE_BYTES) {
    throw new Error("Journal data exceeds the 64 MB local storage limit.");
  }
  const updatedAt = typeof state.updatedAt === "string" ? state.updatedAt : new Date().toISOString();
  const write = db.prepare(`
    INSERT INTO journal_state (id, schema_version, payload, updated_at)
    VALUES (1, 1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      schema_version = excluded.schema_version,
      payload = excluded.payload,
      updated_at = excluded.updated_at
  `);
  const transaction = db.transaction(() => write.run(payload, updatedAt));
  transaction();
  return { saved: true, updatedAt };
});

function validateMarketRequest(input) {
  if (!input || typeof input !== "object") throw new TypeError("Invalid market request.");
  const url = new URL(String(input.url || ""));
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("Only HTTPS market endpoints are permitted.");
  }
  const allowedPath = MARKET_HOSTS.get(url.hostname);
  if (!allowedPath || !allowedPath.test(url.pathname)) {
    throw new Error("Market endpoint is not on the desktop application's allowlist.");
  }
  const method = String(input.method || "GET").toUpperCase();
  if (!["GET", "POST"].includes(method)) throw new Error("Unsupported market request method.");
  const headers = {};
  const sourceHeaders = input.headers && typeof input.headers === "object" ? input.headers : {};
  for (const [key, value] of Object.entries(sourceHeaders)) {
    const normalized = key.toLowerCase();
    if (["accept", "content-type", "ex-timestamp"].includes(normalized)) {
      headers[normalized] = String(value).slice(0, 256);
    }
  }
  const body = input.body == null ? undefined : String(input.body);
  if (body && Buffer.byteLength(body, "utf8") > 64 * 1024) {
    throw new Error("Market request body is too large.");
  }
  return { url: url.toString(), method, headers, body };
}

ipcMain.handle("market:request", async (_event, input) => {
  const request = validateMarketRequest(input);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await net.fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.method === "GET" ? undefined : request.body,
      signal: controller.signal,
      redirect: "error"
    });
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
      throw new Error("Market response exceeded the 12 MB safety limit.");
    }
    return { ok: response.ok, status: response.status, text };
  } finally {
    clearTimeout(timeout);
  }
});

ipcMain.handle("app:version", () => app.getVersion());

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: "#0b1220",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  const entry = path.join(__dirname, "..", "web", "index.html");
  const allowedEntry = require("node:url").pathToFileURL(entry).href;
  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    if (targetUrl !== allowedEntry) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.once("ready-to-show", () => mainWindow && mainWindow.show());
  mainWindow.on("closed", () => { mainWindow = null; });
  mainWindow.loadFile(entry);
}

app.whenReady().then(() => {
  openDatabase();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch(error => {
  dialog.showErrorBox("Journal Trade startup error", error && error.message ? error.message : String(error));
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (database) {
    try { database.close(); } catch (error) { console.error("SQLite close failed:", error); }
    database = null;
  }
});
