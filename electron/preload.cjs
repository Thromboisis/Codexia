const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('codexiaDesktop', {
  isDesktop: true,
  pickFolder: () => ipcRenderer.invoke('codexia:pick-folder'),
  openPath: (targetPath) => ipcRenderer.invoke('codexia:open-path', targetPath),
  openConfigFile: () => ipcRenderer.invoke('codexia:open-config-file'),
  getDesktopInfo: () => ipcRenderer.invoke('codexia:get-desktop-info'),
});
