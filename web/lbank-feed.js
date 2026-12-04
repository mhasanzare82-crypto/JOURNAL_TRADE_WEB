(function (root) {
  "use strict";

  // Public V3 futures WebSocket. The browser connects directly to LBank.
  const WS_URL = "wss://openapi.lbank.com/wss/openapi/public";
  const DEFAULT_PAIRS = ["GOLDUSDT", "SILVERUSDT"];
  const MAX_PAIRS_PER_TOPIC = 30;
  const DEFAULT_TIMEOUT_MS = 15000;
  const quotesBySymbol = new Map();
  let linearSymbolsCache = null;
  const diagnostics = {
    connectionStartedAt: null, socketOpenedAt: null, subscriptionSentAt: null, subscriptionMessagesSent: 0,
    rawMessageCount: 0, firstRawMessageAt: null, lastRawMessageAt: null,
    tickerCount: 0, tickerCounts: {}, firstTickerAt: null, lastTickerAt: null,
    lastError: "", lastCloseCode: null, subscribedPairs: []
  };

  function resetDiagnostics() {
    close();
    quotesBySymbol.clear();
    linearSymbolsCache = null;
    Object.assign(diagnostics, {
      connectionStartedAt: null, socketOpenedAt: null, subscriptionSentAt: null, subscriptionMessagesSent: 0,
      rawMessageCount: 0, firstRawMessageAt: null, lastRawMessageAt: null,
      tickerCount: 0, tickerCounts: {}, firstTickerAt: null, lastTickerAt: null,
      lastError: "", lastCloseCode: null, subscribedPairs: []
    });
  }

  function getDiagnostics() {
    return Object.assign({}, diagnostics, { subscribedPairs: diagnostics.subscribedPairs.slice(), tickerCounts: Object.assign({}, diagnostics.tickerCounts) });
  }

  let socket = null;
  let connectionPromise = null;
  let pingTimer = null;

  function validPrice(value) {
    const price = Number(value);
    return Number.isFinite(price) && price > 0 ? price : 0;
  }

  function parseTickerMessage(payload, receivedAtMs) {
    if (!payload || typeof payload !== "object") return [];
    const data = payload.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) return [];

    const symbol = String(data.s || data.symbol || "").trim().toUpperCase();
    if (!symbol || !symbol.endsWith("USDT")) return [];

    const last = validPrice(data.p ?? data.lastPrice);
    const mark = validPrice(data.m ?? data.markPrice ?? data.markedPrice);
    const price = last || mark;
    if (!price) return [];

    const timestamp = Number(data.t || payload.ts) || receivedAtMs;
    const updatedAt = new Date(timestamp).toISOString();

    return [{
      symbol,
      description: symbol + " · LBank Perpetual",
      source: "LBank Perpetual",
      price,
      priceKind: last ? "Last Price" : "Mark Price",
      currency: "USDT",
      updatedAt,
      receivedAt: updatedAt,
      status: "Live",
      markPrice: mark || null
    }];
  }

  function normalizePairs(value) {
    const pairs = Array.isArray(value) && value.length ? value : DEFAULT_PAIRS;
    return Array.from(new Set(pairs.map(pair => String(pair || "").trim().toUpperCase())
      .filter(pair => /^[A-Z0-9]+USDT$/.test(pair))));
  }

  function rowsFromPayload(payload) {
    const data = payload && payload.data;
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.list)) return data.list;
    if (payload && Array.isArray(payload.list)) return payload.list;
    return [];
  }

  async function getLinearUsdtSymbols(options) {
    if (linearSymbolsCache) return linearSymbolsCache.slice();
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
    linearSymbolsCache = Array.from(new Set(symbols.map(item =>
      String(item && (item.symbol || item) || "").trim().toUpperCase()
    ).filter(symbol => /^[A-Z0-9]+USDT$/.test(symbol)))).sort((a, b) => {
      const priority = symbol => symbol === "GOLDUSDT" ? 0 : symbol === "SILVERUSDT" ? 1 : 2;
      return priority(a) - priority(b) || a.localeCompare(b);
    });
    if (!linearSymbolsCache.length) {
      linearSymbolsCache = null;
      throw new Error("فهرست نمادهای فعال USDT فیوچرز خالی است.");
    }
    return linearSymbolsCache.slice();
  }

  function chunkPairs(pairs) {
    const chunks = [];
    for (let i = 0; i < pairs.length; i += MAX_PAIRS_PER_TOPIC) {
      chunks.push(pairs.slice(i, i + MAX_PAIRS_PER_TOPIC));
    }
    return chunks;
  }

  function clearPing() {
    if (pingTimer !== null) {
      root.clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function sendSubscription(ws, pairs, now) {
    const groups = chunkPairs(pairs);
    groups.forEach((group, index) => {
      ws.send(JSON.stringify({
        op: "sub",
        ts: now(),
        tid: "journal-tick-" + index + "-" + Math.random().toString(36).slice(2, 10),
        tps: [{
          t: "tick",
          ch: "linear",
          p: { pairs: group }
        }]
      }));
      diagnostics.subscriptionMessagesSent += 1;
    });
  }

  function connect(pairs, options) {
    const config = options || {};
    const WebSocketImpl = config.WebSocketImpl || root.WebSocket;
    const now = config.now || Date.now;
    const timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;

    if (socket && socket.readyState === 1 && quotesBySymbol.size) {
      return Promise.resolve(Array.from(quotesBySymbol.values()));
    }
    if (connectionPromise) return connectionPromise;
    if (typeof WebSocketImpl !== "function") {
      return Promise.reject(new Error("مرورگر از WebSocket پشتیبانی نمی‌کند."));
    }

    connectionPromise = new Promise((resolve, reject) => {
      let settled = false;
      let timeout = null;
      let ws;

      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        if (timeout !== null) root.clearTimeout(timeout);
        if (error) {
          diagnostics.lastError = String(error && error.message || error);
          reject(error);
        }
        else resolve(value);
      };

      try {
        diagnostics.connectionStartedAt = now();
        diagnostics.subscribedPairs = pairs.slice();
        ws = new WebSocketImpl(WS_URL);
        socket = ws;
      } catch (error) {
        connectionPromise = null;
        finish(new Error("اتصال WebSocket مستقیم به LBank ایجاد نشد: " +
          String(error && error.message || error)));
        return;
      }

      timeout = root.setTimeout(() => {
        finish(new Error("از WebSocket مستقیم LBank در مهلت مقرر قیمت دریافت نشد."));
        try { ws.close(); } catch (_) {}
      }, timeoutMs);

      ws.onopen = () => {
        try {
          diagnostics.socketOpenedAt = now();
          sendSubscription(ws, pairs, now);
          diagnostics.subscriptionSentAt = now();
          clearPing();
          pingTimer = root.setInterval(() => {
            if (ws.readyState === 1) {
              ws.send(JSON.stringify({ op: "ping", ts: now() }));
            }
          }, 25000);
        } catch (error) {
          finish(new Error("ارسال درخواست اشتراک قیمت به LBank ناموفق بود: " +
            String(error && error.message || error)));
          try { ws.close(); } catch (_) {}
        }
      };

      ws.onmessage = event => {
        diagnostics.rawMessageCount += 1;
        diagnostics.firstRawMessageAt = diagnostics.firstRawMessageAt || now();
        diagnostics.lastRawMessageAt = now();
        let message;
        try {
          message = JSON.parse(typeof event.data === "string" ? event.data : String(event.data));
        } catch (_) {
          return;
        }

        const code = message && message.data && Number(message.data.code);
        const operation = message && (message.op || (message.data && message.data.op));
        if (operation === "sub" && code && code !== 200) {
          finish(new Error("LBank اشتراک قیمت را نپذیرفت: " +
            String(message.data.message || code)));
          return;
        }

        const rows = parseTickerMessage(message, now());
        if (rows.length) {
          diagnostics.tickerCount += rows.length;
          rows.forEach(row => { diagnostics.tickerCounts[row.symbol] = (diagnostics.tickerCounts[row.symbol] || 0) + 1; });
          diagnostics.firstTickerAt = diagnostics.firstTickerAt || now();
          diagnostics.lastTickerAt = now();
        }
        rows.forEach(row => quotesBySymbol.set(row.symbol, row));
        if (rows.length) finish(null, Array.from(quotesBySymbol.values()));
      };

      ws.onerror = () => {
        diagnostics.lastError = "ارتباط WebSocket مستقیم با LBank برقرار نشد.";
        finish(new Error(diagnostics.lastError));
      };

      ws.onclose = event => {
        diagnostics.lastCloseCode = event && event.code ? event.code : null;
        clearPing();
        if (socket === ws) socket = null;
        if (!settled) {
          finish(new Error("اتصال WebSocket به LBank بسته شد." +
            (event && event.code ? " کد: " + event.code : "")));
        }
        connectionPromise = null;
      };
    });

    return connectionPromise;
  }

  async function fetchAll(options) {
    const config = options || {};
    const pairs = Array.isArray(config.pairs) && config.pairs.length
      ? normalizePairs(config.pairs)
      : await getLinearUsdtSymbols(config);
    if (!pairs.length) throw new Error("فهرست نمادهای فعال USDT فیوچرز از LBank خالی است.");
    const cached = Array.from(quotesBySymbol.values())
      .filter(row => pairs.includes(row.symbol));
    if (socket && socket.readyState === 1 && cached.length) return cached;
    const rows = await connect(pairs, config);
    const selected = rows.filter(row => pairs.includes(row.symbol));
    if (!selected.length) {
      throw new Error("LBank برای نمادهای درخواستی قیمت معتبری ارسال نکرد: " + pairs.join(", "));
    }
    return selected;
  }

  async function request(path, body, options) {
    const config = options || {};
    const fetchImpl = config.fetchImpl || root.fetch.bind(root);
    const now = config.now || Date.now;
    const timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;
    const controller = new AbortController();
    const timer = root.setTimeout(() => controller.abort(), timeoutMs);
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
      root.clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new Error("LBank HTTP " + (response ? response.status : "بدون پاسخ"));
    }
    const payload = await response.json();
    if (!payload || Number(payload.code) !== 200) {
      throw new Error("LBank API خطا داد: " +
        String(payload && (payload.message || payload.msg || payload.code)));
    }
    return payload;
  }

  function close() {
    clearPing();
    if (socket) {
      const current = socket;
      socket = null;
      connectionPromise = null;
      try { current.close(); } catch (_) {}
    }
  }

  root.LBankFeed = Object.freeze({
    request,
    getLinearUsdtSymbols,
    resetDiagnostics,
    getDiagnostics,
    fetchAll,
    parseTickerMessage,
    close,
    websocketUrl: WS_URL
  });
})(typeof window !== "undefined" ? window : globalThis);
