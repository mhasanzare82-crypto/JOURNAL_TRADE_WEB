const CACHE_MS = 60_000;
const COINBASE_SYMBOLS = ["BTC","ETH","SOL","XRP","ADA","DOGE","LTC","BCH"];

export function createPublicMarketProviders(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch.bind(globalThis);
  const now = options.now || (() => new Date().toISOString());
  const cache = new Map();

  async function json(url, source, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
      if (!response || !response.ok) {
        const status = response ? response.status : "بدون پاسخ";
        if (status === 401 || status === 403) {
          throw new Error(source + " دسترسی را رد کرد (HTTP " + status + "). ممکن است API Key، محدودیت منطقه‌ای یا محدودیت سرویس لازم باشد.");
        }
        if (status === 429) throw new Error(source + " محدودیت تعداد درخواست اعمال کرد (HTTP 429).");
        throw new Error(source + " پاسخ HTTP ناموفق داد: " + status);
      }
      return await response.json();
    } catch (error) {
      if (error && error.name === "AbortError") throw new Error("مهلت پاسخ " + source + " به پایان رسید.");
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function rows(data) {
    return Array.isArray(data) ? data : [];
  }

  function record(source, symbol, price, currency, extra = {}) {
    const value = Number(price);
    if (!symbol || !Number.isFinite(value) || value <= 0) return null;
    const stamp = extra.updatedAt || now();
    return {
      symbol: String(symbol).toUpperCase(),
      description: extra.description || String(symbol).toUpperCase(),
      source,
      price: value,
      priceText: String(price),
      priceKind: extra.priceKind || "Spot Last Price",
      currency: currency || "USD",
      change1hPct: extra.change1hPct == null || extra.change1hPct === "" ? null : (Number.isFinite(Number(extra.change1hPct)) ? Number(extra.change1hPct) : null),
      change24hPct: extra.change24hPct == null || extra.change24hPct === "" ? null : (Number.isFinite(Number(extra.change24hPct)) ? Number(extra.change24hPct) : null),
      volume24h: Number.isFinite(Number(extra.volume24h)) ? Number(extra.volume24h) : null,
      updatedAt: stamp,
      receivedAt: now(),
      status: "Live"
    };
  }

  function valid(list, source) {
    const result = rows(list).filter(Boolean);
    if (!result.length) throw new Error(source + " پاسخ داد، اما هیچ قیمت معتبر و قابل‌استفاده‌ای برنگرداند.");
    return result;
  }

  async function cached(id, loader, force = false, ttl = CACHE_MS) {
    const previous = cache.get(id);
    if (!force && previous && Date.now() - previous.at < ttl) return previous.data;
    if (!force && previous && previous.promise) return previous.promise;
    const promise = loader().then(data => {
      cache.set(id, { at: Date.now(), data, promise: null });
      return data;
    }).catch(error => {
      cache.delete(id);
      throw error;
    });
    cache.set(id, { at: 0, data: null, promise });
    return promise;
  }

  async function binanceRaw() {
    let payload, lastError;
    for (const host of ["https://data-api.binance.vision", "https://api.binance.com"]) {
      try {
        payload = await json(host + "/api/v3/ticker/24hr", "Binance");
        break;
      } catch (error) { lastError = error; }
    }
    if (!payload) throw lastError || new Error("Binance در دسترس نیست.");
    return valid(rows(payload).filter(x => String(x.symbol || "").endsWith("USDT")).map(x =>
      record("Binance", x.symbol, x.lastPrice, "USDT", {
        change24hPct: x.priceChangePercent,
        volume24h: x.quoteVolume,
        updatedAt: x.closeTime ? new Date(Number(x.closeTime)).toISOString() : undefined
      })
    ), "Binance");
  }

  async function bybitRaw() {
    const payload = await json("https://api.bybit.com/v5/market/tickers?category=spot", "Bybit");
    if (Number(payload?.retCode) !== 0) throw new Error("Bybit API: " + String(payload?.retMsg || payload?.retCode));
    return valid(rows(payload?.result?.list).filter(x => String(x.symbol || "").endsWith("USDT")).map(x =>
      record("Bybit", x.symbol, x.lastPrice, "USDT", {
        change24hPct: Number.isFinite(Number(x.price24hPcnt)) ? Number(x.price24hPcnt) * 100 : null,
        volume24h: x.turnover24h,
        updatedAt: payload.time ? new Date(Number(payload.time)).toISOString() : undefined
      })
    ), "Bybit");
  }

  async function okxRaw() {
    const payload = await json("https://www.okx.com/api/v5/market/tickers?instType=SPOT", "OKX");
    if (String(payload?.code) !== "0") throw new Error("OKX API: " + String(payload?.msg || payload?.code));
    return valid(rows(payload?.data).filter(x => String(x.instId || "").endsWith("-USDT")).map(x => {
      const symbol = String(x.instId).replace("-", "");
      const last = Number(x.last), open = Number(x.open24h);
      return record("OKX", symbol, x.last, "USDT", {
        change24hPct: open > 0 ? (last / open - 1) * 100 : null,
        volume24h: x.volCcy24h,
        updatedAt: x.ts ? new Date(Number(x.ts)).toISOString() : undefined
      });
    }), "OKX");
  }

  async function krakenRaw() {
    const payload = await json("https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD,SOLUSD,XRPUSD", "Kraken");
    if (payload?.error?.length) throw new Error("Kraken API: " + payload.error.join(", "));
    const aliases = { XXBT:"BTC", XBT:"BTC", XETH:"ETH", XXRP:"XRP", XDG:"DOGE", ZUSD:"USD" };
    const output = [];
    for (const [pair, tick] of Object.entries(payload?.result || {})) {
      const suffix = ["ZUSDT","USDT","ZUSD","USD"].find(s => pair.endsWith(s));
      if (!suffix) continue;
      const baseRaw = pair.slice(0, -suffix.length);
      const base = aliases[baseRaw] || aliases["X" + baseRaw] || baseRaw.replace(/^[XZ]/, "");
      const quote = suffix.replace(/^Z/, "");
      const close = tick?.c?.[0], open = Number(tick?.o);
      output.push(record("Kraken", base + quote, close, quote, {
        change24hPct: open > 0 ? (Number(close) / open - 1) * 100 : null,
        volume24h: tick?.v?.[1]
      }));
    }
    return valid(output, "Kraken");
  }

  async function coinbaseRaw() {
    const results = await Promise.all(COINBASE_SYMBOLS.map(async symbol => {
      const pair = symbol + "-USD";
      const payload = await json("https://api.exchange.coinbase.com/products/" + pair + "/ticker", "Coinbase");
      return record("Coinbase", symbol + "USD", payload?.price, "USD", {
        volume24h: payload?.volume,
        updatedAt: payload?.time || undefined
      });
    }));
    return valid(results, "Coinbase");
  }

  async function coinGeckoRaw() {
    const url = "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false&price_change_percentage=1h%2C24h";
    const payload = await json(url, "CoinGecko");
    return valid(rows(payload).map(x => record("CoinGecko", String(x.symbol || "").toUpperCase() + "USD", x.current_price, "USD", {
      description: x.name,
      change1hPct: x.price_change_percentage_1h_in_currency,
      change24hPct: x.price_change_percentage_24h,
      volume24h: x.total_volume,
      updatedAt: x.last_updated
    })), "CoinGecko");
  }

  async function coinPaprikaRaw() {
    const payload = await json("https://api.coinpaprika.com/v1/tickers?quotes=USD", "CoinPaprika");
    return valid(rows(payload).map(x => record("CoinPaprika", String(x.symbol || "").toUpperCase() + "USD", x.quotes?.USD?.price, "USD", {
      description: x.name,
      change24hPct: x.quotes?.USD?.percent_change_24h,
      volume24h: x.quotes?.USD?.volume_24h,
      updatedAt: x.last_updated
    })), "CoinPaprika");
  }

  async function cryptoCompareRaw() {
    const payload = await json("https://min-api.cryptocompare.com/data/top/mktcapfull?limit=100&tsym=USD", "CryptoCompare");
    if (payload?.Response === "Error") throw new Error("CryptoCompare API: " + String(payload?.Message || "درخواست رد شد؛ احتمالاً API Key لازم است."));
    return valid(rows(payload?.Data).map(x => record("CryptoCompare", String(x.CoinInfo?.Name || "").toUpperCase() + "USD", x.RAW?.USD?.PRICE, "USD", {
      description: x.CoinInfo?.FullName,
      change24hPct: x.RAW?.USD?.CHANGEPCT24HOUR,
      volume24h: x.RAW?.USD?.VOLUME24HOUR,
      updatedAt: x.RAW?.USD?.LASTUPDATE ? new Date(Number(x.RAW.USD.LASTUPDATE) * 1000).toISOString() : undefined
    })), "CryptoCompare");
  }

  const make = (id, loader, ttl = CACHE_MS) => ({ force = false } = {}) => cached(id, loader, force, ttl);
  return {
    getBinance: make("binance", binanceRaw),
    getBybit: make("bybit", bybitRaw),
    getOKX: make("okx", okxRaw),
    getKraken: make("kraken", krakenRaw),
    getCoinbase: make("coinbase", coinbaseRaw),
    getCoinGecko: make("coingecko", coinGeckoRaw, 300000),
    getCoinPaprika: make("coinpaprika", coinPaprikaRaw, 300000),
    getCryptoCompare: make("cryptocompare", cryptoCompareRaw)
  };
}
