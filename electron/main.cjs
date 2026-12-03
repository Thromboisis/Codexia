const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let mainWindow = null;
let serverHandle = null;

function ensureDesktopEnvFile(userDataDir) {
  fs.mkdirSync(userDataDir, { recursive: true });
  const envPath = path.join(userDataDir, '.env');
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(
      envPath,
      [
        '# Codexia Desktop Configuration',
        '# Restart Codexia after editing this file.',
        '',
        '# Default AI Provider (Google Gemini)',
        'GEMINI_API_KEY=',
        '',
        '# Optional: Universal OpenAI-Compatible Override (OpenAI, OpenRouter, Ollama, LM Studio, etc.)',
        'AI_BASE_URL=',
        'AI_MODEL=',
        'AI_API_KEY=',
        '',
        '# Optional: Network Port & Access Protection (set APP_PASSWORD before port-forwarding)',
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
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function startEmbeddedServer(userDataDir) {
  const defaultWikiDir = path.join(app.getPath('documents'), 'CodexiaWiki');
  process.env.NODE_ENV = 'production';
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
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Open Configuration (.env) Folder',
          click: () => {
            shell.showItemInFolder(envPath);
          },
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 820,
    minHeight: 600,
    title: 'Codexia',
    backgroundColor: '#0d1117',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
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

  void mainWindow.loadURL(url);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  const envPath = ensureDesktopEnvFile(userDataDir);
  loadDotEnvIntoProcess(envPath);
  createApplicationMenu(envPath);

  // Register strictly-scoped native desktop IPC bridges
  ipcMain.handle('codexia:pick-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Select Codexia Wiki Project Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('codexia:open-path', async (_event, targetPath) => {
    if (typeof targetPath !== 'string' || !targetPath.trim()) return false;
    const resolved = path.resolve(targetPath);
    if (!fs.existsSync(resolved)) return false;
    const err = await shell.openPath(resolved);
    return err === '';
  });

  ipcMain.handle('codexia:open-config-file', async () => {
    shell.showItemInFolder(envPath);
    return envPath;
  });

  ipcMain.handle('codexia:get-desktop-info', async () => ({
    configFile: envPath,
    port: serverHandle?.port || 3000,
  }));

  try {
    serverHandle = await startEmbeddedServer(userDataDir);
    const localUrl = `http://127.0.0.1:${serverHandle.port}`;
    createMainWindow(localUrl);
  } catch (err) {
    dialog.showErrorBox(
      'Codexia Failed to Start',
      err instanceof Error ? err.message : String(err)
    );
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverHandle) {
      createMainWindow(`http://127.0.0.1:${serverHandle.port}`);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (serverHandle && typeof serverHandle.close === 'function') {
    serverHandle.close();
  }
});
