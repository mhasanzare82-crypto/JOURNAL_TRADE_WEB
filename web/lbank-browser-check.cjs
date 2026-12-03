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
    page.on("console", message => {
      if (message.type() === "error") console.error("Browser console:", message.text());
    });
    await page.goto("http://127.0.0.1:4173/lbank-probe.html");
    const result = await page.evaluate(async () => {
      const quotes = await window.LBankFeed.fetchAll({
        pairs: ["GOLDUSDT"],
        timeoutMs: 20000
      });
      return {
        count: quotes.length,
        quote: quotes.find(item => item.symbol === "GOLDUSDT") || null,
        websocket: window.LBankFeed.websocketUrl
      };
    });
    if (!result.quote || !(Number(result.quote.price) > 0)) {
      throw new Error("LBank WebSocket did not return a valid GOLDUSDT futures price.");
    }
    console.log("PASS: Browser connected directly to LBank V3 WebSocket and received GOLDUSDT: " +
      JSON.stringify(result));
    await page.evaluate(() => window.LBankFeed.close());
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
