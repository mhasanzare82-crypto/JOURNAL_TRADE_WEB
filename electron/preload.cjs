"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("journalDesktop", Object.freeze({
  isDesktop: true,
  loadJournal: () => ipcRenderer.invoke("journal:load"),
  saveJournal: state => ipcRenderer.invoke("journal:save", state),
  requestMarket: request => ipcRenderer.invoke("market:request", request),
  getVersion: () => ipcRenderer.invoke("app:version")
}));
