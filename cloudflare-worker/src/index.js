const UPSTREAM = "https://openapi.lbank.com";
const ALLOWED_ORIGINS = new Set([
  "https://mhasanzare82-crypto.github.io"
]);
const ALLOWED_PATHS = new Set([
  "/api/v3/market/tickers-full",
  "/api/v3/market/symbols",
  "/api/v3/market/kline"
]);

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(origin) }
  });
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin);

    if (request.method === "OPTIONS") {
      if (!ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }
    if (!ALLOWED_ORIGINS.has(origin)) return json({ code: 403, message: "Origin not allowed" }, 403, origin);
    if (request.method !== "POST") return json({ code: 405, message: "Method not allowed" }, 405, origin);

    const path = new URL(request.url).pathname;
    if (!ALLOWED_PATHS.has(path)) return json({ code: 404, message: "Endpoint not allowed" }, 404, origin);

    let body;
    try {
      body = await request.json();
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid JSON object");
    } catch {
      return json({ code: 400, message: "A valid JSON object is required" }, 400, origin);
    }

    try {
      const upstream = await fetch(UPSTREAM + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "ex-timestamp": String(BigInt(Date.now()) * 1000000n)
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000)
      });
      const text = await upstream.text();
      let payload;
      try { payload = JSON.parse(text); }
      catch { return json({ code: 502, message: "LBank returned a non-JSON response", upstreamStatus: upstream.status }, 502, origin); }
      return json(payload, upstream.status, origin);
    } catch (error) {
      return json({
        code: 502,
        message: "Could not reach LBank upstream",
        detail: error instanceof Error ? error.message : String(error)
      }, 502, origin);
    }
  }
};