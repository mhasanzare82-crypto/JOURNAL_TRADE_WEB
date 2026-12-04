import assert from "node:assert/strict";
import { handleRequest } from "./src/index.mjs";

async function post(body, env = {}) {
  return handleRequest(new Request("https://worker.test/api/lbank", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  }), env);
}

async function main() {
  const preflight = await handleRequest(new Request("https://worker.test/api/lbank", {
    method: "OPTIONS",
    headers: { Origin: "https://journal.example" }
  }), { CORS_ORIGIN: "https://journal.example" });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "https://journal.example");
  assert.match(preflight.headers.get("Access-Control-Allow-Methods"), /POST/);

  const get = await handleRequest(new Request("https://worker.test/api/lbank", { method: "GET" }));
  assert.equal(get.status, 405);

  const invalidPath = await post({ path: "https://attacker.invalid/steal", params: {} });
  assert.equal(invalidPath.status, 400);

  const invalidSymbol = await post({
    path: "/api/v3/market/kline",
    params: { category: "linear", symbol: "../private", interval: "1m", limit: 10 }
  });
  assert.equal(invalidSymbol.status, 400);

  let upstreamCalls = 0;
  let captured;
  const upstreamPayload = { code: 200, data: { list: [{ s: "GOLDUSDT", c: "2345.67", m: "2345.5" }] } };
  const success = await post({
    path: "/api/v3/market/tickers-full",
    params: { category: "linear" }
  }, {
    CORS_ORIGIN: "https://journal.example",
    FETCH: async (url, options) => {
      upstreamCalls += 1;
      captured = { url, options };
      return new Response(JSON.stringify(upstreamPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
  });
  assert.equal(success.status, 200);
  assert.equal(success.headers.get("X-Market-Proxy"), "journal-lbank-worker");
  assert.equal(success.headers.get("Access-Control-Allow-Origin"), "https://journal.example");
  assert.deepEqual(await success.json(), upstreamPayload);
  assert.equal(upstreamCalls, 1, "one browser request must produce exactly one upstream ticker request");
  assert.equal(captured.url, "https://openapi.lbank.com/api/v3/market/tickers-full");
  assert.equal(captured.options.method, "POST");
  assert.deepEqual(JSON.parse(captured.options.body), { category: "linear" });
  assert.match(captured.options.headers["ex-timestamp"], /^\d{19}$/);
  assert.equal(captured.options.headers["ex-timestamp"].length, 19);

  let chartBody;
  const chart = await post({
    path: "/api/v3/market/kline",
    params: { category: "linear", symbol: "GOLDUSDT", interval: "1m", type: "mark", startTime: 1700000000000, endTime: 1700000059000, limit: 1000 }
  }, {
    FETCH: async (_url, options) => {
      chartBody = JSON.parse(options.body);
      return new Response(JSON.stringify({ code: 200, data: { list: [] } }), { status: 200 });
    }
  });
  assert.equal(chart.status, 200);
  assert.deepEqual(chartBody, {
    category: "linear", symbol: "GOLDUSDT", interval: "1m", limit: 1000, type: "mark", startTime: 1700000000000, endTime: 1700000059000
  });

  const upstreamFailure = await post({
    path: "/api/v3/market/symbols", params: { category: "linear" }
  }, {
    FETCH: async () => new Response("upstream unavailable", { status: 503 })
  });
  assert.equal(upstreamFailure.status, 503);
  assert.equal(await upstreamFailure.text(), "upstream unavailable");

  console.log("PASS: Worker CORS, method/path allowlist, parameter validation, server-side nanosecond timestamp, single upstream request, chart forwarding, and upstream error propagation.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
