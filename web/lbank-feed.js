(function (root) {
  "use strict";

  const TICKERS_PATH = "/api/v3/market/tickers-full";
  const DEFAULT_TIMEOUT_MS = 15000;
  const diagnostics = {
    requestsSent: 0,
    symbolListRequestsSent: 0,
    contractCount: 0,
    symbolListEndpoint: "/api/v3/market/symbols",
    lastRequestAt: null,
    responseTickerCount: 0,
    acceptedQuoteCount: 0,
    lastError: "",
    endpoint: TICKERS_PATH,
    category: "linear"
  };

  function resetDiagnostics() {
    Object.assign(diagnostics, {
      requestsSent: 0,
      symbolListRequestsSent: 0,
      contractCount: 0,
      symbolListEndpoint: "/api/v3/market/symbols",
      lastRequestAt: null,
      responseTickerCount: 0,
      acceptedQuoteCount: 0,
      lastError: "",
      endpoint: TICKERS_PATH,
      category: "linear"
    });
  }

  function getDiagnostics() {
    return Object.assign({}, diagnostics);
  }

  function validPrice(value) {
    const price = Number(value);
    return Number.isFinite(price) && price > 0 ? price : 0;
  }

  function rowsFromPayload(payload) {
    const data = payload && payload.data;
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.list)) return data.list;
    if (payload && Array.isArray(payload.list)) return payload.list;
    return [];
  }

  function parseTickerRows(payload, receivedAtMs, requestedPairs) {
    const allowed = requestedPairs && requestedPairs.length
      ? new Set(requestedPairs.map(value => String(value).trim().toUpperCase()))
      : null;
    return rowsFromPayload(payload).map(item => {
      if (!item || typeof item !== "object") return null;
      const symbol = String(item.s || item.symbol || "").trim().toUpperCase();
      if (!/^[A-Z0-9]+USDT$/.test(symbol) || (allowed && !allowed.has(symbol))) return null;

      const last = validPrice(item.c ?? item.lastPrice ?? item.last_price);
      const mark = validPrice(item.m ?? item.markPrice ?? item.mark_price);
      const bid = validPrice(item.b ?? item.bid1Price);
      const ask = validPrice(item.a ?? item.ask1Price);
      const price = last || mark || (bid > 0 && ask > 0 ? (bid + ask) / 2 : 0);
      if (!price) return null;

      const timestamp = Number(item.t || item.ts) || receivedAtMs;
      const updatedAt = new Date(timestamp).toISOString();
      return {
        symbol,
        description: symbol + " · LBank Perpetual",
        source: "LBank Perpetual",
        price,
        priceKind: last ? "Last Price" : mark ? "Mark Price" : "Bid/Ask Mid",
        currency: "USDT",
        updatedAt,
        receivedAt: updatedAt,
        status: "Live",
        markPrice: mark || null,
        bidPrice: bid || null,
        askPrice: ask || null,
        fundingRate: item.f ?? item.fundingRate ?? null,
        openInterest: item.oi ?? item.openInterest ?? null
      };
    }).filter(Boolean);
  }

  function normalizePairs(value) {
    if (!Array.isArray(value) || !value.length) return null;
    return Array.from(new Set(value.map(pair => String(pair || "").trim().toUpperCase())
      .filter(pair => /^[A-Z0-9]+USDT$/.test(pair))));
  }

  async function request(path, body, options) {
    const config = options || {};
    const fetchImpl = config.fetchImpl || root.fetch.bind(root);
    const timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;
    const configuredProxy = config.proxyUrl || root.JOURNAL_LBANK_PROXY_URL || "";
    const proxyBase = String(configuredProxy).trim().replace(/\\/+$/, "");
    if (!proxyBase) {
      throw new Error("آدرس Cloudflare Worker تنظیم نشده است؛ متغیر LBANK_PROXY_URL را در تنظیمات مخزن تعریف کنید.");
    }
    const controller = new AbortController();
    const timer = root.setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(proxyBase + "/api/lbank", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ path, params: body || {} }),
        signal: controller.signal
      });
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw new Error("درخواست واسط LBank پس از " + Math.round(timeoutMs / 1000) + " ثانیه متوقف شد.");
      }
      throw new Error("ارتباط با Cloudflare Worker برقرار نشد: " +
        String(error && error.message || error));
    } finally {
      root.clearTimeout(timer);
    }
    if (!response || !response.ok) {
      let detail = "";
      try {
        const errorPayload = await response.json();
        detail = errorPayload && (errorPayload.message || errorPayload.detail) || "";
      } catch (_) {}
      throw new Error("LBank Proxy HTTP " + (response ? response.status : "بدون پاسخ") +
        (detail ? ": " + detail : ""));
    }
    const payload = await response.json();
    if (!payload || Number(payload.code) !== 200) {
      throw new Error("LBank API خطا داد: " +
        String(payload && (payload.message || payload.msg || payload.code)));
    }
    return payload;
  }


  function parseLinearUsdtSymbols(payload) {
    const rows = rowsFromPayload(payload);
    return Array.from(new Set(rows.filter(item => {
      if (!item || !item.symbol) return false;
      const symbol = String(item.symbol).trim().toUpperCase();
      const status = String(item.status || "online").toLowerCase();
      const stateOk = item.state === undefined || Number(item.state) === 1;
      const categoryOk = !item.category || String(item.category).toLowerCase() === "linear";
      const quoteOk = !item.quoteCoin || String(item.quoteCoin).toUpperCase() === "USDT";
      return /^[A-Z0-9]+USDT$/.test(symbol) && status === "online" && stateOk && categoryOk && quoteOk;
    }).map(item => String(item.symbol).trim().toUpperCase()))).sort();
  }

  async function fetchLinearUsdtSymbols(options) {
    diagnostics.symbolListRequestsSent += 1;
    let payload;
    try {
      payload = await request("/api/v3/market/symbols", { category: "linear" }, options || {});
    } catch (error) {
      diagnostics.lastError = String(error && error.message || error);
      throw error;
    }
    const symbols = parseLinearUsdtSymbols(payload);
    diagnostics.contractCount = symbols.length;
    if (!symbols.length) {
      const error = new Error("LBank هیچ قرارداد فعال USDT فیوچرز در پاسخ symbols برنگرداند.");
      diagnostics.lastError = error.message;
      throw error;
    }
    return symbols;
  }

  async function getLinearUsdtSymbols(options) {
    const config = options || {};
    const fetchImpl = config.fetchImpl || root.fetch.bind(root);
    let response;
    try {
      response = await fetchImpl("./lbank-symbols.json", {
        headers: { "Accept": "application/json" }
      });
    } catch (error) {
      throw new Error("فهرست نمادهای LBank از فایل برنامه دریافت نشد: " +
        String(error && error.message || error));
    }
    if (!response || !response.ok) {
      throw new Error("فهرست نمادهای LBank در دسترس نیست؛ HTTP " +
        (response ? response.status : "بدون پاسخ"));
    }
    const payload = await response.json();
    const symbols = Array.isArray(payload) ? payload :
      (payload && Array.isArray(payload.symbols) ? payload.symbols : []);
    const result = Array.from(new Set(symbols.map(item =>
      String(item && (item.symbol || item) || "").trim().toUpperCase()
    ).filter(symbol => /^[A-Z0-9]+USDT$/.test(symbol))));
    if (!result.length) throw new Error("فهرست قراردادهای فعال USDT فیوچرز خالی است.");
    return result;
  }

  async function fetchAll(options) {
    const config = options || {};
    const pairs = normalizePairs(config.pairs);
    diagnostics.requestsSent += 1;
    diagnostics.lastRequestAt = (config.now || Date.now)();
    diagnostics.lastError = "";
    let payload;
    try {
      payload = await request(TICKERS_PATH, { category: "linear" }, config);
    } catch (error) {
      diagnostics.lastError = String(error && error.message || error);
      throw error;
    }
    const rows = rowsFromPayload(payload);
    diagnostics.responseTickerCount = rows.length;
    const quotes = parseTickerRows(payload, (config.now || Date.now)(), pairs);
    diagnostics.acceptedQuoteCount = quotes.length;
    if (!quotes.length) {
      const error = new Error("LBank در پاسخ tickers-full هیچ قیمت معتبر USDT Perpetual برنگرداند.");
      diagnostics.lastError = error.message;
      throw error;
    }
    return quotes;
  }

  function close() {}

  root.LBankFeed = Object.freeze({
    request,
    getLinearUsdtSymbols,
    fetchLinearUsdtSymbols,
    parseLinearUsdtSymbols,
    resetDiagnostics,
    getDiagnostics,
    fetchAll,
    parseTickerRows,
    close,
    proxyPath: "/api/lbank", tickersPath: TICKERS_PATH
  });
})(typeof window !== "undefined" ? window : globalThis);
