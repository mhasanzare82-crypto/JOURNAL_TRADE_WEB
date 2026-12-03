const fs = require("node:fs");
const { chromium } = require("playwright");

const API = "https://openapi.lbank.com/api/v3/market/tickers-full";
const results = [];
const add = (stage, ok, detail, extra = {}) => results.push({ stage, ok, detail, ...extra });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  let browser;
  try {
    const local = await fetch("http://127.0.0.1:4173/");
    add("1. بارگذاری برنامه", local.ok, "صفحه برنامه با HTTP " + local.status + " دریافت شد.");
  } catch (e) {
    add("1. بارگذاری برنامه", false, e.message);
  }

  try {
    const response = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json", "ex-timestamp": String(BigInt(Date.now()) * 1000000n) },
      body: JSON.stringify({ category: "linear" }),
      signal: AbortSignal.timeout(15000)
    });
    const raw = await response.text();
    let json;
    try { json = JSON.parse(raw); } catch {}
    const ok = response.ok && !!json;
    add("2. دسترسی مستقیم سرور به LBank (بدون محدودیت CORS)", ok,
      "HTTP " + response.status + "؛ بدنه " + raw.length + " نویسه؛ " +
      (json ? "JSON معتبر" : "JSON نامعتبر") + "؛ نمونه: " + raw.slice(0, 500),
      { httpStatus: response.status, bodySample: raw.slice(0, 1000), apiCode: json?.code ?? null });
  } catch (e) {
    add("2. دسترسی مستقیم سرور به LBank (بدون محدودیت CORS)", false,
      (e.name || "Error") + ": " + e.message);
  }

  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const network = [];
    page.on("request", req => {
      if (req.url().includes("lbank.com")) network.push({ type: "request", method: req.method(), url: req.url(), headers: req.headers() });
    });
    page.on("requestfailed", req => {
      if (req.url().includes("lbank.com")) network.push({
        type: "requestfailed", method: req.method(), url: req.url(),
        error: req.failure()?.errorText || "unknown"
      });
    });
    page.on("response", async res => {
      if (res.url().includes("lbank.com")) {
        let headers = {};
        try { headers = await res.allHeaders(); } catch {}
        network.push({
          type: "response", status: res.status(), url: res.url(),
          allowOrigin: headers["access-control-allow-origin"] || null,
          allowMethods: headers["access-control-allow-methods"] || null,
          allowHeaders: headers["access-control-allow-headers"] || null
        });
      }
    });

    const pageResponse = await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
    add("3. اجرای برنامه در Chromium", !!pageResponse && pageResponse.status() === 200,
      "صفحه در مرورگر واقعی Chromium با HTTP " + (pageResponse?.status() ?? "بدون پاسخ") + " باز شد.");

    const parser = await page.evaluate(() => {
      const rows = lbankList({ code: 200, data: { list: [{ s: "TESTUSDT", c: "123.45", m: "123.40" }] } });
      return { count: rows.length, symbol: rows[0]?.s, price: Number(rows[0]?.c) };
    });
    const parserOk = parser.count === 1 && parser.symbol === "TESTUSDT" && parser.price === 123.45;
    add("4. پردازش داخلی پاسخ آزمایشی", parserOk,
      "خروجی تابع برنامه: " + JSON.stringify(parser));

    let browserFetch;
    try {
      browserFetch = await page.evaluate(async url => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const res = await fetch(url, {
            method: "POST", mode: "cors", cache: "no-store",
            headers: { "Content-Type": "application/json", "Accept": "application/json", "ex-timestamp": String(BigInt(Date.now()) * 1000000n) },
            body: JSON.stringify({ category: "linear" }), signal: controller.signal
          });
          const body = await res.text();
          let json = null, parseError = null;
          try { json = JSON.parse(body); } catch (e) { parseError = e.message; }
          return { fetchOk: true, status: res.status, statusText: res.statusText,
            bodyLength: body.length, bodySample: body.slice(0, 1000), json, parseError };
        } finally { clearTimeout(timer); }
      }, API);
      add("5. درخواست واقعی از داخل مرورگر (CORS)", browserFetch.fetchOk,
        "fetch در Chromium " + (browserFetch.fetchOk ? "پاسخ گرفت" : "ناموفق شد") +
        "؛ HTTP " + (browserFetch.status ?? "ندارد") +
        "؛ " + (browserFetch.bodyLength ?? 0) + " نویسه؛ " +
        (browserFetch.parseError || "بدون خطای تبدیل JSON") +
        "؛ نمونه: " + (browserFetch.bodySample || ""),
        { httpStatus: browserFetch.status ?? null, apiCode: browserFetch.json?.code ?? null });
    } catch (e) {
      add("5. درخواست واقعی از داخل مرورگر (CORS)", false,
        (e.name || "Error") + ": " + e.message +
        "؛ جزئیات preflight/درخواست در گزارش شبکه ثبت شده است.");
    }

    let preflightResult = null;
    try {
      const preflightResponse = await fetch(API, {
        method: "OPTIONS",
        headers: {
          "Origin": "http://127.0.0.1:4173",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type,ex-timestamp"
        },
        signal: AbortSignal.timeout(10000)
      });
      const h = Object.fromEntries(preflightResponse.headers.entries());
      preflightResult = {
        status: preflightResponse.status,
        allowOrigin: h["access-control-allow-origin"] || null,
        allowMethods: h["access-control-allow-methods"] || null,
        allowHeaders: h["access-control-allow-headers"] || null,
        body: (await preflightResponse.text()).slice(0, 500)
      };
    } catch (e) {
      preflightResult = { error: (e.name || "Error") + ": " + e.message };
    }
    const preflightOk = !!preflightResult && !preflightResult.error &&
      (preflightResult.allowOrigin === "*" || preflightResult.allowOrigin === "http://127.0.0.1:4173") &&
      String(preflightResult.allowMethods || "").toUpperCase().includes("POST") &&
      String(preflightResult.allowHeaders || "").toLowerCase().includes("ex-timestamp");
    add("6. بررسی مستقل پاسخ OPTIONS و مجوز CORS", preflightOk,
      "پاسخ پیش‌درخواست: " + JSON.stringify(preflightResult) +
      "؛ رویدادهای مرورگر: " + JSON.stringify(network).slice(0, 1800),
      { preflight: preflightResult, network });

    if (browserFetch?.fetchOk && browserFetch.json) {
      const json = browserFetch.json;
      const codeOk = Number(json.code) === 200;
      add("7. کد پاسخ داخلی LBank", codeOk,
        "API code=" + String(json.code) + "؛ message=" + String(json.message || json.msg || ""));
      const rows = await page.evaluate(data => lbankList(data).map(row => {
        const symbol = String(row.s ?? row.symbol ?? "").trim().toUpperCase();
        const last = Number(row.c ?? row.lastPrice);
        const mark = Number(row.m ?? row.markPrice);
        return { symbol, price: last > 0 ? last : mark };
      }).filter(x => x.symbol && Number.isFinite(x.price) && x.price > 0), json);
      add("8. استخراج نمادها و قیمت‌ها", rows.length > 0,
        "تعداد قیمت معتبر استخراج‌شده: " + rows.length + "؛ نمونه: " + JSON.stringify(rows.slice(0, 8)),
        { validQuoteCount: rows.length, quoteSamples: rows.slice(0, 8) });
    } else {
      add("7. کد پاسخ داخلی LBank", false, "به دلیل شکست مرحله مرورگر، پاسخ JSON در دسترس نبود.");
      add("8. استخراج نمادها و قیمت‌ها", false, "به دلیل شکست مراحل قبل، امکان استخراج قیمت وجود نداشت.");
    }

    // Verify that the diagnostic control is wired to the same live browser request.
    await page.locator('#nav button[data-page="marketPrices"]').click();
    const button = page.locator("#runMarketDiagnostics");
    const hasButton = await button.count();
    add("9. وجود دکمه عیب‌یابی در رابط", hasButton === 1,
      hasButton === 1 ? "دکمه شروع آزمایش در صفحه وجود دارد." : "دکمه عیب‌یابی پیدا نشد.");
    if (hasButton === 1) {
      await button.click();
      await page.waitForFunction(() => {
        const el = document.querySelector("#marketDiagnostics");
        return el && !el.textContent.includes("در حال بررسی");
      }, null, { timeout: 22000 }).catch(() => {});
      const uiText = await page.locator("#marketDiagnostics").innerText().catch(() => "");
      add("10. اجرای دکمه عیب‌یابی و نمایش نتیجه", uiText.length > 20 && !uiText.includes("در حال بررسی"),
        uiText.slice(0, 4500));
    }
  } catch (e) {
    add("3 تا 10. اجرای مرورگر", false, (e.name || "Error") + ": " + e.message);
  } finally {
    if (browser) await browser.close();
  }

  const report = {
    createdAt: new Date().toISOString(),
    testedUrl: "http://127.0.0.1:4173/",
    apiUrl: API,
    note: "Browser test runs the branch web/index.html from a local HTTP origin and includes documented ex-timestamp. The origin is not the deployed GitHub Pages domain.",
    results
  };
  fs.mkdirSync("test-results", { recursive: true });
  fs.writeFileSync("test-results/lbank-browser-diagnostics.json", JSON.stringify(report, null, 2));
  for (const r of results) console.log((r.ok ? "PASS " : "FAIL ") + r.stage + " — " + r.detail);
  const failed = results.filter(r => !r.ok);
  console.log("\nSummary: " + (results.length - failed.length) + "/" + results.length + " stages passed.");
  if (failed.length) process.exitCode = 1;
}

main().catch(e => { console.error(e); process.exitCode = 1; });