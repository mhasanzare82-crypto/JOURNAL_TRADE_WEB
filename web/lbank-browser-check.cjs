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
    const type = file.endsWith(".js") ? "text/javascript" : "text/html";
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
    await page.goto("http://127.0.0.1:4173/lbank-probe.html");
    const result = await page.evaluate(async () => {
      const symbols = await window.LBankFeed.getLinearUsdtSymbols();
      await window.LBankFeed.fetchAll({ pairs: symbols, timeoutMs: 30000 });
      const deadline = Date.now() + 25000;
      while (Date.now() < deadline && !(window.LBankFeed.getDiagnostics().tickerCounts.GOLDUSDT > 0)) {
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      const quotes = await window.LBankFeed.fetchAll({ pairs: symbols });
      const pricedSymbols = quotes.filter(item => Number(item.price) > 0).map(item => item.symbol);
      return {
        activeSymbolCount: symbols.length,
        subscribedSymbolCount: window.LBankFeed.getDiagnostics().subscribedPairs.length,
        pricedSymbolCount: pricedSymbols.length,
        missingPriceCount: symbols.length - pricedSymbols.length,
        missingPriceSample: symbols.filter(symbol => !pricedSymbols.includes(symbol)).slice(0, 15),
        quote: quotes.find(item => item.symbol === "GOLDUSDT") || null,
        sample: quotes.slice(0, 8),
        websocket: window.LBankFeed.websocketUrl
      };
    });
    if (!result.quote || !(Number(result.quote.price) > 0) || result.activeSymbolCount <= 2 ||
        result.subscribedSymbolCount !== result.activeSymbolCount) {
      throw new Error("LBank did not subscribe to the full futures symbol list or return GOLDUSDT: " + JSON.stringify(result));
    }
    console.log("PASS: Browser loaded the bundled LBank symbol list, subscribed all active futures symbols directly over WebSocket, and received GOLDUSDT. Current ticker coverage: " +
      JSON.stringify(result));
    await page.evaluate(() => window.LBankFeed.close());
  } catch (error) {
    try {
      const diagnostics = await page.evaluate(() =>
        window.LBankFeed && window.LBankFeed.getDiagnostics
          ? window.LBankFeed.getDiagnostics() : null
      );
      console.error("LBank WebSocket diagnostics at failure: " + JSON.stringify(diagnostics));
    } catch (_) {}
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error("FAIL: Direct LBank WebSocket browser test failed: " +
    (error && error.stack || error));
  server.close();
  process.exitCode = 1;
});
