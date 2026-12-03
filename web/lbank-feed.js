(function (root) {
  "use strict";

  const BASE_URL = "https://openapi.lbank.com";
  const TIMEOUT_MS = 25000;

  function makeTimestamp(nowMs) {
    return (BigInt(Math.trunc(nowMs)) * 1000000n).toString();
  }

  function rowsFrom(payload) {
    const rows = payload && payload.data && payload.data.list;
    if (!Array.isArray(rows)) {
      throw new TypeError("ساختار پاسخ LBank معتبر نیست؛ data.list وجود ندارد.");
    }
    return rows;
  }

  function parseTickers(payload, receivedAtMs) {
    if (!payload || Number(payload.code) !== 200) {
      throw new Error("LBank API: " + String(payload && (payload.message || payload.msg || payload.code)));
    }
    const receivedAt = new Date(receivedAtMs).toISOString();
    return rowsFrom(payload).map(function (row) {
      if (!row || typeof row !== "object") return null;
      const symbol = String(row.s || "").trim().toUpperCase();
      if (!symbol.endsWith("USDT")) return null;

      const last = Number(row.c);
      const mark = Number(row.m);
      const price = Number.isFinite(last) && last > 0 ? last :
        (Number.isFinite(mark) && mark > 0 ? mark : 0);
      if (!symbol || !(price > 0)) return null;

      const timestamp = Number(row.t);
      const validTimestamp = Number.isFinite(timestamp) && timestamp > 0;
      const updatedAt = validTimestamp ? new Date(timestamp).toISOString() : receivedAt;
      return {
        symbol: symbol,
        description: symbol + " · LBank Perpetual",
        source: "LBank Perpetual",
        price: price,
        priceKind: Number.isFinite(last) && last > 0 ? "Last Price" : "Mark Price",
        currency: "USDT",
        updatedAt: updatedAt,
        receivedAt: receivedAt,
        status: "Live",
        markPrice: Number.isFinite(mark) && mark > 0 ? mark : null
      };
    }).filter(Boolean);
  }

  async function request(path, body, options) {
    const config = options || {};
    const fetchImpl = config.fetchImpl || root.fetch.bind(root);
    const now = config.now || Date.now;
    const timeoutMs = config.timeoutMs || TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    let response;

    try {
      response = await fetchImpl(BASE_URL + path, {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json",
          "ex-timestamp": makeTimestamp(now())
        },
        body: JSON.stringify(body || {}),
        signal: controller.signal
      });
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw new Error("درخواست LBank پس از " + Math.round(timeoutMs / 1000) + " ثانیه متوقف شد.");
      }
      throw new Error("ارتباط مستقیم با LBank برقرار نشد (شبکه یا CORS): " +
        String(error && error.message || error));
    } finally {
      clearTimeout(timer);
    }

    if (!response || !response.ok) {
      throw new Error("LBank HTTP " + (response ? response.status : "بدون پاسخ"));
    }
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      throw new Error("پاسخ LBank JSON معتبر نیست: " + String(error && error.message || error));
    }
    if (!payload || Number(payload.code) !== 200) {
      throw new Error("LBank API خطا داد: " + String(payload && (payload.message || payload.msg || payload.code)));
    }
    return payload;
  }

  async function fetchAll(options) {
    const config = options || {};
    const now = config.now || Date.now;
    const payload = await request("/api/v3/market/tickers-full", { category: "linear" }, config);
    const quotes = parseTickers(payload, now());
    if (!quotes.length) throw new Error("LBank هیچ قیمت معتبر USDT Perpetual برنگرداند.");
    return quotes;
  }

  root.LBankFeed = Object.freeze({
    request: request,
    fetchAll: fetchAll,
    parseTickers: parseTickers,
    makeTimestamp: makeTimestamp
  });
})(typeof window !== "undefined" ? window : globalThis);
