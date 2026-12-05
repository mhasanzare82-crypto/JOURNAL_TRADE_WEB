"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("marketDesktop", Object.freeze({
  fetchLbank: async (url, options = {}) => {
    const result = await ipcRenderer.invoke("market:lbank-request", {
      url: String(url),
      method: String(options.method || "GET").toUpperCase(),
      headers: options.headers || {},
      body: typeof options.body === "string" ? options.body : "{}"
    });
    return Object.freeze({
      ok: result.ok,
      status: result.status,
      json: async () => JSON.parse(result.bodyText)
    });
  }
}));
