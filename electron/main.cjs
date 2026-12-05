const { app, BrowserWindow, dialog, shell, ipcMain } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const HOST = "127.0.0.1";
const PORT = 41739;
const WEB_ROOT = path.resolve(__dirname, "..", "web");
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".webp": "image/webp"
};

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow = null;
let localServer = null;

const LBANK_ORIGIN = "https://openapi.lbank.com";
const LBANK_PATHS = new Set([
  "/api/v3/market/tickers-full",
  "/api/v3/market/symbols",
  "/api/v3/market/kline"
]);
const LBANK_TIMEOUT_MS = 15000;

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
    response = await fetch(request.url, {
      method: "POST",
      headers,
      body: typeof request.body === "string" ? request.body : "{}",
      signal: AbortSignal.timeout(LBANK_TIMEOUT_MS)
    });
  } catch (error) {
    if (error && error.name === "TimeoutError") throw new Error("درخواست LBank پس از 15 ثانیه متوقف شد.");
    throw new Error("ارتباط ویندوز با API عمومی LBank ناموفق بود: " + String(error && error.message || error));
  }
  return { ok: response.ok, status: response.status, bodyText: await response.text() };
});


function serveFile(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, `http://${HOST}:${PORT}`).pathname);
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  if (pathname === "/") pathname = "/index.html";
  const filePath = path.resolve(WEB_ROOT, `.${pathname}`);
  if (filePath !== WEB_ROOT && !filePath.startsWith(WEB_ROOT + path.sep)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    const headers = {
      "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Content-Length": stats.size,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store"
    };
    response.writeHead(200, headers);
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
    stream.pipe(response);
  });
}

function startLocalServer() {
  return new Promise((resolve, reject) => {
    localServer = http.createServer(serveFile);
    localServer.once("error", reject);
    localServer.listen(PORT, HOST, () => {
      localServer.removeListener("error", reject);
      resolve();
    });
  });
}

function createWindow() {
  const appUrl = `http://${HOST}:${PORT}/`;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#0b1220",
    title: "Journal Trade",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(appUrl)) event.preventDefault();
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.loadURL(appUrl);
}

app.whenReady().then(async () => {
  try {
    await startLocalServer();
    createWindow();
  } catch (error) {
    dialog.showErrorBox(
      "Journal Trade",
      error.code === "EADDRINUSE"
        ? `پورت محلی برنامه (${PORT}) در حال استفاده است. برنامه‌ای که از این پورت استفاده می‌کند را ببندید و دوباره اجرا کنید.`
        : `اجرای برنامه با خطا مواجه شد: ${error.message || error}`
    );
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && localServer?.listening) {
    createWindow();
  }
});

app.on("before-quit", () => {
  if (localServer?.listening) localServer.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
