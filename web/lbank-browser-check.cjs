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
      console.log("Browser console [" + message.type() + "]:", message.text());
    });
    await page.goto("http://127.0.0.1:4173/lbank-probe.html");
    const result = await page.evaluate(async () => {
      const symbols = await window.LBankFeed.getLinearUsdtSymbols();
      const singleTopicProbe = await new Promise(resolve => {
        const probe = {
          opened: false, ackCount: 0, errorCount: 0, tickerCount: 0,
          tickerSymbols: [], rawSamples: []
        };
        let settled = false;
        let timer;
        let ws;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          try { if (ws) ws.close(); } catch (_) {}
          resolve(probe);
        };
        try {
          ws = new WebSocket(window.LBankFeed.websocketUrl);
          timer = setTimeout(finish, 8000);
          ws.onopen = () => {
            probe.opened = true;
            ws.send(JSON.stringify({
              op: "sub",
              ts: Date.now(),
              tid: "journal-single-topic-full-list-probe",
              tps: [{ t: "tick", ch: "linear", p: { pairs: symbols } }]
            }));
          };
          ws.onmessage = event => {
            const raw = String(event.data);
            if (probe.rawSamples.length < 20) probe.rawSamples.push(raw.slice(0, 1000));
            let message;
            try { message = JSON.parse(raw); } catch (_) { return; }
            const code = Number(message && message.data && message.data.code);
            const operation = message && (message.op || (message.data && message.data.op));
            if (operation === "sub" && Number.isFinite(code)) {
              if (code === 200) probe.ackCount += 1;
              else probe.errorCount += 1;
            }
            const symbol = String(message && message.data && (message.data.s || message.data.symbol) || "").toUpperCase();
            const price = Number(message && message.data && (message.data.p || message.data.lastPrice || message.data.m || message.data.markPrice));
            if (symbol && price > 0) {
              probe.tickerCount += 1;
              probe.tickerCount += 1;
              if (!probe.tickerSymbols.includes(symbol)) probe.tickerSymbols.push(symbol);
            }
          };
          ws.onerror = finish;
        } catch (_) { finish(); }
      });
      window.__singleTopicProbe = singleTopicProbe;
      console.log("LBank single-topic full-symbol probe: " + JSON.stringify(singleTopicProbe));

      const restProbe = await fetch("https://openapi.lbank.com/api/v3/market/tickers", {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ category: "linear", symbols: symbols.slice(0, 100) })
      }).then(async response => {
        const payload = await response.json();
        const rows = payload && payload.data && (payload.data.list || payload.data);
        return {
          httpOk: response.ok,
          code: payload && payload.code,
          rowCount: Array.isArray(rows) ? rows.length : 0,
          sample: Array.isArray(rows) ? rows.slice(0, 3) : [],
          message: payload && payload.message || ""
        };
      }).catch(error => ({ error: String(error && error.message || error) }));
      window.__restProbe = restProbe;
      console.log("LBank direct REST ticker probe: " + JSON.stringify(restProbe));

      const twoTopicProbe = await new Promise(resolve => {
        const probe = { opened: false, ackCount: 0, errorCount: 0, tickerCount: 0, tickerSymbols: [], rawSamples: [] };
        let settled = false;
        let timer;
        let ws;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          try { if (ws) ws.close(); } catch (_) {}
          resolve(probe);
        };
        try {
          ws = new WebSocket(window.LBankFeed.websocketUrl);
          timer = setTimeout(finish, 8000);
          ws.onopen = () => {
            probe.opened = true;
            ws.send(JSON.stringify({
              op: "sub",
              ts: Date.now(),
              tid: "journal-two-topic-probe",
              tps: [
                { t: "tick", ch: "linear", p: { pairs: ["GOLDUSDT", "SILVERUSDT"] } },
                { t: "tick", ch: "linear", p: { pairs: ["BTCUSDT", "ETHUSDT"] } }
              ]
            }));
          };
          ws.onmessage = event => {
            const raw = String(event.data);
            if (probe.rawSamples.length < 20) probe.rawSamples.push(raw.slice(0, 1000));
            let message;
            try { message = JSON.parse(raw); } catch (_) { return; }
            const code = Number(message && message.data && message.data.code);
            const operation = message && (message.op || (message.data && message.data.op));
            if (operation === "sub" && Number.isFinite(code)) {
              if (code === 200) probe.ackCount += 1;
              else probe.errorCount += 1;
            }
            const symbol = String(message && message.data && (message.data.s || message.data.symbol) || "").toUpperCase();
            const price = Number(message && message.data && (message.data.p || message.data.lastPrice || message.data.m || message.data.markPrice));
            if (symbol && price > 0) {
              if (!probe.tickerSymbols.includes(symbol)) probe.tickerSymbols.push(symbol);
              if (symbol === "GOLDUSDT") finish();
            }
          };
          ws.onerror = finish;
        } catch (_) { finish(); }
      });
      window.__twoTopicProbe = twoTopicProbe;
      console.log("LBank two-topic probe: " + JSON.stringify(twoTopicProbe));
      await window.LBankFeed.fetchAll({ pairs: symbols, timeoutMs: 30000 });
      const expectedTopicCount = Math.ceil(symbols.length / 30);
      const deadline = Date.now() + 25000;
      while (Date.now() < deadline) {
        const diagnostics = window.LBankFeed.getDiagnostics();
        if (diagnostics.subscriptionTopicsSent === expectedTopicCount &&
            diagnostics.subscriptionAckCount >= expectedTopicCount &&
            diagnostics.tickerCounts.GOLDUSDT > 0) break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      const quotes = await window.LBankFeed.fetchAll({ pairs: symbols });
      const diagnostics = window.LBankFeed.getDiagnostics();
      const pricedSymbols = Object.keys(diagnostics.tickerCounts);
      return {
        singleTopicProbe,
        activeSymbolCount: symbols.length,
        subscribedSymbolCount: diagnostics.subscribedPairs.length,
        subscriptionRequestCount: diagnostics.subscriptionMessagesSent,
        subscriptionTopicCount: diagnostics.subscriptionTopicsSent,
        subscriptionAckCount: diagnostics.subscriptionAckCount,
        subscriptionErrorCount: diagnostics.subscriptionErrorCount,
        pricedSymbolCount: pricedSymbols.length,
        missingPriceCount: symbols.length - pricedSymbols.length,
        missingPriceSample: symbols.filter(symbol => !pricedSymbols.includes(symbol)).slice(0, 15),
        quote: quotes.find(item => item.symbol === "GOLDUSDT") || null,
        sample: quotes.slice(0, 8),
        websocket: window.LBankFeed.websocketUrl
      };
    });
    if (!result.quote || !(Number(result.quote.price) > 0) || result.activeSymbolCount <= 2 ||
        result.subscribedSymbolCount !== result.activeSymbolCount ||
        result.subscriptionTopicCount !== Math.ceil(result.activeSymbolCount / 30) ||
        result.subscriptionAckCount < result.subscriptionTopicCount ||
        result.subscriptionErrorCount !== 0) {
      throw new Error("LBank did not subscribe to the full futures symbol list or return GOLDUSDT: " + JSON.stringify(result));
    }
    console.log("PASS: Browser loaded the bundled LBank symbol list, subscribed all active futures symbols across bounded WebSocket connections, received subscription acknowledgements, and received GOLDUSDT. Current ticker coverage: " +
      JSON.stringify(result));
    await page.evaluate(() => window.LBankFeed.close());
  } catch (error) {
    try {
      const diagnostics = await page.evaluate(() => ({
        feed: window.LBankFeed && window.LBankFeed.getDiagnostics
          ? window.LBankFeed.getDiagnostics() : null,
        singleTopicProbe: window.__singleTopicProbe || null,
        twoTopicProbe: window.__twoTopicProbe || null,
        restProbe: window.__restProbe || null
      }));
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
