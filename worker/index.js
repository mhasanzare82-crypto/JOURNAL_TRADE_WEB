const UPSTREAM = "https://openapi.lbank.com";
const ALLOWED_PATHS = new Set([
  "/api/v3/market/tickers-full",
  "/api/v3/market/symbols",
  "/api/v3/market/kline"
]);

function corsHeaders(origin, allowedOrigin) {
  const permitted = allowedOrigin === "*" || origin === allowedOrigin;
  return {
    "Access-Control-Allow-Origin": permitted ? (allowedOrigin === "*" ? "*" : origin) : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "";
    const cors = corsHeaders(origin, allowedOrigin);

    if (request.method === "OPTIONS") {
      if (allowedOrigin !== "*" && origin !== allowedOrigin) {
        return new Response("Origin not allowed", { status: 403 });
      }
      return new Response(null, { status: 204, headers: cors });
    }

    if (allowedOrigin !== "*" && origin !== allowedOrigin) {
      return new Response(JSON.stringify({ error: "Origin not allowed" }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json" }
      });
    }

    const url = new URL(request.url);
    if (request.method !== "POST" || !ALLOWED_PATHS.has(url.pathname)) {
      return new Response(JSON.stringify({ error: "Method or endpoint not allowed" }), {
        status: 404,
        headers: { ...cors, "Content-Type": "application/json" }
      });
    }

    let body;
    try {
      body = await request.text();
      if (body.length > 16384) throw new Error("Request body too large");
      JSON.parse(body);
    } catch (error) {
      return new Response(JSON.stringify({ error: error.message || "Invalid JSON" }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" }
      });
    }

    const timestampNs = String(Date.now()) + "000000";
    try {
      const upstream = await fetch(UPSTREAM + url.pathname, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "ex-timestamp": timestampNs
        },
        body,
        signal: AbortSignal.timeout(20000)
      });

      const responseBody = await upstream.text();
      return new Response(responseBody, {
        status: upstream.status,
        headers: {
          ...cors,
          "Content-Type": upstream.headers.get("Content-Type") || "application/json",
          "Cache-Control": "no-store"
        }
      });
    } catch (error) {
      return new Response(JSON.stringify({
        error: "LBank upstream request failed",
        detail: error.message || String(error)
      }), {
        status: 502,
        headers: { ...cors, "Content-Type": "application/json" }
      });
    }
  }
};
