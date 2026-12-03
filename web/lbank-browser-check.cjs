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
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:4173/lbank-probe.html");
    const result = await page.evaluate(async () => {
      const quotes = await window.LBankFeed.fetchAll();
      return {
        count: quotes.length,
        sample: quotes.slice(0, 5).map(q => ({ symbol: q.symbol, price: q.price, priceKind: q.priceKind }))
      };
    });
    if (!result.count) throw new Error("LBank returned no usable futures tickers.");
    console.log("PASS: Browser-origin LBank request succeeded. " + JSON.stringify(result));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error("FAIL: Browser-origin LBank request failed: " + (error && error.stack || error));
  server.close();
  process.exitCode = 1;
});
