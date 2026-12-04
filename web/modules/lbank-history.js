const DB_NAME = "journalTradeLBankHistory";
const DB_VERSION = 1;
const STORE_NAME = "candles";
const PROXY_PATH = "/api/lbank";
const KLINE_PATH = "/api/v3/market/kline";
const MINUTE_MS = 60_000;
const PAGE_LIMIT = 1000;
const RATE_DELAY_MS = 150;
const PROGRESS_KEY = "journalTrade.lbankHistory.progress.v1";

export function normalizeKlineRows(payload) {
  const rows = payload?.data?.list || payload?.data || payload?.list || [];
  if (!Array.isArray(rows)) throw new Error("ساختار پاسخ کندل‌های LBank معتبر نیست.");
  return rows.map(row => {
    const timestamp = Number(row?.timestamp ?? row?.t);
    const open = String(row?.open ?? row?.o ?? "");
    const high = String(row?.high ?? row?.h ?? "");
    const low = String(row?.low ?? row?.l ?? "");
    const close = String(row?.close ?? row?.c ?? "");
    const qty = String(row?.qty ?? row?.volume ?? row?.v ?? "");
    const amount = String(row?.amount ?? row?.turnover ?? "");
    if (!Number.isFinite(timestamp) || timestamp <= 0 ||
        ![open, high, low, close].every(value => value !== "" && Number.isFinite(Number(value)))) return null;
    return { timestamp, open, high, low, close, qty, amount };
  }).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp);
}

export function buildKlineWindows(startMs, endMs) {
  const start = Math.floor(Number(startMs) / MINUTE_MS) * MINUTE_MS;
  const end = Math.floor(Number(endMs) / MINUTE_MS) * MINUTE_MS;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
    throw new Error("محدوده زمانی معتبر نیست.");
  }
  const windows = [];
  for (let cursor = start; cursor <= end;) {
    const windowEnd = Math.min(end, cursor + (PAGE_LIMIT - 1) * MINUTE_MS);
    windows.push({ startTime: cursor, endTime: windowEnd,
      limit: Math.floor((windowEnd - cursor) / MINUTE_MS) + 1 });
    cursor = windowEnd + MINUTE_MS;
  }
  return windows;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in globalThis)) {
      reject(new Error("مرورگر از IndexedDB پشتیبانی نمی‌کند."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "timestamp" });
        store.createIndex("timestamp", "timestamp", { unique: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("باز کردن پایگاه داده ناموفق بود."));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("ذخیره‌سازی کندل‌ها ناموفق بود."));
    tx.onabort = () => reject(tx.error || new Error("تراکنش ذخیره‌سازی متوقف شد."));
  });
}

function readProgress() {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null"); }
  catch { return null; }
}
function writeProgress(value) {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(value)); } catch {}
}
function localDateValue(timestamp) { const date = new Date(timestamp); return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0"); }
function formatDate(timestamp) {
  return new Date(timestamp).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "medium" });
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
}

export function createLbankHistory({ $ }) {
  let db = null;
  let running = false;
  let pauseRequested = false;
  let stopRequested = false;
  let progress = readProgress();

  const el = id => $(id);
  const setText = (id, value) => { if (el(id)) el(id).textContent = value; };
  const proxyUrl = () => String(window.JOURNAL_LBANK_PROXY_URL || "").trim().replace(/\/+$/, "");

  async function ensureDb() {
    if (!db) db = await openDatabase();
    return db;
  }

  async function saveRows(rows) {
    if (!rows.length) return;
    const database = await ensureDb();
    const tx = database.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    rows.forEach(row => store.put(row));
    await transactionDone(tx);
  }

  async function getCount() {
    const database = await ensureDb();
    return new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function getLatest(limit = 50) {
    const database = await ensureDb();
    return new Promise((resolve, reject) => {
      const rows = [];
      const request = database.transaction(STORE_NAME, "readonly")
        .objectStore(STORE_NAME).openCursor(null, "prev");
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor || rows.length >= limit) { resolve(rows); return; }
        rows.push(cursor.value);
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async function requestWindow(windowRange) {
    const base = proxyUrl();
    if (!base) {
      throw new Error("واسط دریافت LBank تنظیم نشده است. ابتدا Cloudflare Worker را منتشر و متغیر LBANK_PROXY_URL را در GitHub تنظیم کنید.");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      const response = await fetch(base + PROXY_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: KLINE_PATH,
          params: {
            category: "linear", symbol: "GOLDUSDT", interval: "1m", type: "mark",
            startTime: windowRange.startTime, endTime: windowRange.endTime,
            limit: windowRange.limit
          }
        }),
        signal: controller.signal
      });
      const payload = await response.json();
      if (!response.ok || Number(payload?.code) !== 200) {
        throw new Error(payload?.message || ("پاسخ ناموفق سرور: " + response.status));
      }
      return normalizeKlineRows(payload);
    } finally {
      clearTimeout(timer);
    }
  }

  function renderProgress() {
    const p = progress;
    if (!p) {
      setText("lbankHistoryStatus", "هنوز درخواستی ثبت نشده است.");
      setText("lbankHistoryProgress", "۰٪");
      return;
    }
    const total = Math.max(1, Math.ceil((p.endMs - p.startMs) / MINUTE_MS) + 1);
    const done = Math.max(0, Math.min(total, Math.floor((p.nextStartMs - p.startMs) / MINUTE_MS)));
    const percent = p.status === "completed" ? 100 : Math.min(100, done / total * 100);
    setText("lbankHistoryStatus", p.status === "completed" ? "دریافت تاریخچه به پایان رسید." :
      p.status === "paused" ? "دریافت مکث شده و امکان ادامه وجود دارد." :
      p.status === "stopped" ? "دریافت متوقف شد؛ امکان ادامه وجود دارد." :
      p.status === "error" ? "خطا در دریافت: " + (p.error || "خطای نامشخص") :
      p.status === "running" ? "دریافت در حال انجام است…" : "آماده دریافت.");
    setText("lbankHistoryProgress", percent.toFixed(1) + "٪");
    if (el("lbankHistoryProgressBar")) el("lbankHistoryProgressBar").style.width = percent + "%";
    setText("lbankHistoryDownloaded", Number(p.downloaded || 0).toLocaleString("fa-IR"));
    setText("lbankHistoryRange", formatDate(p.startMs) + " تا " + formatDate(p.endMs));
    if (el("lbankHistoryStart")) el("lbankHistoryStart").value = localDateValue(p.startMs);
    if (el("lbankHistoryEnd")) el("lbankHistoryEnd").value = localDateValue(p.endMs);
  }

  async function renderTable() {
    const host = el("lbankHistoryTable");
    if (!host) return;
    const rows = await getLatest(50);
    if (!rows.length) {
      host.innerHTML = '<div class="empty muted">هنوز داده کندلی ذخیره نشده است.</div>';
      return;
    }
    const body = rows.map(row => "<tr><td dir=\"ltr\">" + escapeHtml(formatDate(row.timestamp)) +
      "</td><td dir=\"ltr\">" + escapeHtml(row.open) + "</td><td dir=\"ltr\">" + escapeHtml(row.high) +
      "</td><td dir=\"ltr\">" + escapeHtml(row.low) + "</td><td dir=\"ltr\">" + escapeHtml(row.close) +
      "</td><td dir=\"ltr\">" + escapeHtml(row.qty) + "</td><td dir=\"ltr\">" + escapeHtml(row.amount) + "</td></tr>").join("");
    host.innerHTML = '<div class="table-wrap"><table><thead><tr><th>زمان</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th><th>Amount</th></tr></thead><tbody>' +
      body + '</tbody></table></div><p class="muted small">نمایش ۵۰ کندل آخر از ' +
      (await getCount()).toLocaleString("fa-IR") + ' کندل ذخیره‌شده</p>';
  }

  async function refreshSummary() {
    try {
      const count = await getCount();
      setText("lbankHistoryTotal", count.toLocaleString("fa-IR"));
      renderProgress();
      await renderTable();
    } catch (error) {
      setText("lbankHistoryStatus", error.message);
    }
  }

  async function runDownload() {
    if (running) return;
    const startValue = el("lbankHistoryStart")?.value;
    const endValue = el("lbankHistoryEnd")?.value;
    if (!startValue || !endValue) {
      setText("lbankHistoryStatus", "تاریخ شروع و پایان را انتخاب کنید.");
      return;
    }
    const startMs = Math.floor(new Date(startValue + "T00:00:00").getTime() / MINUTE_MS) * MINUTE_MS;
    const endMs = Math.floor(new Date(endValue + "T23:59:00").getTime() / MINUTE_MS) * MINUTE_MS;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) {
      setText("lbankHistoryStatus", "محدوده تاریخ معتبر نیست.");
      return;
    }
    const canResume = progress && progress.startMs === startMs && progress.endMs === endMs &&
      ["paused", "stopped", "error", "running"].includes(progress.status);
    progress = canResume ? progress : {
      startMs, endMs, nextStartMs: startMs, downloaded: 0, status: "running", error: ""
    };
    progress.status = "running";
    progress.error = "";
    writeProgress(progress);
    running = true;
    pauseRequested = false;
    stopRequested = false;
    toggleButtons();
    renderProgress();
    try {
      while (progress.nextStartMs <= progress.endMs) {
        if (pauseRequested || stopRequested) break;
        const windowStart = progress.nextStartMs;
        const windowEnd = Math.min(progress.endMs, windowStart + (PAGE_LIMIT - 1) * MINUTE_MS);
        const limit = Math.floor((windowEnd - windowStart) / MINUTE_MS) + 1;
        const rows = await requestWindow({ startTime: windowStart, endTime: windowEnd, limit });
        const countBefore = await getCount();
        await saveRows(rows);
        const countAfter = await getCount();
        progress.downloaded += Math.max(0, countAfter - countBefore);
        progress.nextStartMs = windowEnd + MINUTE_MS;
        progress.lastBatchAt = Date.now();
        writeProgress(progress);
        renderProgress();
        await refreshSummary();
        if (progress.nextStartMs <= progress.endMs) {
          await new Promise(resolve => setTimeout(resolve, RATE_DELAY_MS));
        }
      }
      progress.status = pauseRequested ? "paused" : stopRequested ? "stopped" : "completed";
      writeProgress(progress);
    } catch (error) {
      progress.status = "error";
      progress.error = error?.name === "AbortError" ? "مهلت پاسخ LBank به پایان رسید." : error.message;
      writeProgress(progress);
    } finally {
      running = false;
      toggleButtons();
      renderProgress();
      await refreshSummary();
    }
  }

  function toggleButtons() {
    if (el("lbankHistoryStartButton")) el("lbankHistoryStartButton").disabled = running;
    if (el("lbankHistoryPauseButton")) el("lbankHistoryPauseButton").disabled = !running;
    if (el("lbankHistoryStopButton")) el("lbankHistoryStopButton").disabled = !running;
  }

  async function exportCsv() {
    const database = await ensureDb();
    const chunks = ["timestamp,datetime,open,high,low,close,volume,amount\n"];
    await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { resolve(); return; }
        const row = cursor.value;
        chunks.push([row.timestamp, new Date(row.timestamp).toISOString(), row.open, row.high,
          row.low, row.close, row.qty, row.amount].map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(",") + "\n");
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
    const blob = new Blob(chunks, { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "LBank_GOLDUSDT_1m_history.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function init() {
    const today = new Date();
    const end = localDateValue(today.getTime());
    const startDate = new Date(today.getTime());
    startDate.setFullYear(startDate.getFullYear() - 1);
    if (el("lbankHistoryStart") && !el("lbankHistoryStart").value) {
      el("lbankHistoryStart").value = localDateValue(startDate.getTime());
    }
    if (el("lbankHistoryEnd") && !el("lbankHistoryEnd").value) el("lbankHistoryEnd").value = end;
    try {
      await ensureDb();
      if (globalThis.navigator?.storage?.persist) {
        try { await globalThis.navigator.storage.persist(); } catch {}
      }
      await refreshSummary();
    }
    catch (error) { setText("lbankHistoryStatus", error.message); }
    toggleButtons();
  }

  function bind() {
    el("lbankHistoryStartButton")?.addEventListener("click", runDownload);
    el("lbankHistoryPauseButton")?.addEventListener("click", () => { pauseRequested = true; });
    el("lbankHistoryStopButton")?.addEventListener("click", () => { stopRequested = true; });
    el("lbankHistoryExportButton")?.addEventListener("click", () => exportCsv().catch(error => setText("lbankHistoryStatus", error.message)));
    el("lbankHistoryRefreshButton")?.addEventListener("click", () => refreshSummary().catch(error => setText("lbankHistoryStatus", error.message)));
    el("journalSubnav")?.addEventListener("click", event => {
      if (event.target.closest("[data-journal-tab='lbankHistory']")) refreshSummary();
    });
  }

  return { init, bind, refreshSummary };
}
