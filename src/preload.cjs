const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("shalomCast", {
  getConfig: () => ipcRenderer.invoke("shalomcast:get-config"),
  minimize: () => ipcRenderer.invoke("shalomcast:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("shalomcast:toggle-maximize"),
  close: () => ipcRenderer.invoke("shalomcast:close"),
  toggleTop: () => ipcRenderer.invoke("shalomcast:toggle-top"),
  openTextFile: () => ipcRenderer.invoke("shalomcast:open-text-file"),
  saveTextFile: (options) => ipcRenderer.invoke("shalomcast:save-text-file", options),
  saveBinaryFile: (options) => ipcRenderer.invoke("shalomcast:save-binary-file", options),
  selectAudioFile: () => ipcRenderer.invoke("shalomcast:select-audio-file"),
  openExternal: (url) => ipcRenderer.invoke("shalomcast:open-external", url),
  copyText: (text) => ipcRenderer.invoke("shalomcast:copy-text", text),
});
