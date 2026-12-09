'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('woodshed', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (data) => ipcRenderer.invoke('settings:set', data),
  getLibrary: () => ipcRenderer.invoke('library:get'),
  saveLibrary: (data) => ipcRenderer.invoke('library:set', data),
  scanLibrary: (root) => ipcRenderer.invoke('library:scan', root),
  readFile: (absPath) => ipcRenderer.invoke('file:read', absPath),
  pcmMeta: (key, sizeBytes, mtimeMs) => ipcRenderer.invoke('pcm:meta', key, sizeBytes, mtimeMs),
  pcmChannel: (key, c) => ipcRenderer.invoke('pcm:channel', key, c),
  pcmPut: (key, meta, c, bytes) => ipcRenderer.invoke('pcm:put', key, meta, c, bytes),
  getWaveform: (key) => ipcRenderer.invoke('waveform:get', key),
  setWaveform: (key, b64) => ipcRenderer.invoke('waveform:set', key, b64),
  chooseFolder: (current) => ipcRenderer.invoke('dialog:chooseFolder', current),
  applyHotkeys: (bindings) => ipcRenderer.invoke('hotkeys:apply', bindings),
  suspendHotkeys: () => ipcRenderer.invoke('hotkeys:suspend'),
  onHotkey: (cb) => {
    const handler = (_e, action) => cb(action);
    ipcRenderer.on('hotkey', handler);
    return () => ipcRenderer.off('hotkey', handler);
  },
});
