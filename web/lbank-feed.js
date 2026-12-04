(function (root) {
  "use strict";

  // Public V3 futures WebSocket. The browser connects directly to LBank.
  const WS_URL = "wss://openapi.lbank.com/wss/openapi/public";
  const DEFAULT_PAIRS = ["GOLDUSDT", "SILVERUSDT"];
  const MAX_PAIRS_PER_TOPIC = 30;
  // Serialize one topic per request; the public server may discard batched topic arrays.
  const SUBSCRIPTION_GAP_MS = 100;
  const DEFAULT_TIMEOUT_MS = 15000;
  const quotesBySymbol = new Map();
  let linearSymbolsCache = null;
  const diagnostics = {
    connectionStartedAt: null, socketOpenedAt: null, subscriptionSentAt: null,
    subscriptionMessagesSent: 0, subscriptionTopicsSent: 0,
    subscriptionAckCount: 0, subscriptionErrorCount: 0,
    rawMessageCount: 0, rawMessageSamples: [], firstRawMessageAt: null, lastRawMessageAt: null,
    tickerCount: 0, tickerCounts: {}, firstTickerAt: null, lastTickerAt: null,
    lastError: "", lastCloseCode: null, subscribedPairs: []
  };

  function resetDiagnostics() {
    close();
    quotesBySymbol.clear();
    linearSymbolsCache = null;
    Object.assign(diagnostics, {
      connectionStartedAt: null, socketOpenedAt: null, subscriptionSentAt: null,
      subscriptionMessagesSent: 0, subscriptionTopicsSent: 0,
      subscriptionAckCount: 0, subscriptionErrorCount: 0,
      rawMessageCount: 0, rawMessageSamples: [], firstRawMessageAt: null, lastRawMessageAt: null,
      tickerCount: 0, tickerCounts: {}, firstTickerAt: null, lastTickerAt: null,
      lastError: "", lastCloseCode: null, subscribedPairs: []
    });
  }

  function getDiagnostics() {
    return Object.assign({}, diagnostics, { subscribedPairs: diagnostics.subscribedPairs.slice(), tickerCounts: Object.assign({}, diagnostics.tickerCounts) });
  }

  const sockets = new Set();
  const pingTimers = new Map();
  let socket = null;
  let connectionPromise = null;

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

  function clearPing(ws) {
    if (ws) {
      const timer = pingTimers.get(ws);
      if (timer !== undefined) root.clearInterval(timer);
      pingTimers.delete(ws);
      return;
    }
    for (const timer of pingTimers.values()) root.clearInterval(timer);
    pingTimers.clear();
  }

  let subscriptionTimer = null;

  function clearSubscriptionTimer() {
    if (subscriptionTimer !== null) {
      root.clearTimeout(subscriptionTimer);
      subscriptionTimer = null;
    }
  }

  function sendSubscription(ws, group, now, index) {
    const tid = "journal-tick-" + index + "-" + Math.random().toString(36).slice(2, 10);
    ws.send(JSON.stringify({
      op: "sub",
      ts: now(),
      tid,
      tps: [{
        t: "tick",
        ch: "linear",
        p: { pairs: group }
      }]
    }));
    diagnostics.subscriptionMessagesSent += 1;
    diagnostics.subscriptionTopicsSent += 1;
    diagnostics.subscriptionSentAt = now();
    return tid;
  }

  function connect(pairs, options) {
    const config = options || {};
    const WebSocketImpl = config.WebSocketImpl || root.WebSocket;
    const now = config.now || Date.now;
    const timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;

    if (sockets.size && quotesBySymbol.size) {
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
      const groups = chunkPairs(pairs);
      let nextGroupIndex = 0;
      let pendingTid = null;

      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        if (timeout !== null) root.clearTimeout(timeout);
        if (error) {
          diagnostics.lastError = String(error && error.message || error);
          reject(error);
        } else {
          resolve(value);
        }
      };

      const sendNextGroup = () => {
        if (!ws || ws.readyState !== 1 || nextGroupIndex >= groups.length) return;
        clearSubscriptionTimer();
        const index = nextGroupIndex++;
        try {
          pendingTid = sendSubscription(ws, groups[index], now, index);
          subscriptionTimer = root.setTimeout(() => {
            subscriptionTimer = null;
            sendNextGroup();
          }, SUBSCRIPTION_GAP_MS);
        } catch (error) {
          finish(new Error("ارسال درخواست اشتراک قیمت به LBank ناموفق بود: " +
            String(error && error.message || error)));
          try { ws.close(); } catch (_) {}
        }
      };

      diagnostics.connectionStartedAt = now();
      diagnostics.subscribedPairs = pairs.slice();

      timeout = root.setTimeout(() => {
        const message = "از WebSocket مستقیم LBank در مهلت مقرر قیمت دریافت نشد.";
        finish(new Error(message));
        close();
      }, timeoutMs);

      try {
        ws = new WebSocketImpl(WS_URL);
        socket = ws;
        sockets.add(ws);
      } catch (error) {
        finish(new Error("اتصال WebSocket مستقیم به LBank ایجاد نشد: " +
          String(error && error.message || error)));
        return;
      }

      ws.onopen = () => {
        try {
          diagnostics.socketOpenedAt = now();
          sendNextGroup();
          const timer = root.setInterval(() => {
            if (ws.readyState === 1) {
              try { ws.send(JSON.stringify({ op: "ping", ts: now() })); }
              catch (error) { diagnostics.lastError = String(error && error.message || error); }
            }
          }, 25000);
          pingTimers.set(ws, timer);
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
        const rawText = typeof event.data === "string" ? event.data : String(event.data);
        if (diagnostics.rawMessageSamples.length < 20) {
          diagnostics.rawMessageSamples.push(rawText.slice(0, 1200));
        }
        let message;
        try {
          message = JSON.parse(rawText);
        } catch (_) {
          return;
        }

        const code = message && message.data && Number(message.data.code);
        const operation = message && (message.op || (message.data && message.data.op));
        if (operation === "sub" && Number.isFinite(code)) {
          if (code === 200) {
            diagnostics.subscriptionAckCount += 1;
          } else {
            diagnostics.subscriptionErrorCount += 1;
            diagnostics.lastError = "LBank اشتراک قیمت را نپذیرفت: " +
              String(message.data.message || code);
          }
          if (message.tid && message.tid === pendingTid) {
            clearSubscriptionTimer();
            sendNextGroup();
          }
        }

        const rows = parseTickerMessage(message, now());
        if (rows.length) {
          diagnostics.tickerCount += rows.length;
          rows.forEach(row => {
            diagnostics.tickerCounts[row.symbol] = (diagnostics.tickerCounts[row.symbol] || 0) + 1;
          });
          diagnostics.firstTickerAt = diagnostics.firstTickerAt || now();
          diagnostics.lastTickerAt = now();
          rows.forEach(row => quotesBySymbol.set(row.symbol, row));
          finish(null, Array.from(quotesBySymbol.values()));
        }
      };

      ws.onerror = () => {
        diagnostics.lastError = "ارتباط WebSocket مستقیم با LBank برقرار نشد.";
        finish(new Error(diagnostics.lastError));
      };

      ws.onclose = event => {
        diagnostics.lastCloseCode = event && event.code ? event.code : null;
        clearPing(ws);
        clearSubscriptionTimer();
        sockets.delete(ws);
        if (socket === ws) socket = null;
        if (!settled) {
          finish(new Error("اتصال WebSocket به LBank بسته شد." +
            (event && event.code ? " کد: " + event.code : "")));
        }
      };
    });

    connectionPromise = connectionPromise.finally(() => {
      connectionPromise = null;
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
    if (sockets.size && cached.length) return cached;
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
    clearSubscriptionTimer();
    connectionPromise = null;
    for (const current of Array.from(sockets)) {
      sockets.delete(current);
      try { current.close(); } catch (_) {}
    }
    socket = null;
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
