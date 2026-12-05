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

module.exports = { canonicalQueryString, signGet };
