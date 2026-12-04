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
  let page;
  try {
    page = await browser.newPage();
    page.on("console", message => {
      if (message.type() === "error") console.error("Browser console:", message.text());
    });
    page.on("pageerror", error => console.error("Browser page error:", error.message));
    await page.goto("http://127.0.0.1:4173/lbank-probe.html", { waitUntil: "load" });
    const result = await page.evaluate(async () => {
      const symbols = await window.LBankFeed.getLinearUsdtSymbols();
      const initialQuotes = await window.LBankFeed.fetchAll({ pairs: symbols, timeoutMs: 20000 });
      const deadline = Date.now() + 15000;
      let diagnostics = window.LBankFeed.getDiagnostics();
      while (Date.now() < deadline) {
        diagnostics = window.LBankFeed.getDiagnostics();
        const tickers = Object.keys(diagnostics.tickerCounts);
        if (tickers.includes("GOLDUSDT") && tickers.length > 1) break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      diagnostics = window.LBankFeed.getDiagnostics();
      const tickerSymbols = Object.keys(diagnostics.tickerCounts);
      const quotes = await window.LBankFeed.fetchAll({ pairs: symbols });
      return {
        activeSymbolCount: symbols.length,
        subscribedSymbolCount: diagnostics.subscribedPairs.length,
        subscriptionMessageCount: diagnostics.subscriptionMessagesSent,
        subscriptionTopicCount: diagnostics.subscriptionTopicsSent,
        subscriptionAckCount: diagnostics.subscriptionAckCount,
        subscriptionErrorCount: diagnostics.subscriptionErrorCount,
        tickerSymbols,
        tickerSymbolCount: tickerSymbols.length,
        missingPriceCount: symbols.length - tickerSymbols.filter(symbol => symbols.includes(symbol)).length,
        missingPriceSample: symbols.filter(symbol => !tickerSymbols.includes(symbol)).slice(0, 20),
        initialQuoteCount: initialQuotes.length,
        currentQuoteCount: quotes.length,
        goldQuote: quotes.find(item => item.symbol === "GOLDUSDT") || null,
        websocket: window.LBankFeed.websocketUrl
      };
    });

    console.log("LBank one-request full-perpetual browser report:\n" + JSON.stringify(result, null, 2));
    if (result.activeSymbolCount <= 2 ||
        result.subscribedSymbolCount !== result.activeSymbolCount ||
        result.subscriptionMessageCount !== 1 ||
        result.subscriptionTopicCount !== 1 ||
        result.subscriptionAckCount !== 1 ||
        result.subscriptionErrorCount !== 0 ||
        result.tickerSymbolCount <= 1 ||
        !result.tickerSymbols.includes("GOLDUSDT") ||
        !result.goldQuote || !(Number(result.goldQuote.price) > 0)) {
      throw new Error("LBank did not accept one subscription for the complete perpetual symbol list or did not stream multiple symbols: " +
        JSON.stringify(result));
    }
    console.log("PASS: one WebSocket subscription requested every active USDT perpetual symbol; LBank acknowledged it and streamed multiple real ticker symbols.");
    await page.evaluate(() => window.LBankFeed.close());
  } catch (error) {
    try {
      const diagnostics = await page.evaluate(() => window.LBankFeed &&
        window.LBankFeed.getDiagnostics ? window.LBankFeed.getDiagnostics() : null);
      console.error("LBank diagnostics at failure: " + JSON.stringify(diagnostics));
    } catch (_) {}
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error("FAIL: Direct LBank one-request browser test failed: " +
    (error && error.stack || error));
  server.close();
  process.exitCode = 1;
});
