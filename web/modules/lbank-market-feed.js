const CACHE_MS = 60_000;
export function createLbankMarketFeed(options = {}) {
  const fetchAll = options.fetchAll || (config => {
    if (!globalThis.LBankFeed || typeof globalThis.LBankFeed.fetchAll !== "function") {
      throw new Error("ماژول دریافت قیمت عمومی LBank بارگذاری نشده است.");
    }
    return globalThis.LBankFeed.fetchAll(config);
  });
  const now = options.now || (() => new Date().toISOString());
  let cache = { data: null, at: 0, promise: null };

  function normalize(rows) {
    if (!Array.isArray(rows)) throw new Error("LBank پاسخ قیمت معتبر برنگرداند.");
    const receivedAt = now();
    const quotes = rows.map(item => {
      const symbol = String(item?.symbol || "").trim().toUpperCase();
      const price = Number(item?.price);
      if (!symbol || !/^[A-Z0-9]+USDT$/.test(symbol) || !Number.isFinite(price) || price <= 0) return null;
      return {
        ...item,
        symbol,
        source: "LBank Perpetual",
        price,
        priceText: String(item.priceText ?? item.price),
        currency: item.currency || "USDT",
        updatedAt: item.updatedAt || receivedAt,
        receivedAt,
        status: item.status || "Live"
      };
    }).filter(Boolean);
    if (!quotes.length) throw new Error("LBank پاسخ داد، اما هیچ قیمت معتبر USDT Perpetual برنگرداند.");
    return quotes;
  }

  async function getLbank({ force = false } = {}) {
    if (!force && cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
    if (!force && cache.promise) return cache.promise;
    const promise = Promise.resolve().then(() => fetchAll({})).then(normalize).then(data => {
      cache = { data, at: Date.now(), promise: null };
      return data;
    }).catch(error => {
      cache = { data: cache.data, at: cache.at, promise: null };
      throw error;
    });
    cache = { data: cache.data, at: cache.at, promise };
    return promise;
  }

  function clearCache() { cache = { data: null, at: 0, promise: null }; }
  return Object.freeze({ getLbank, clearCache });
}
