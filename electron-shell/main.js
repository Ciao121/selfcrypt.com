import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { randomUUID } from 'node:crypto';
import { open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const START_URL = 'https://selfcrypt.com';
const ALLOWED_HOSTS = new Set(['selfcrypt.com', 'www.selfcrypt.com']);
const PRELOAD_PATH = fileURLToPath(new URL('./preload.cjs', import.meta.url));

let activeWindow;
let selectedVaultPath;
let saveQueue = Promise.resolve();

function isAllowedUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function isTrustedSender(event) {
  return event.sender === activeWindow?.webContents &&
    event.senderFrame === activeWindow.webContents.mainFrame &&
    isAllowedUrl(event.senderFrame.url);
}

async function openVault(event) {
  if (!isTrustedSender(event)) throw new Error('Untrusted vault request.');
  const result = await dialog.showOpenDialog(activeWindow, {
    title: 'Open vault',
    properties: ['openFile'],
    filters: [{ name: 'Selfcrypt vault', extensions: ['vault'] }],
  });
  if (result.canceled || result.filePaths.length !== 1) return null;
  const path = result.filePaths[0];
  const bytes = await readFile(path);
  selectedVaultPath = path;
  return { name: basename(path), bytes };
}

function saveVault(event, bytes) {
  if (!isTrustedSender(event)) return Promise.reject(new Error('Untrusted vault request.'));
  if (!selectedVaultPath) return Promise.reject(new Error('No vault file is open.'));
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) return Promise.reject(new Error('Invalid vault data.'));
  const path = selectedVaultPath;
  const snapshot = Buffer.from(bytes);
  const write = async () => {
    const temporaryPath = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporaryPath, snapshot, { flag: 'wx' });
      const handle = await open(temporaryPath, 'r+');
      try { await handle.sync(); } finally { await handle.close(); }
      await rename(temporaryPath, path);
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => {});
      throw error;
    } finally {
      snapshot.fill(0);
    }
  };
  const result = saveQueue.then(write, write);
  saveQueue = result.catch(() => {});
  return result;
}

ipcMain.handle('vault:open', openVault);
ipcMain.handle('vault:save', saveVault);

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 900,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      preload: PRELOAD_PATH
    }
  });

  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedUrl(url)) event.preventDefault();
    else if (activeWindow === window) selectedVaultPath = undefined;
  });
  window.webContents.on('will-redirect', (event, url) => {
    if (!isAllowedUrl(url)) event.preventDefault();
  });
  window.webContents.on('will-frame-navigate', (event, url) => {
    if (!isAllowedUrl(url)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.loadURL(START_URL);
  activeWindow = window;
  window.on('closed', () => {
    if (activeWindow === window) {
      activeWindow = undefined;
      selectedVaultPath = undefined;
    }
  });
}

app.whenReady().then(() => {
  app.on('web-contents-created', (_event, contents) => {
    contents.session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
