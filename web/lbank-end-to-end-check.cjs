const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve("web");
const mime = file => file.endsWith(".js") ? "text/javascript; charset=utf-8" :
  file.endsWith(".css") ? "text/css; charset=utf-8" : "text/html; charset=utf-8";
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
    response.writeHead(200, { "Content-Type": mime(file) });
    response.end(data);
  });
});

async function main() {
  await new Promise(resolve => server.listen(4174, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on("console", message => {
      if (message.type() === "error") console.error("Browser console:", message.text());
    });
    page.on("pageerror", error => console.error("Browser page error:", error.message));
    await page.goto("http://127.0.0.1:4174/index.html", { waitUntil: "load" });
    await page.waitForFunction(() =>
      document.readyState === "complete" &&
      window.LBankFeed &&
      typeof S !== "undefined" &&
      !S.busy,
      null,
      { timeout: 45000 }
    );
    await page.locator('[data-page="marketPrices"]').click();
    await page.locator("#runMarketDiagnostics").click();
    await page.waitForFunction(() =>
      document.querySelector("#runMarketDiagnostics")?.textContent.includes("اجرای دوباره تست همه نمادهای LBank"),
      null,
      { timeout: 60000 }
    );
    const report = await page.locator("#marketDiagnostics").innerText();
    console.log("INTEGRATED LBank APP DIAGNOSTIC REPORT:\n" + report);
    const passedStages = (report.match(/✓/g) || []).length;
    if (!report.includes("10/10 مرحله موفق") || passedStages < 10 || report.includes("✕")) {
      throw new Error("The integrated LBank app diagnostic did not pass all ten stages.");
    }
    console.log("PASS: Real LBank GOLDUSDT data passed connection, subscription, raw-message, parsing, repeated-tick, app-state, and exact-source DOM rendering checks.");
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error("FAIL: Integrated LBank app diagnostic failed: " +
    (error && error.stack || error));
  server.close();
  process.exitCode = 1;
});
