"use strict";

const crypto = require("node:crypto");

function canonicalQueryString(rawQuery) {
  const raw = String(rawQuery || "").split("#", 1)[0];
  if (!raw) return "";
  return raw.split("&").sort((a, b) => {
    const [ak, ...av] = a.split("=");
    const [bk, ...bv] = b.split("=");
    const left = av.join("="), right = bv.join("=");
    const keyOrder = ak < bk ? -1 : ak > bk ? 1 : 0;
    return keyOrder || (left < right ? -1 : left > right ? 1 : 0);
  }).join("&");
}

function signGet({ apiKey, secretKey, path, query, timestamp, nonce }) {
  if (!apiKey || !secretKey || !path || !/^\d{19}$/.test(String(timestamp)) || !nonce) {
    throw new Error("پارامترهای امضای درخواست LBank ناقص هستند.");
  }
  const payload = ["GET", path, canonicalQueryString(query), "", String(timestamp), nonce].join("\n");
  const signature = crypto.createHmac("sha256", secretKey).update(payload, "utf8").digest("hex");
  return {
    "ex-api-key": apiKey,
    "ex-timestamp": String(timestamp),
    "ex-nonce": nonce,
    "ex-signature": signature,
    "ex-client-type": "API",
    "Accept": "application/json"
  };
}


function classifyTransportError(error) {
  let current = error;
  const seen = new Set();
  let code = "";
  let message = "";
  for (let i = 0; current && i < 6 && !seen.has(current); i += 1) {
    seen.add(current);
    code = code || String(current.code || "");
    message += " " + String(current.message || "");
    current = current.cause;
  }
  const text = message.toLowerCase();
  if (/timeout|timed out|aborted/.test(text) || ["ETIMEDOUT", "ABORT_ERR"].includes(code)) {
    return { category: "timeout", code, detail: "مهلت پاسخ شبکه تمام شد." };
  }
  if (["ENOTFOUND", "EAI_AGAIN", "ESERVFAIL", "ENODATA"].includes(code)) {
    return { category: "dns", code, detail: "نام دامنه سرور LBank به IP تبدیل نشد؛ DNS یا دسترسی دامنه را بررسی کنید." };
  }
  if (["CERT_HAS_EXPIRED", "CERT_NOT_YET_VALID", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "DEPTH_ZERO_SELF_SIGNED_CERT", "ERR_TLS_CERT_ALTNAME_INVALID"].includes(code) || /certificate|cert_|tls|ssl|handshake/.test(text)) {
    return { category: "tls", code, detail: "برقراری TLS یا اعتبار گواهی امنیتی ناموفق بود." };
  }
  if (["ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "EPIPE"].includes(code)) {
    return { category: "tcp", code, detail: "اتصال TCP به سرور برقرار یا پایدار نماند؛ فایروال، پراکسی یا مسیر شبکه را بررسی کنید." };
  }
  return { category: "network", code, detail: "درخواست شبکه پیش از دریافت پاسخ HTTP ناموفق شد." };
}

function classifyApiResponse({ httpStatus, apiCode, message }) {
  const text = String(message || "").toLowerCase();
  if (/signature|sign|hmac/.test(text)) return { category: "signature", detail: "سرور درخواست را از نظر امضا یا قالب امضا نپذیرفت." };
  if (/timestamp|nonce|expired|time window/.test(text)) return { category: "timestamp", detail: "زمان درخواست یا nonce از دید سرور معتبر نیست." };
  if (/ip|whitelist|white list|address/.test(text)) return { category: "ip_restriction", detail: "پیام سرور به محدودیت IP یا فهرست IP مجاز اشاره می‌کند." };
  if (/permission|authorize|forbidden|access denied/.test(text) || httpStatus === 403) return { category: "permission", detail: "مجوز دسترسی API برای این عملیات کافی نیست یا دسترسی رد شده است." };
  if (/api.?key|apikey|invalid key|key not/.test(text) || httpStatus === 401) return { category: "credentials", detail: "سرور اطلاعات احراز هویت را نپذیرفت؛ API Key، Secret و نوع نسخه را بررسی کنید." };
  if (httpStatus < 200 || httpStatus >= 300) return { category: "http", detail: "سرور پاسخ HTTP ناموفق برگرداند." };
  if (apiCode !== 200) return { category: "exchange_api", detail: "درخواست به سرور رسید، اما کد پاسخ API موفق نبود؛ پیام و کد LBank را بررسی کنید." };
  return { category: "ok", detail: "پاسخ API موفق بود." };
}

module.exports = { canonicalQueryString, signGet, classifyTransportError, classifyApiResponse };
