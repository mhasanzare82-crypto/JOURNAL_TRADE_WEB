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
    await page.goto(local.origin + "/index.html", { waitUntil: "load" });
    await page.waitForFunction(() =>
      document.readyState === "complete" && window.LBankFeed &&
      typeof S !== "undefined" && !S.busy, null, { timeout: 45000 }
    );
    await page.locator('[data-page="marketPrices"]').click();
    await page.locator("#runMarketDiagnostics").click();
    await page.waitForFunction(() =>
      document.querySelector("#runMarketDiagnostics")?.textContent.includes("اجرای دوباره تست ۸ مرحله‌ای LBank"),
      null, { timeout: 90000 }
    );
    const report = await page.locator("#marketDiagnostics").innerText();
    console.log("INTEGRATED LBank WORKER DIAGNOSTIC REPORT:\\n" + report);
    const passedStages = (report.match(/✓/g) || []).length;
    if (!report.includes("8/8 مرحله موفق") || passedStages !== 8 || report.includes("✕")) {
      throw new Error("The integrated Worker/LBank diagnostic did not pass all eight stages.");
    }
    console.log("PASS: eight live LBank stages passed through the Worker and rendered in the actual journal table.");
  } finally {
    await browser.close();
    await local.close();
  }
}

main().catch(error => {
  console.error("FAIL: integrated Worker diagnostic failed: " + (error && error.stack || error));
  process.exitCode = 1;
});
