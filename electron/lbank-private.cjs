"use strict";

const crypto = require("node:crypto");

function buildV2Parameters({ apiKey, secretKey, path, params = {}, timestamp, echostr }) {
  if (!apiKey || !secretKey || !path || !/^\\d{13}$/.test(String(timestamp)) || !/^[A-Za-z0-9]{30,40}$/.test(String(echostr))) {
    throw new Error("پارامترهای احراز هویت LBank V2 ناقص یا نامعتبر هستند.");
  }
  const values = {
    ...params,
    api_key: apiKey,
    echostr,
    signature_method: "HmacSHA256",
    timestamp: String(timestamp)
  };
  const canonical = Object.keys(values).sort().map(key => key + "=" + String(values[key])).join("&");
  const prepared = crypto.createHash("md5").update(canonical, "utf8").digest("hex").toUpperCase();
  const sign = crypto.createHmac("sha256", secretKey).update(prepared, "utf8").digest("hex");
  return { ...values, sign };
}

function buildV2Url(origin, path, parameters) {
  const url = new URL(path, origin);
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, String(value));
  return url.toString();
}

module.exports = { buildV2Parameters, buildV2Url };
