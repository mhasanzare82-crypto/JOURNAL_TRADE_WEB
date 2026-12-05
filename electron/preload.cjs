"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("lbankPrivate", Object.freeze({
  listAccounts: () => ipcRenderer.invoke("lbank-private:list-accounts"),
  saveAccount: (input) => ipcRenderer.invoke("lbank-private:save-account", {
    name: String(input && input.name || ""),
    apiKey: String(input && input.apiKey || ""),
    secretKey: String(input && input.secretKey || "")
  }),
  setActiveAccount: (id) => ipcRenderer.invoke("lbank-private:set-active-account", String(id || "")),
  deleteAccount: (id) => ipcRenderer.invoke("lbank-private:delete-account", String(id || "")),
  testConnection: (id) => ipcRenderer.invoke("lbank-private:test-connection", String(id || "")),
  testNetwork: () => ipcRenderer.invoke("lbank-private:network-diagnostics")
}));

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
