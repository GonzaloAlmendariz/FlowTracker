"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// Keep the renderer bridge deliberately data-only. Privileged desktop features
// must be added as narrow, validated IPC methods instead of exposing Electron or
// Node primitives to the React application.
contextBridge.exposeInMainWorld(
  "flowTrackerDesktop",
  Object.freeze({
    isElectron: true,
    platform: process.platform,
    provisionPersonalSync: (request) => ipcRenderer.invoke("flowtracker:provision-personal-sync", request),
    accountRequest: (request) => ipcRenderer.invoke("flowtracker:account-request", request)
  })
);
