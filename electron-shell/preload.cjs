const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('selfcryptDesktop', Object.freeze({
  openVault: () => ipcRenderer.invoke('vault:open'),
  saveVault: (bytes) => ipcRenderer.invoke('vault:save', bytes),
}));
