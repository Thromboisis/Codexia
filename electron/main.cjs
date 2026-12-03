const {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  shell,
  Tray,
} = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

let adminWindow = null;
let tray = null;
let serverHandle = null;
let isQuitting = false;
let desktopPrefs = {
  minimizeToTray: true,
  openBrowserOnStartup: true,
  startOnLogin: false,
};

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

function getPrefsPath(userDataDir) {
  return path.join(userDataDir, 'desktop-prefs.json');
}

function loadDesktopPrefs(userDataDir) {
  const prefsFile = getPrefsPath(userDataDir);
  try {
    if (fs.existsSync(prefsFile)) {
      const parsed = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
      desktopPrefs = {
        minimizeToTray: parsed.minimizeToTray !== false,
        openBrowserOnStartup: parsed.openBrowserOnStartup !== false,
        startOnLogin: Boolean(parsed.startOnLogin),
      };
    }
  } catch {
    // keep defaults
  }

  // Sync login item setting on Windows/macOS where Electron natively supports it
  if (process.platform === 'win32' || process.platform === 'darwin') {
    try {
      const loginInfo = app.getLoginItemSettings();
      if (typeof loginInfo?.openAtLogin === 'boolean') {
        desktopPrefs.startOnLogin = loginInfo.openAtLogin;
      }
    } catch {
      // ignore in unsigned dev builds
    }
  }
  return desktopPrefs;
}

function saveDesktopPrefs(userDataDir, partial) {
  desktopPrefs = {
    ...desktopPrefs,
    ...partial,
  };
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(getPrefsPath(userDataDir), JSON.stringify(desktopPrefs, null, 2), 'utf8');
  } catch {
    // non-fatal
  }

  if (
    typeof partial.startOnLogin === 'boolean' &&
    (process.platform === 'win32' || process.platform === 'darwin')
  ) {
    try {
      app.setLoginItemSettings({ openAtLogin: partial.startOnLogin });
    } catch {
      // ignore if restricted by OS policy
    }
  }
  return desktopPrefs;
}

function getLanUrls(port) {
  const urls = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!Array.isArray(entries)) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls.slice(0, 3);
}

function ensureDesktopEnvFile(userDataDir) {
  fs.mkdirSync(userDataDir, { recursive: true });
  const envPath = path.join(userDataDir, '.env');
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(
      envPath,
      [
        '# Codexia Desktop Configuration',
        '# Changes to AI keys or settings are detected automatically when you save (no restart required).',
        '',
        '# Default AI Provider (Google Gemini)',
        'GEMINI_API_KEY=',
        '',
        '# Optional: Universal OpenAI-Compatible Override (OpenAI, OpenRouter, Ollama, LM Studio, etc.)',
        'AI_BASE_URL=',
        'AI_MODEL=',
        'AI_API_KEY=',
        '',
        '# Optional: Network Port & Access Protection (set APP_PASSWORD before port-forwarding; changing PORT requires restart)',
        'PORT=3000',
        'APP_PASSWORD=',
        'LOCK_DATA_DIR=false',
        '',
      ].join('\n'),
      'utf8'
    );
  }
  return envPath;
}

function loadDotEnvIntoProcess(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) {
      line = line.slice(7).trim();
    }
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1).trim();
    }
    if (key && val) {
      process.env[key] = val;
    }
  }
}

async function startEmbeddedServer(userDataDir, envPath) {
  const defaultWikiDir = path.join(app.getPath('documents'), 'CodexiaWiki');
  process.env.NODE_ENV = 'production';
  process.env.CODEXIA_ENV_FILE = envPath;
  process.env.CODEXIA_SETTINGS_FILE = path.join(userDataDir, 'codexia-settings.json');
  process.env.CODEXIA_DEFAULT_DATA_DIR = defaultWikiDir;
  process.env.CODEXIA_EMBEDDED = 'true';

  const appRoot = app.getAppPath();
  const distDir = path.join(appRoot, 'dist');
  const serverEntry = path.join(appRoot, 'dist-server', 'server.mjs');

  const serverModule = await import(pathToFileURL(serverEntry).href);
  const preferredPort = Number(process.env.PORT) || 3000;
  return serverModule.startCodexiaServer({
    port: preferredPort,
    host: '0.0.0.0',
    distDir,
    allowPortFallback: true,
  });
}

function getLocalWikiUrl() {
  const port = serverHandle?.port || 3000;
  return `http://localhost:${port}`;
}

function openWikiInBrowser() {
  void shell.openExternal(getLocalWikiUrl());
}

function hideAdminWindowToTray() {
  if (adminWindow && !adminWindow.isDestroyed()) {
    adminWindow.hide();
  }
  if (process.platform === 'darwin' && app.dock) {
    app.dock.hide();
  }
}

function showAdminWindow() {
  if (process.platform === 'darwin' && app.dock) {
    void app.dock.show();
  }
  if (!adminWindow || adminWindow.isDestroyed()) {
    createAdminWindow();
  }
  if (adminWindow) {
    if (adminWindow.isMinimized()) adminWindow.restore();
    adminWindow.show();
    adminWindow.focus();
    adminWindow.webContents.send('codexia:refresh');
  }
}

function quitServerAndApp() {
  isQuitting = true;
  if (serverHandle && typeof serverHandle.close === 'function') {
    serverHandle.close();
  }
  app.quit();
}

function createSystemTray(envPath) {
  const iconPath = path.join(__dirname, 'icon.png');
  let trayIcon = nativeImage.createFromPath(iconPath);
  if (!trayIcon.isEmpty()) {
    const size = process.platform === 'darwin' ? 18 : 24;
    trayIcon = trayIcon.resize({ width: size, height: size });
  }

  tray = new Tray(trayIcon);
  tray.setToolTip(`Codexia Server — Running on port ${serverHandle?.port || 3000}`);

  const buildMenu = () =>
    Menu.buildFromTemplate([
      {
        label: `Codexia Server (Port ${serverHandle?.port || 3000})`,
        enabled: false,
      },
      { type: 'separator' },
      {
        label: 'Open Wiki in Browser',
        click: () => openWikiInBrowser(),
      },
      {
        label: 'Show Control Panel',
        click: () => showAdminWindow(),
      },
      { type: 'separator' },
      {
        label: 'Open Project Folder',
        click: () => {
          const status = serverHandle?.getStatus();
          if (status?.dataDir && fs.existsSync(status.dataDir)) {
            void shell.openPath(status.dataDir);
          }
        },
      },
      {
        label: 'Open .env Folder',
        click: () => shell.showItemInFolder(envPath),
      },
      {
        label: 'Reload .env Now',
        click: () => {
          serverHandle?.reloadEnv();
          if (adminWindow && !adminWindow.isDestroyed()) {
            adminWindow.webContents.send('codexia:refresh');
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Quit Codexia Server',
        click: () => quitServerAndApp(),
      },
    ]);

  tray.setContextMenu(buildMenu());
  tray.on('click', () => {
    if (process.platform === 'darwin') {
      tray.popUpContextMenu(buildMenu());
    } else if (adminWindow && adminWindow.isVisible()) {
      hideAdminWindowToTray();
    } else {
      showAdminWindow();
    }
  });
  tray.on('double-click', () => {
    showAdminWindow();
  });
}

function createApplicationMenu(envPath) {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { label: 'Hide to Menu Bar', click: () => hideAdminWindowToTray() },
              { type: 'separator' },
              { label: 'Quit Codexia Server', accelerator: 'Command+Q', click: () => quitServerAndApp() },
            ],
          },
        ]
      : []),
    {
      label: 'Server',
      submenu: [
        { label: 'Open Wiki in Browser', click: () => openWikiInBrowser() },
        { label: 'Open .env Folder', click: () => shell.showItemInFolder(envPath) },
        { type: 'separator' },
        { label: 'Hide to Tray', click: () => hideAdminWindowToTray() },
        { label: 'Quit Codexia Server', click: () => quitServerAndApp() },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createAdminWindow() {
  adminWindow = new BrowserWindow({
    width: 560,
    height: 690,
    minWidth: 460,
    minHeight: 540,
    title: 'Codexia Server Control Panel',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#0d1117',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  adminWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        void shell.openExternal(targetUrl);
      }
    } catch {
      // ignore invalid URLs
    }
    return { action: 'deny' };
  });

  void adminWindow.loadFile(path.join(__dirname, 'admin.html'));

  adminWindow.on('minimize', (event) => {
    if (desktopPrefs.minimizeToTray && process.platform === 'win32') {
      event.preventDefault();
      hideAdminWindowToTray();
    }
  });

  adminWindow.on('close', (event) => {
    if (!isQuitting && desktopPrefs.minimizeToTray) {
      event.preventDefault();
      hideAdminWindowToTray();
    }
  });

  adminWindow.on('closed', () => {
    adminWindow = null;
  });
}

function buildPanelPayload() {
  const status = serverHandle ? serverHandle.getStatus() : null;
  const port = serverHandle?.port || 3000;
  return {
    port,
    localUrl: `http://localhost:${port}`,
    lanUrls: getLanUrls(port),
    platform: process.platform,
    supportsLoginItem: process.platform === 'win32' || process.platform === 'darwin',
    prefs: desktopPrefs,
    status,
  };
}

app.on('second-instance', () => {
  showAdminWindow();
});

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  const envPath = ensureDesktopEnvFile(userDataDir);
  loadDotEnvIntoProcess(envPath);
  loadDesktopPrefs(userDataDir);
  createApplicationMenu(envPath);

  ipcMain.handle('codexia-admin:get-status', async () => buildPanelPayload());

  ipcMain.handle('codexia-admin:open-browser', async () => {
    openWikiInBrowser();
    return true;
  });

  ipcMain.handle('codexia-admin:copy-text', async (_event, text) => {
    if (typeof text !== 'string' || !text.trim()) return false;
    clipboard.writeText(text.trim());
    return true;
  });

  ipcMain.handle('codexia-admin:pick-project-folder', async () => {
    const result = await dialog.showOpenDialog(adminWindow || undefined, {
      title: 'Select Codexia Wiki Project Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) {
      return { canceled: true, payload: buildPanelPayload() };
    }
    const targetDir = result.filePaths[0];
    serverHandle?.setProjectFolder(targetDir, true);
    return { canceled: false, payload: buildPanelPayload() };
  });

  ipcMain.handle('codexia-admin:open-project-folder', async () => {
    const status = serverHandle?.getStatus();
    if (!status?.dataDir || !fs.existsSync(status.dataDir)) return false;
    const err = await shell.openPath(status.dataDir);
    return err === '';
  });

  ipcMain.handle('codexia-admin:open-env-folder', async () => {
    shell.showItemInFolder(envPath);
    return envPath;
  });

  ipcMain.handle('codexia-admin:reload-env', async () => {
    serverHandle?.reloadEnv();
    return buildPanelPayload();
  });

  ipcMain.handle('codexia-admin:update-prefs', async (_event, partial) => {
    if (partial && typeof partial === 'object') {
      const safe = {};
      if (typeof partial.minimizeToTray === 'boolean') safe.minimizeToTray = partial.minimizeToTray;
      if (typeof partial.openBrowserOnStartup === 'boolean') {
        safe.openBrowserOnStartup = partial.openBrowserOnStartup;
      }
      if (typeof partial.startOnLogin === 'boolean') safe.startOnLogin = partial.startOnLogin;
      saveDesktopPrefs(userDataDir, safe);
    }
    return buildPanelPayload();
  });

  ipcMain.handle('codexia-admin:hide-to-tray', async () => {
    hideAdminWindowToTray();
    return true;
  });

  ipcMain.handle('codexia-admin:quit', async () => {
    quitServerAndApp();
    return true;
  });

  try {
    serverHandle = await startEmbeddedServer(userDataDir, envPath);
    createSystemTray(envPath);
    createAdminWindow();

    if (desktopPrefs.openBrowserOnStartup) {
      openWikiInBrowser();
    }
  } catch (err) {
    dialog.showErrorBox(
      'Codexia Failed to Start',
      err instanceof Error ? err.message : String(err)
    );
    app.quit();
  }

  app.on('activate', () => {
    showAdminWindow();
  });
});

app.on('window-all-closed', () => {
  // Stay running in system tray unless user explicitly chose Quit or disabled minimizeToTray
  if (isQuitting || !desktopPrefs.minimizeToTray) {
    quitServerAndApp();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (serverHandle && typeof serverHandle.close === 'function') {
    serverHandle.close();
  }
});
