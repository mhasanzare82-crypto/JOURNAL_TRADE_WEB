const CACHE_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 15_000;
export function createBybitFeed(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch.bind(globalThis);
  const now = options.now || (() => new Date().toISOString());
  let cache = { data: null, at: 0, promise: null };
  async function json(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { method: "GET", headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response || !response.ok) {
        const status = response ? response.status : "بدون پاسخ";
        if (status === 401 || status === 403) throw new Error("Bybit دسترسی را رد کرد (HTTP " + status + ").");
        if (status === 429) throw new Error("Bybit محدودیت تعداد درخواست اعمال کرد (HTTP 429).");
        throw new Error("Bybit پاسخ HTTP ناموفق داد: " + status);
      }
      return await response.json();
    } catch (error) {
      if (error && error.name === "AbortError") throw new Error("مهلت پاسخ Bybit به پایان رسید.");
      throw error;
    } finally { clearTimeout(timer); }
  }
  function normalize(payload) {
    if (Number(payload?.retCode) !== 0) throw new Error("Bybit API: " + String(payload?.retMsg || payload?.retCode || "پاسخ نامعتبر"));
    const rows = Array.isArray(payload?.result?.list) ? payload.result.list : [];
    const receivedAt = now();
    const updatedAt = Number(payload?.time) > 0 ? new Date(Number(payload.time)).toISOString() : receivedAt;
    const quotes = rows.filter(item => String(item?.symbol || "").toUpperCase().endsWith("USDT")).map(item => {
      const symbol = String(item.symbol || "").trim().toUpperCase(), rawPrice = item.lastPrice, price = Number(rawPrice);
      if (!symbol || !Number.isFinite(price) || price <= 0) return null;
      const change = Number(item.price24hPcnt), turnover = Number(item.turnover24h);
      return { symbol, description: symbol + " · Bybit Spot", source: "Bybit", price, priceText: String(rawPrice),
        priceKind: "Spot Last Price", currency: "USDT", change1hPct: null,
        change24hPct: Number.isFinite(change) ? change * 100 : null,
        volume24h: Number.isFinite(turnover) ? turnover : null, updatedAt, receivedAt, status: "Live" };
    }).filter(Boolean);
    if (!quotes.length) throw new Error("Bybit پاسخ داد، اما هیچ قیمت معتبر جفت USDT برنگرداند.");
    return quotes;
  }
  async function getBybit({ force = false } = {}) {
    if (!force && cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
    if (!force && cache.promise) return cache.promise;
    const promise = json("https://api.bybit.com/v5/market/tickers?category=spot").then(normalize).then(data => {
      cache = { data, at: Date.now(), promise: null }; return data;
    }).catch(error => { cache = { data: cache.data, at: cache.at, promise: null }; throw error; });
    cache = { data: cache.data, at: cache.at, promise }; return promise;
  }
  function clearCache() { cache = { data: null, at: 0, promise: null }; }
  return Object.freeze({ getBybit, clearCache });
}
