const { app, BrowserWindow, dialog, shell, ipcMain } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const dns = require("node:dns/promises");
const tls = require("node:tls");
const { safeStorage } = require("electron");
const { signGet, classifyTransportError, classifyApiResponse } = require("./lbank-private.cjs");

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


const PRIVATE_LBANK_ORIGIN = "https://openapi.lbank.com";
const TLS_TIMEOUT_MS = 60000;
const HTTP_PROBE_TIMEOUT_MS = 60000;
const PRIVATE_LBANK_TIMEOUT_MS = 60000;
const PRIVATE_LBANK_PATHS = new Set(["/api/v3/position/list"]);
const VAULT_FILE = path.join(app.getPath("userData"), "lbank-accounts.vault");

function assertTrustedTradingSender(event) {
  const senderUrl = event.senderFrame && event.senderFrame.url || "";
  if (!senderUrl.startsWith(`http://${HOST}:${PORT}/`)) {
    throw new Error("درخواست کابین معاملات از مبدأ غیرمجاز رد شد.");
  }
}

async function readLbankVault() {
  if (!fs.existsSync(VAULT_FILE)) return { version: 1, activeAccountId: null, accounts: [] };
  if (!safeStorage.isEncryptionAvailable()) throw new Error("رمزنگاری امن ویندوز در دسترس نیست؛ مخزن کلیدها باز نشد.");
  const encrypted = await fs.promises.readFile(VAULT_FILE);
  const decoded = safeStorage.decryptString(encrypted);
  const vault = JSON.parse(decoded);
  if (!vault || vault.version !== 1 || !Array.isArray(vault.accounts)) throw new Error("ساختار مخزن حساب LBank معتبر نیست.");
  return vault;
}

async function writeLbankVault(vault) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("رمزنگاری امن ویندوز در دسترس نیست؛ کلیدها ذخیره نشدند.");
  await fs.promises.mkdir(path.dirname(VAULT_FILE), { recursive: true });
  const encrypted = safeStorage.encryptString(JSON.stringify(vault));
  const tempFile = VAULT_FILE + ".tmp";
  await fs.promises.writeFile(tempFile, encrypted, { mode: 0o600 });
  await fs.promises.rename(tempFile, VAULT_FILE);
}

function publicAccount(account, activeAccountId) {
  return { id: account.id, name: account.name, apiKeyHint: account.apiKey.slice(0, 4) + "…" + account.apiKey.slice(-4), active: account.id === activeAccountId, signatureMethod: "HmacSHA256" };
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
  vault.accounts.push({ id, name, apiKey, secretKey, createdAt: new Date().toISOString() });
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

async function testLbankDns(host) {
  const started = Date.now();
  const addresses = await dns.lookup(host, { all: true, verbatim: true });
  return { addresses: addresses.map(item => item.address), durationMs: Date.now() - started };
}

function testLbankTls(host) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: true });
    const timer = setTimeout(() => {
      socket.destroy(new Error("TLS handshake timeout"));
    }, TLS_TIMEOUT_MS);
    socket.once("secureConnect", () => {
      clearTimeout(timer);
      const result = { authorized: socket.authorized, protocol: socket.getProtocol(), remoteAddress: socket.remoteAddress, durationMs: Date.now() - started };
      socket.end();
      if (!result.authorized) reject(new Error("TLS certificate was not authorized"));
      else resolve(result);
    });
    socket.once("error", error => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

ipcMain.handle("lbank-private:network-diagnostics", async (event) => {
  assertTrustedTradingSender(event);
  const hosts = ["openapi.lbank.com", "lbkperp.lbank.com"];
  const diagnostics = [];
  for (const host of hosts) {
    try {
      const dnsResult = await testLbankDns(host);
      diagnostics.push({ step: host + " · DNS", status: "pass", detail: "دامنه به IP تبدیل شد.", addresses: dnsResult.addresses, durationMs: dnsResult.durationMs });
    } catch (error) {
      const failure = classifyTransportError(error);
      diagnostics.push({ step: host + " · DNS", status: "fail", detail: failure.detail, code: failure.code || null, category: failure.category });
      continue;
    }
    try {
      const tlsResult = await testLbankTls(host);
      diagnostics.push({ step: host + " · TLS", status: "pass", detail: "TLS و گواهی سرور معتبر است.", protocol: tlsResult.protocol, remoteAddress: tlsResult.remoteAddress, durationMs: tlsResult.durationMs, timeoutMs: TLS_TIMEOUT_MS });
    } catch (error) {
      const failure = classifyTransportError(error);
      diagnostics.push({ step: host + " · TLS", status: "fail", detail: failure.detail, code: failure.code || null, category: failure.category, timeoutMs: TLS_TIMEOUT_MS });
      continue;
    }
    const started = Date.now();
    try {
      const response = await fetch("https://" + host + "/", { method: "GET", signal: AbortSignal.timeout(HTTP_PROBE_TIMEOUT_MS), redirect: "follow" });
      diagnostics.push({ step: host + " · HTTP", status: "pass", detail: "دریافت پاسخ HTTP موفق بود؛ حتی پاسخ 404 نیز نشان می‌دهد اتصال تا لایه HTTP برقرار شده است.", httpStatus: response.status, durationMs: Date.now() - started, timeoutMs: HTTP_PROBE_TIMEOUT_MS });
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      const failure = classifyTransportError(error);
      diagnostics.push({ step: host + " · HTTP", status: "fail", detail: failure.detail, code: failure.code || null, category: failure.category, durationMs: Date.now() - started, timeoutMs: HTTP_PROBE_TIMEOUT_MS });
    }
  }
  const failed = diagnostics.filter(item => item.status === "fail");
  return {
    success: failed.length === 0,
    category: failed.length ? failed[0].category || "network" : "network_ok",
    summary: failed.length ? failed.length + " مرحله شبکه ناموفق بود." : "DNS و TLS و دریافت پاسخ HTTP برای هر دو دامنه موفق بود.",
    diagnostics
  };
});

ipcMain.handle("lbank-private:test-connection", async (event, accountId) => {
  assertTrustedTradingSender(event);
  const vault = await readLbankVault();
  const account = vault.accounts.find(a => a.id === accountId);
  if (!account) throw new Error("حساب موردنظر پیدا نشد.");

  const host = new URL(PRIVATE_LBANK_ORIGIN).hostname;
  const diagnostics = [];
  const add = (step, status, detail, extra = {}) => diagnostics.push({ step, status, detail, ...extra });

  try {
    const dnsResult = await testLbankDns(host);
    add("DNS", "pass", "دامنه به IP تبدیل شد.", { addresses: dnsResult.addresses, durationMs: dnsResult.durationMs });
  } catch (error) {
    const failure = classifyTransportError(error);
    add("DNS", "fail", failure.detail, { code: failure.code || null, category: failure.category });
    return { success: false, category: failure.category, summary: failure.detail, host, diagnostics };
  }

  try {
    const tlsResult = await testLbankTls(host);
    add("TLS", "pass", "اتصال TLS و اعتبار گواهی سرور تأیید شد.", { protocol: tlsResult.protocol, remoteAddress: tlsResult.remoteAddress, durationMs: tlsResult.durationMs, timeoutMs: TLS_TIMEOUT_MS });
  } catch (error) {
    const failure = classifyTransportError(error);
    add("TLS", "fail", failure.detail, { code: failure.code || null, category: failure.category, timeoutMs: TLS_TIMEOUT_MS });
    return { success: false, category: failure.category, summary: failure.detail, host, diagnostics };
  }

  const pathName = "/api/v3/position/list";
  if (!PRIVATE_LBANK_PATHS.has(pathName)) {
    add("API", "fail", "مسیر تست API خصوصی در فهرست مجاز نیست.");
    return { success: false, category: "configuration", summary: "پیکربندی مسیر API نامعتبر است.", host, diagnostics };
  }

  const query = "category=linear&limit=1&symbol=BTCUSDT";
  const timestamp = (BigInt(Date.now()) * 1000000n + (process.hrtime.bigint() % 1000000n)).toString();
  const nonce = crypto.randomBytes(16).toString("hex");
  let headers;
  try {
    headers = signGet({ apiKey: account.apiKey, secretKey: account.secretKey, path: pathName, query, timestamp, nonce });
    add("امضای درخواست", "pass", "ساخت امضای HMAC-SHA256 در برنامه انجام شد.");
  } catch (error) {
    add("امضای درخواست", "fail", "ساخت امضای درخواست در خود برنامه ناموفق بود.", { detailCode: error.code || null });
    return { success: false, category: "signature_local", summary: "خطا هنگام ساخت امضای محلی درخواست.", host, diagnostics };
  }

  const apiStarted = Date.now();
  let response;
  try {
    response = await fetch(PRIVATE_LBANK_ORIGIN + pathName + "?" + query, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(PRIVATE_LBANK_TIMEOUT_MS)
    });
  } catch (error) {
    const failure = classifyTransportError(error);
    add("پاسخ API خصوصی", "fail", failure.detail, { code: failure.code || null, category: failure.category, durationMs: Date.now() - apiStarted, timeoutMs: PRIVATE_LBANK_TIMEOUT_MS });
    return { success: false, category: failure.category, summary: failure.detail, host, diagnostics };
  }

  const responseText = await response.text();
  let payload = null;
  try { payload = JSON.parse(responseText); } catch {}
  const apiCode = payload && payload.code;
  const apiMessage = payload && (payload.message || payload.msg) || "";
  const classified = classifyApiResponse({ httpStatus: response.status, apiCode, message: apiMessage });
  if (!response.ok || !payload || apiCode !== 200) {
    const detail = [classified.detail, "HTTP " + response.status, apiCode !== undefined ? "کد LBank " + apiCode : "", apiMessage ? "پیام: " + String(apiMessage).slice(0, 240) : ""].filter(Boolean).join(" · ");
    add("پاسخ API خصوصی", "fail", detail, { httpStatus: response.status, apiCode: apiCode ?? null, category: classified.category, durationMs: Date.now() - apiStarted });
    return { success: false, category: classified.category, summary: detail, host, diagnostics };
  }

  const data = payload.data || {};
  const positions = Array.isArray(data.perpetualPositions) ? data.perpetualPositions : [];
  const first = positions[0] || null;
  add("پاسخ API خصوصی", "pass", "LBank درخواست امضاشده را پذیرفت و پاسخ موفق برگرداند.", { httpStatus: response.status, apiCode, durationMs: Date.now() - apiStarted });
  return {
    success: true,
    apiVersion: "V3",
    product: "linear perpetual",
    privateReadPermission: true,
    tradePermission: "not_verified",
    positionCount: positions.length,
    positionMode: first && Number.isInteger(Number(first.positionMode)) ? Number(first.positionMode) : null,
    marginMode: first && ["CROSS", "ISOLATED"].includes(first.accountMode) ? first.accountMode : null,
    host,
    diagnostics,
    note: "دسترسی خواندن API خصوصی تأیید شد؛ مجوز معامله از طریق درخواست بدون سفارش قابل اثبات نیست و باید در پنل API صرافی بررسی شود."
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
