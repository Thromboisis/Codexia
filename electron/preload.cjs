const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('codexiaAdmin', {
  getStatus: () => ipcRenderer.invoke('codexia-admin:get-status'),
  openBrowser: () => ipcRenderer.invoke('codexia-admin:open-browser'),
  copyText: (text) => ipcRenderer.invoke('codexia-admin:copy-text', text),
  pickProjectFolder: () => ipcRenderer.invoke('codexia-admin:pick-project-folder'),
  openProjectFolder: () => ipcRenderer.invoke('codexia-admin:open-project-folder'),
  openEnvFolder: () => ipcRenderer.invoke('codexia-admin:open-env-folder'),
  reloadEnv: () => ipcRenderer.invoke('codexia-admin:reload-env'),
  updatePrefs: (partial) => ipcRenderer.invoke('codexia-admin:update-prefs', partial),
  checkUpdates: () => ipcRenderer.invoke('codexia-admin:check-updates'),
  openReleasePage: () => ipcRenderer.invoke('codexia-admin:open-release-page'),
  hideToTray: () => ipcRenderer.invoke('codexia-admin:hide-to-tray'),
  quit: () => ipcRenderer.invoke('codexia-admin:quit'),
  onRefresh: (callback) => {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('codexia:refresh', () => callback());
  },
});
