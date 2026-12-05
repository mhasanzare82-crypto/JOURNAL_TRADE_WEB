const { app, BrowserWindow, dialog, shell, ipcMain } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { safeStorage } = require("electron");
const { buildV2Parameters, buildV2Url } = require("./lbank-private.cjs");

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


const PRIVATE_LBANK_ORIGIN = "https://lbkperp.lbank.com";
const PRIVATE_LBANK_TIMEOUT_MS = 120000;
const PRIVATE_LBANK_PATHS = new Set(["/cfd/openApi/v1/pub/getTime", "/cfd/openApi/v1/prv/account"]);
const VAULT_FILE = path.join(app.getPath("userData"), "lbank-accounts.vault");

function assertTrustedTradingSender(event) {
  const senderUrl = event.senderFrame && event.senderFrame.url || "";
  if (!senderUrl.startsWith(`http://${HOST}:${PORT}/`)) throw new Error("درخواست کابین معاملات از مبدأ غیرمجاز رد شد.");
}

async function readLbankVault() {
  if (!fs.existsSync(VAULT_FILE)) return { version: 1, activeAccountId: null, accounts: [] };
  if (!safeStorage.isEncryptionAvailable()) throw new Error("رمزنگاری امن ویندوز در دسترس نیست؛ مخزن کلیدها باز نشد.");
  const vault = JSON.parse(safeStorage.decryptString(await fs.promises.readFile(VAULT_FILE)));
  if (!vault || vault.version !== 1 || !Array.isArray(vault.accounts)) throw new Error("ساختار مخزن حساب LBank معتبر نیست.");
  return vault;
}

async function writeLbankVault(vault) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("رمزنگاری امن ویندوز در دسترس نیست؛ کلیدها ذخیره نشدند.");
  await fs.promises.mkdir(path.dirname(VAULT_FILE), { recursive: true });
  const tempFile = VAULT_FILE + ".tmp";
  await fs.promises.writeFile(tempFile, safeStorage.encryptString(JSON.stringify(vault)), { mode: 0o600 });
  await fs.promises.rename(tempFile, VAULT_FILE);
}

function publicAccount(account, activeAccountId) {
  return { id: account.id, name: account.name, apiKeyHint: account.apiKey.slice(0, 4) + "…" + account.apiKey.slice(-4), active: account.id === activeAccountId, signatureMethod: "HmacSHA256", apiVersion: "V2" };
}

ipcMain.handle("lbank-private:list-accounts", async (event) => {
  assertTrustedTradingSender(event);
  const vault = await readLbankVault();
  return { encryptionAvailable: safeStorage.isEncryptionAvailable(), activeAccountId: vault.activeAccountId, accounts: vault.accounts.map(a => publicAccount(a, vault.activeAccountId)) };
});

ipcMain.handle("lbank-private:save-account", async (event, input) => {
  assertTrustedTradingSender(event);
  if (!input || typeof input.name !== "string" || !input.name.trim() || typeof input.apiKey !== "string" || typeof input.secretKey !== "string") throw new Error("نام حساب، API Key و Secret Key الزامی هستند.");
  const name = input.name.trim().slice(0, 60), apiKey = input.apiKey.trim(), secretKey = input.secretKey.trim();
  if (apiKey.length < 8 || apiKey.length > 256 || secretKey.length < 8 || secretKey.length > 512) throw new Error("طول API Key یا Secret Key معتبر نیست.");
  const vault = await readLbankVault();
  const id = crypto.randomUUID();
  vault.accounts.push({ id, name, apiKey, secretKey, createdAt: new Date().toISOString(), apiVersion: "V2" });
  if (!vault.activeAccountId) vault.activeAccountId = id;
  await writeLbankVault(vault);
  return { account: publicAccount(vault.accounts[vault.accounts.length - 1], vault.activeAccountId), activeAccountId: vault.activeAccountId };
});

ipcMain.handle("lbank-private:set-active-account", async (event, accountId) => {
  assertTrustedTradingSender(event);
  const vault = await readLbankVault();
  if (!vault.accounts.some(a => a.id === accountId)) throw new Error("حساب انتخاب‌شده در مخزن وجود ندارد.");
  vault.activeAccountId = accountId;
  await writeLbankVault(vault);
  return { activeAccountId: accountId, accounts: vault.accounts.map(a => publicAccount(a, accountId)) };
});

ipcMain.handle("lbank-private:delete-account", async (event, accountId) => {
  assertTrustedTradingSender(event);
  const vault = await readLbankVault();
  vault.accounts = vault.accounts.filter(a => a.id !== accountId);
  if (vault.activeAccountId === accountId) vault.activeAccountId = vault.accounts[0]?.id || null;
  await writeLbankVault(vault);
  return { activeAccountId: vault.activeAccountId, accounts: vault.accounts.map(a => publicAccount(a, vault.activeAccountId)) };
});

async function fetchLbankV2Json(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(PRIVATE_LBANK_TIMEOUT_MS) });
  } catch (error) {
    if (error && error.name === "TimeoutError") throw new Error("مهلت اتصال به سرور LBank V2 پس از ۱۲۰ ثانیه پایان یافت.");
    const cause = error && error.cause;
    const code = cause && (cause.code || cause.errno);
    throw new Error("ارتباط امن با سرور LBank V2 برقرار نشد" + (code ? " (" + code + ")" : "") + ": " + String(error && error.message || error));
  }
  const text = await response.text();
  let payload;
  try { payload = JSON.parse(text); } catch { throw new Error("پاسخ سرور LBank JSON معتبر نیست (HTTP " + response.status + ")."); }
  if (!response.ok) throw new Error("سرور LBank پاسخ HTTP " + response.status + " برگرداند.");
  return { payload, headers: response.headers, status: response.status };
}

ipcMain.handle("lbank-private:test-connection", async (event, accountId) => {
  assertTrustedTradingSender(event);
  const vault = await readLbankVault();
  const account = vault.accounts.find(a => a.id === accountId);
  if (!account) throw new Error("حساب موردنظر پیدا نشد.");

  // V2 contract API: obtain exchange milliseconds timestamp first.
  const timePath = "/cfd/openApi/v1/pub/getTime";
  if (!PRIVATE_LBANK_PATHS.has(timePath)) throw new Error("مسیر دریافت زمان در فهرست مجاز نیست.");
  const timeResponse = await fetchLbankV2Json(PRIVATE_LBANK_ORIGIN + timePath);
  const timePayload = timeResponse.payload;
  const responseDate = timeResponse.headers && timeResponse.headers.get("date");
  const headerTimestamp = responseDate ? Date.parse(responseDate) : NaN;
  const bodyTimestamp = Number(timePayload && (timePayload.ts || timePayload.timestamp || timePayload.data && (timePayload.data.timestamp || timePayload.data.ts)));
  // LBank's published getTime response example has an empty data object. Prefer a server timestamp when present,
  // then the HTTP Date header, and finally the local millisecond clock.
  const serverTimestamp = Number.isSafeInteger(bodyTimestamp) && bodyTimestamp > 0
    ? bodyTimestamp
    : Number.isFinite(headerTimestamp) && headerTimestamp > 0 ? headerTimestamp : Date.now();

  // Read-only private account probe documented by LBank contract API.
  const privatePath = "/cfd/openApi/v1/prv/account";
  if (!PRIVATE_LBANK_PATHS.has(privatePath)) throw new Error("مسیر تست خصوصی در فهرست مجاز نیست.");
  const echostr = crypto.randomBytes(20).toString("hex");
  const params = buildV2Parameters({
    apiKey: account.apiKey,
    secretKey: account.secretKey,
    path: privatePath,
    params: { asset: "USDT", productGroup: "SwapU" },
    timestamp: String(serverTimestamp),
    echostr
  });
  const url = buildV2Url(PRIVATE_LBANK_ORIGIN, privatePath, params);
  const privateResponse = await fetchLbankV2Json(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      timestamp: String(serverTimestamp),
      signature_method: "HmacSHA256",
      echostr: echostr
    }
  });
  const payload = privateResponse.payload;
  const success = payload && (payload.success === true || payload.result === true || payload.result === "true" || Number(payload.error_code) === 0);
  if (!success) {
    const code = payload && payload.error_code;
    const message = payload && (payload.msg || payload.message) || "پاسخ احراز هویت موفق نبود.";
    throw new Error("تست API خصوصی LBank V2 ناموفق بود" + (code !== undefined ? " (کد " + code + ")" : "") + ": " + message);
  }
  return {
    success: true,
    apiVersion: "V2",
    product: "Perpetual Futures (SwapU)",
    privateReadPermission: true,
    tradePermission: "not_verified",
    note: "احراز هویت خصوصی V2 و دسترسی خواندن حساب تأیید شد؛ مجوز ثبت سفارش جداگانه باید در پنل LBank بررسی شود. هیچ سفارشی ارسال نشده است."
  };
});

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
