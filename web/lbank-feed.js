(function (root) {
  "use strict";
  const API_BASE = "https://openapi.lbank.com";
  const DEFAULT_TIMEOUT_MS = 15000;
  async function request(path, body, options) {
    const config = options || {}, fetchImpl = config.fetchImpl || root.fetch.bind(root);
    const now = config.now || Date.now, timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT_MS;
    const controller = new AbortController(), timer = root.setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(API_BASE + path, {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json",
          "ex-timestamp": (BigInt(Math.trunc(now())) * 1000000n).toString() },
        body: JSON.stringify(body || {}), signal: controller.signal
      });
    } catch (error) {
      if (error && error.name === "AbortError") throw new Error("درخواست LBank پس از " + Math.round(timeoutMs / 1000) + " ثانیه متوقف شد.");
      throw new Error("ارتباط با API نمودار LBank برقرار نشد: " + String(error && error.message || error));
    } finally { root.clearTimeout(timer); }
    if (!response || !response.ok) throw new Error("LBank HTTP " + (response ? response.status : "بدون پاسخ"));
    const payload = await response.json();
    if (!payload || Number(payload.code) !== 200) throw new Error("LBank API خطا داد: " + String(payload && (payload.message || payload.msg || payload.code)));
    return payload;
  }
  root.LBankFeed = Object.freeze({ request });
})(typeof window !== "undefined" ? window : globalThis);
