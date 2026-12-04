const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve("web");
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  const file = path.resolve(root, "." + pathname);
  if (!file.startsWith(root + path.sep) && file !== root) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404).end("Not found");
      return;
    }
    const type = file.endsWith(".js") ? "text/javascript; charset=utf-8" :
      file.endsWith(".json") ? "application/json; charset=utf-8" : "text/html; charset=utf-8";
    response.writeHead(200, { "Content-Type": type });
    response.end(data);
  });
});

async function main() {
  await new Promise(resolve => server.listen(4173, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on("console", message => {
      if (message.type() === "error") console.error("Browser console:", message.text());
    });
    page.on("pageerror", error => console.error("Browser page error:", error.message));
    await page.goto("http://127.0.0.1:4173/lbank-probe.html", { waitUntil: "load" });
    const result = await page.evaluate(async () => {
      window.LBankFeed.resetDiagnostics();
      const contracts = await window.LBankFeed.fetchLinearUsdtSymbols({ timeoutMs: 20000 });
      const symbolDiagnostics = window.LBankFeed.getDiagnostics();
      const quotes = await window.LBankFeed.fetchAll({ timeoutMs: 20000 });
      const diagnostics = window.LBankFeed.getDiagnostics();
      return {
        symbolListRequestCount: symbolDiagnostics.symbolListRequestsSent,
        symbolListEndpoint: symbolDiagnostics.symbolListEndpoint,
        contractCount: contracts.length,
        hasGoldContract: contracts.includes("GOLDUSDT"),
        tickerRequestCount: diagnostics.requestsSent,
        tickerEndpoint: diagnostics.endpoint,
        category: diagnostics.category,
        responseTickerCount: diagnostics.responseTickerCount,
        acceptedQuoteCount: diagnostics.acceptedQuoteCount,
        goldQuote: quotes.find(item => item.symbol === "GOLDUSDT") || null,
        sampleSymbols: quotes.slice(0, 12).map(item => item.symbol)
      };
    });
    console.log("LBank full perpetual tickers browser report:\n" + JSON.stringify(result, null, 2));
    if (result.symbolListRequestCount !== 1 ||
        result.symbolListEndpoint !== "/api/v3/market/symbols" ||
        result.contractCount <= 2 || !result.hasGoldContract ||
        result.tickerRequestCount !== 1 ||
        result.tickerEndpoint !== "/api/v3/market/tickers-full" ||
        result.category !== "linear" ||
        result.responseTickerCount <= 2 ||
        result.acceptedQuoteCount <= 2 ||
        !result.goldQuote || !(Number(result.goldQuote.price) > 0)) {
      throw new Error("The direct LBank all-linear-tickers request did not return multiple valid USDT perpetual prices: " +
        JSON.stringify(result));
    }
    console.log("PASS: real browser completed both the contracts request and the all-linear-tickers request.");
  } catch (error) {
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error("FAIL: Direct LBank full-tickers browser test failed: " +
    (error && error.stack || error));
  server.close();
  process.exitCode = 1;
});
