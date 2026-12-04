const { chromium } = require("playwright");
const { startWorkerTestServer } = require("../worker/test-server.mjs");

async function main() {
  const local = await startWorkerTestServer("web", 0);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on("console", message => {
      if (message.type() === "error") console.error("Browser console:", message.text());
    });
    page.on("pageerror", error => console.error("Browser page error:", error.message));
    await page.addInitScript(proxyUrl => {
      window.JOURNAL_LBANK_PROXY_URL = proxyUrl;
    }, local.origin);
    await page.goto(local.origin + "/lbank-probe.html", { waitUntil: "load" });
    const result = await page.evaluate(async () => {
      window.LBankFeed.resetDiagnostics();
      const contracts = await window.LBankFeed.fetchLinearUsdtSymbols();
      const symbolDiagnostics = window.LBankFeed.getDiagnostics();
      const quotes = await window.LBankFeed.fetchAll();
      const diagnostics = window.LBankFeed.getDiagnostics();
      return {
        symbolListRequestCount: symbolDiagnostics.symbolListRequestsSent,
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
    console.log("LBank Worker browser report:\\n" + JSON.stringify(result, null, 2));
    if (result.symbolListRequestCount !== 1 ||
        result.contractCount <= 2 || !result.hasGoldContract ||
        result.tickerRequestCount !== 1 ||
        result.tickerEndpoint !== "/api/v3/market/tickers-full" ||
        result.category !== "linear" ||
        result.responseTickerCount <= 2 ||
        result.acceptedQuoteCount <= 2 ||
        !result.goldQuote || !(Number(result.goldQuote.price) > 0)) {
      throw new Error("The browser-to-Worker-to-LBank path did not return valid USDT perpetual prices: " +
        JSON.stringify(result));
    }
    console.log("PASS: a real browser fetched the full contract list and all linear tickers through the Worker.");
  } finally {
    await browser.close();
    await local.close();
  }
}

main().catch(error => {
  console.error("FAIL: Worker browser integration failed: " + (error && error.stack || error));
  process.exitCode = 1;
});
