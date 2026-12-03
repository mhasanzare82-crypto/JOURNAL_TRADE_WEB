import http from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const html = await readFile(new URL("./index.html", import.meta.url));
const proxyUrl = process.env.LBANK_PROXY_URL;
if (!proxyUrl) throw new Error("Set repository variable LBANK_PROXY_URL to the deployed Cloudflare Worker URL.");
const server = http.createServer((request, response) => {
  if (request.url !== "/") {
    response.writeHead(404).end("Not found");
    return;
  }
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(html);
});

await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(4173, "127.0.0.1", resolve);
});

let browser;
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  page.on("console", message => {
    if (message.type() === "error") console.error("Browser console:", message.text());
  });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });

  const result = await page.evaluate(async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch(proxyUrl.replace(/\\/+$/, "") + "/api/v3/market/tickers-full", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ category: "linear" }),
        signal: controller.signal
      });
      const raw = await response.text();
      let json;
      try { json = JSON.parse(raw); }
      catch { return { ok: false, stage: "json", status: response.status, detail: raw.slice(0, 240) }; }
      const rows = Array.isArray(json?.data?.list) ? json.data.list : [];
      const valid = rows.filter(row =>
        typeof row?.s === "string" &&
        row.s.toUpperCase().endsWith("USDT") &&
        Number(row?.c) > 0
      );
      return {
        ok: response.ok && Number(json?.code) === 200 && valid.length > 0,
        stage: "api",
        status: response.status,
        apiCode: json?.code,
        rowCount: rows.length,
        validUsdtCount: valid.length,
        sample: valid.slice(0, 3).map(row => ({ symbol: row.s, last: row.c, mark: row.m, timestamp: row.t }))
      };
    } catch (error) {
      return {
        ok: false,
        stage: "browser-fetch",
        name: error?.name || "Error",
        detail: error?.message || String(error)
      };
    } finally {
      clearTimeout(timeout);
    }
  });

  console.log("LBank browser-origin test:", JSON.stringify(result, null, 2));
  if (!result.ok) {
    throw new Error(
      result.stage === "browser-fetch"
        ? "Browser-origin request failed (likely CORS, network, or TLS)."
        : "LBank returned an unsuccessful HTTP/API response or no valid USDT futures prices."
    );
  }
  console.log("PASS: Chromium fetched live LBank futures tickers from a web-page origin.");
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
