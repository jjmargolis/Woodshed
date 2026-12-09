'use strict';
const { app, BrowserWindow, ipcMain, dialog, globalShortcut } = require('electron');
const fsp = require('fs/promises');
const path = require('path');
const { JsonStore } = require('./store');
const { scan } = require('./library');
const hotkeys = require('./hotkeys');
const schema = require('./schema');
const { PcmCache } = require('./pcm-cache');

const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'data');

const settings = new JsonStore({
  file: path.join(DATA_DIR, 'settings.json'),
  defaults: schema.SETTINGS_DEFAULTS,
  migrations: schema.SETTINGS_MIGRATIONS,
  fillDefaults: true,
});
const library = new JsonStore({
  file: path.join(DATA_DIR, 'library.json'),
  defaults: schema.LIBRARY_DEFAULTS,
  migrations: schema.LIBRARY_MIGRATIONS,
  backupDir: path.join(DATA_DIR, 'backups'),
});

// Cached waveform shapes (1200 quantised peaks per track) so the timeline draws before decoding.
const waveforms = new JsonStore({
  file: path.join(DATA_DIR, 'waveforms.json'),
  defaults: { schemaVersion: 1, peaks: {} },
});

let pcm = null; // created after settings load (cap comes from settings)
let win = null;

function createWindow() {
  const b = settings.get().windowBounds || {};
  win = new BrowserWindow({
    width: b.width || 1100,
    height: b.height || 750,
    x: b.x,
    y: b.y,
    minWidth: 960,
    minHeight: 680,
    title: 'Woodshed',
    backgroundColor: '#EAE2D0',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win.loadFile(path.join(ROOT, 'dist', 'renderer', 'index.html'));
  const saveBounds = () => {
    if (!win || win.isMaximized() || win.isMinimized()) return;
    settings.update((s) => { s.windowBounds = win.getBounds(); });
  };
  win.on('resize', saveBounds);
  win.on('move', saveBounds);
  win.on('closed', () => { win = null; });
}

ipcMain.handle('settings:get', () => settings.get());
ipcMain.handle('settings:set', (_e, data) => settings.set(data));
ipcMain.handle('library:get', () => library.get());
ipcMain.handle('library:set', (_e, data) => library.set(data));
ipcMain.handle('library:scan', (_e, root) => scan(root));
// Audio bytes go over IPC because fetch() cannot read file:// URLs from the renderer.
ipcMain.handle('file:read', (_e, absPath) => {
  if (!/\.mp3$/i.test(absPath)) throw new Error('Only .mp3 files can be read');
  return fsp.readFile(absPath);
});
ipcMain.handle('pcm:meta', (_e, key, sizeBytes, mtimeMs) => pcm.meta(key, sizeBytes, mtimeMs));
ipcMain.handle('pcm:channel', (_e, key, c) => pcm.channel(key, c));
ipcMain.handle('pcm:put', (_e, key, meta, c, bytes) => pcm.putChannel(key, meta, c, bytes));
ipcMain.handle('waveform:get', (_e, key) => waveforms.get().peaks[key] || null);
ipcMain.handle('waveform:set', (_e, key, b64) => waveforms.update((w) => { w.peaks[key] = b64; }));
ipcMain.handle('dialog:chooseFolder', async (_e, current) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], defaultPath: current || undefined });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('hotkeys:apply', (_e, bindings) =>
  hotkeys.apply(bindings, (action) => { if (win) win.webContents.send('hotkey', action); }));
ipcMain.handle('hotkeys:suspend', () => hotkeys.suspend());

app.whenReady().then(() => {
  try {
    settings.load();
    library.load();
    waveforms.load();
    pcm = new PcmCache(path.join(DATA_DIR, 'pcm'), (settings.get().pcmCacheMB || 1024) * 1024 * 1024);
  } catch (err) {
    dialog.showErrorBox('Woodshed could not read its data files', err.message);
    app.quit();
    return;
  }
  createWindow();
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  settings.flushSync();
  library.flushSync();
  waveforms.flushSync();
});
