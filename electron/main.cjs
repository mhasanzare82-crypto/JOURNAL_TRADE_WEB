"use strict";

const { app, BrowserWindow, ipcMain, net } = require("electron");
const path = require("node:path");

const LBANK_ORIGIN = "https://openapi.lbank.com";
const LBANK_PATHS = new Set([
  "/api/v3/market/tickers-full",
  "/api/v3/market/symbols",
  "/api/v3/market/kline"
]);
const REQUEST_TIMEOUT_MS = 15000;

function isAllowedLbankRequest(rawUrl, method) {
  try {
    const url = new URL(rawUrl);
    return url.origin === LBANK_ORIGIN &&
      LBANK_PATHS.has(url.pathname) &&
      method === "POST";
  } catch {
    return false;
  }
}

ipcMain.handle("market:lbank-request", async (_event, request) => {
  if (!request || !isAllowedLbankRequest(request.url, request.method)) {
    throw new Error("درخواست مسدود شد: فقط API عمومی مجاز LBank قابل دسترسی است.");
  }

  const headers = {};
  for (const name of ["Accept", "Content-Type", "ex-timestamp"]) {
    const value = request.headers && request.headers[name];
    if (typeof value === "string") headers[name] = value;
  }

  let response;
  try {
    response = await net.fetch(request.url, {
      method: "POST",
      headers,
      body: typeof request.body === "string" ? request.body : "{}",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    if (error && error.name === "TimeoutError") {
      throw new Error("درخواست LBank پس از 15 ثانیه متوقف شد.");
    }
    throw new Error("ارتباط ویندوز با API عمومی LBank ناموفق بود: " +
      String(error && error.message || error));
  }

  return {
    ok: response.ok,
    status: response.status,
    bodyText: await response.text()
  };
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#101827",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.once("ready-to-show", () => win.show());
  win.loadFile(path.join(__dirname, "..", "web", "electron.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
