// Bridge for the first-start window (setup.html): only the few calls it needs.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('setup', {
  info: () => ipcRenderer.invoke('setup-info'),
  browse: () => ipcRenderer.invoke('setup-browse'),
  check: (folder) => ipcRenderer.invoke('setup-check', folder),
  agents: () => ipcRenderer.invoke('setup-agents'),
  start: (data) => ipcRenderer.invoke('setup-start', data),   // { folder, prefs }
  quit: () => ipcRenderer.invoke('setup-quit')
});
