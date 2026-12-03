(function (root) {
  "use strict";

  // Public legacy futures market-data endpoint. GET keeps this browser request
  // simple, matching the direct-fetch pattern used by the BiQuote feed.
  const BASE_URL = "https://lbkperp.lbank.com";
  const MARKET_PATH = "/cfd/openApi/v1/pub/marketData?productGroup=SwapU";
  const TIMEOUT_MS = 20000;

  function rowsFrom(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload && payload.data)) return payload.data;
    if (Array.isArray(payload && payload.data && payload.data.list)) return payload.data.list;
    if (payload && payload.data && typeof payload.data === "object" &&
        Array.isArray(payload.data.list)) return payload.data.list;
    throw new TypeError("ساختار پاسخ بازار قراردادهای LBank معتبر نیست.");
  }

  function parseTickers(payload, receivedAtMs) {
    if (payload && payload.success === false) {
      throw new Error("LBank API: " + String(payload.msg || payload.error_code || "درخواست ناموفق بود"));
    }

    const receivedAt = new Date(receivedAtMs).toISOString();
    return rowsFrom(payload).map(function (row) {
      if (!row || typeof row !== "object") return null;

      const symbol = String(row.symbol || "").trim().toUpperCase();
      if (!symbol || !symbol.endsWith("USDT")) return null;

      const last = Number(row.lastPrice);
      const mark = Number(row.markedPrice);
      const price = Number.isFinite(last) && last > 0 ? last :
        (Number.isFinite(mark) && mark > 0 ? mark : 0);
      if (!(price > 0)) return null;

      return {
        symbol: symbol,
        description: symbol + " · LBank Perpetual",
        source: "LBank Perpetual",
        price: price,
        priceKind: Number.isFinite(last) && last > 0 ? "Last Price" : "Mark Price",
        currency: "USDT",
        updatedAt: receivedAt,
        receivedAt: receivedAt,
        status: "Live",
        markPrice: Number.isFinite(mark) && mark > 0 ? mark : null
      };
    }).filter(Boolean);
  }

  async function fetchAll(options) {
    const config = options || {};
    const fetchImpl = config.fetchImpl || root.fetch.bind(root);
    const now = config.now || Date.now;
    const timeoutMs = config.timeoutMs || TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs);

    let response;
    try {
      response = await fetchImpl(BASE_URL + MARKET_PATH, {
        method: "GET",
        headers: { "Accept": "application/json" },
        signal: controller.signal,
        mode: "cors"
      });
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw new Error("درخواست مستقیم LBank پس از " + Math.round(timeoutMs / 1000) + " ثانیه متوقف شد.");
      }
      throw new Error("اتصال مستقیم مرورگر به LBank برقرار نشد: " +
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

    const quotes = parseTickers(payload, now());
    if (!quotes.length) {
      throw new Error("LBank هیچ قیمت معتبر USDT Perpetual برنگرداند.");
    }
    return quotes;
  }

  // Keep the existing V3 request path for the LBank chart's symbol and kline APIs.
  async function request(path, body, options) {
    const config = options || {};
    const fetchImpl = config.fetchImpl || root.fetch.bind(root);
    const now = config.now || Date.now;
    const timeoutMs = config.timeoutMs || TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    let response;
    try {
      response = await fetchImpl("https://openapi.lbank.com" + path, {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json",
          "ex-timestamp": (BigInt(Math.trunc(now())) * 1000000n).toString()
        },
        body: JSON.stringify(body || {}),
        signal: controller.signal
      });
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw new Error("درخواست LBank پس از " + Math.round(timeoutMs / 1000) + " ثانیه متوقف شد.");
      }
      throw new Error("ارتباط مستقیم با API نمودار LBank برقرار نشد: " +
        String(error && error.message || error));
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new Error("LBank HTTP " + (response ? response.status : "بدون پاسخ"));
    }
    const payload = await response.json();
    if (!payload || Number(payload.code) !== 200) {
      throw new Error("LBank API خطا داد: " + String(payload && (payload.message || payload.msg || payload.code)));
    }
    return payload;
  }

  root.LBankFeed = Object.freeze({
    request: request,
    fetchAll: fetchAll,
    parseTickers: parseTickers
  });
})(typeof window !== "undefined" ? window : globalThis);
