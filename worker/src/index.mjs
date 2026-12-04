const UPSTREAM_ORIGIN = "https://openapi.lbank.com";
const ALLOWED_PATHS = new Set([
  "/api/v3/market/symbols",
  "/api/v3/market/tickers-full",
  "/api/v3/market/kline"
]);
const ALLOWED_CATEGORIES = new Set(["linear", "spot"]);
const MAX_BODY_BYTES = 4096;

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": env?.CORS_ORIGIN || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function jsonResponse(payload, status, env, extraHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(env),
      ...(extraHeaders || {})
    }
  });
}

function validatePayload(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("درخواست باید یک شیء JSON باشد.");
  }
  const path = String(input.path || "");
  if (!ALLOWED_PATHS.has(path)) {
    throw new Error("مسیر درخواستی مجاز نیست.");
  }
  const params = input.params && typeof input.params === "object" && !Array.isArray(input.params)
    ? input.params : {};
  const category = String(params.category || "linear").toLowerCase();
  if (!ALLOWED_CATEGORIES.has(category)) {
    throw new Error("نوع بازار مجاز نیست.");
  }
  if (path === "/api/v3/market/tickers-full" && category !== "linear") {
    throw new Error("دریافت تیکر تجمیعی فقط برای بازار linear فعال است.");
  }
  const body = { category };
  if (path === "/api/v3/market/kline") {
    const symbol = String(params.symbol || "").trim().toUpperCase();
    const interval = String(params.interval || "");
    const limit = Number(params.limit || 300);
    const type = String(params.type || "mark").toLowerCase();
    if (!/^[A-Z0-9]{2,40}$/.test(symbol)) throw new Error("نماد نمودار معتبر نیست.");
    if (!/^(1m|3m|5m|15m|30m|1h|2h|4h|6h|8h|12h|1d|1w|1o|3o)$/.test(interval)) throw new Error("بازه زمانی نمودار معتبر نیست.");
    if (!["mark", "index"].includes(type)) throw new Error("نوع قیمت نمودار معتبر نیست.");
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("تعداد کندل‌ها باید بین ۱ تا ۱۰۰۰ باشد.");
    const startTime = params.startTime == null ? null : Number(params.startTime);
    const endTime = params.endTime == null ? null : Number(params.endTime);
    if (startTime !== null && (!Number.isSafeInteger(startTime) || startTime < 0)) throw new Error("زمان شروع معتبر نیست.");
    if (endTime !== null && (!Number.isSafeInteger(endTime) || endTime < 0)) throw new Error("زمان پایان معتبر نیست.");
    if (startTime !== null && endTime !== null && startTime > endTime) throw new Error("زمان شروع نباید از زمان پایان بزرگ‌تر باشد.");
    Object.assign(body, { symbol, interval, limit, type });
    if (startTime !== null) body.startTime = startTime;
    if (endTime !== null) body.endTime = endTime;
  }
  return { path, body };
}

export async function handleRequest(request, env = {}) {
  const headers = corsHeaders(env);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") {
    return jsonResponse({ code: 405, message: "Only POST and OPTIONS are supported." }, 405, env, {
      "Allow": "POST, OPTIONS"
    });
  }
  const url = new URL(request.url);
  if (url.pathname !== "/api/lbank") {
    return jsonResponse({ code: 404, message: "Not found." }, 404, env);
  }
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ code: 413, message: "Request body is too large." }, 413, env);
  }

  let input;
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ code: 400, message: "درخواست JSON معتبر نیست." }, 400, env);
  }

  let validated;
  try {
    validated = validatePayload(input);
  } catch (error) {
    return jsonResponse({ code: 400, message: error.message }, 400, env);
  }

  const timestampNs = (BigInt(Date.now()) * 1000000n).toString();
  const upstreamFetch = typeof env.FETCH === "function" ? env.FETCH : fetch;
  let upstream;
  try {
    upstream = await upstreamFetch(UPSTREAM_ORIGIN + validated.path, {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "ex-timestamp": timestampNs
      },
      body: JSON.stringify(validated.body),
      signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    return jsonResponse({
      code: 502,
      message: "ارتباط سرور واسط با LBank برقرار نشد.",
      detail: String(error && error.message || error)
    }, 502, env);
  }

  const responseBody = await upstream.text();
  return new Response(responseBody, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Market-Proxy": "journal-lbank-worker",
      ...headers
    }
  });
}

export default {
  fetch: handleRequest
};
