const fs = require("node:fs");
const path = require("node:path");

async function main() {
  const timestamp = (BigInt(Date.now()) * 1000000n).toString();
  const response = await fetch("https://openapi.lbank.com/api/v3/market/symbols", {
    method: "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "ex-timestamp": timestamp
    },
    body: JSON.stringify({ category: "linear" }),
    signal: AbortSignal.timeout(20000)
  });

  if (!response.ok) {
    throw new Error("LBank symbols API HTTP " + response.status);
  }

  const payload = await response.json();
  if (!payload || Number(payload.code) !== 200) {
    throw new Error("LBank symbols API error: " +
      String(payload && (payload.message || payload.msg || payload.code)));
  }

  const data = payload.data;
  const rows = Array.isArray(data) ? data :
    (data && Array.isArray(data.list) ? data.list :
      (Array.isArray(payload.list) ? payload.list : []));
  const symbols = Array.from(new Set(rows.filter(item => {
    if (!item || !item.symbol) return false;
    const symbol = String(item.symbol).trim().toUpperCase();
    const status = String(item.status || "online").toLowerCase();
    const stateOk = item.state === undefined || Number(item.state) === 1;
    const categoryOk = !item.category || String(item.category).toLowerCase() === "linear";
    const quoteOk = !item.quoteCoin || String(item.quoteCoin).toUpperCase() === "USDT";
    return /^[A-Z0-9]+USDT$/.test(symbol) && categoryOk && status === "online" && stateOk && quoteOk;
  }).map(item => String(item.symbol).trim().toUpperCase()))).sort();

  if (symbols.length < 3 || !symbols.includes("GOLDUSDT")) {
    throw new Error("LBank returned an unexpected active USDT futures list (" +
      symbols.length + " symbols).");
  }

  const output = path.join(__dirname, "lbank-symbols.json");
  fs.writeFileSync(output, JSON.stringify({
    source: "LBank V3 /api/v3/market/symbols",
    category: "linear",
    contractType: "USDT perpetual futures",
    generatedAt: new Date().toISOString(),
    count: symbols.length,
    symbols
  }, null, 2) + "\n");

  console.log("PASS: Downloaded " + symbols.length +
    " active LBank USDT perpetual symbols (category=linear). Sample: " +
    symbols.slice(0, 15).join(", "));
}

main().catch(error => {
  console.error("FAIL: Could not refresh LBank symbol manifest:", error);
  process.exitCode = 1;
});
