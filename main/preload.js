/* Preload bridge: a small, function-only API. The renderer never gets ipcRenderer or Node. */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel, cb) => { const h = (_e, v) => cb(v); ipcRenderer.on(channel, h); return () => ipcRenderer.removeListener(channel, h); };

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  writeBackup: (json, reason) => ipcRenderer.invoke('backup:write', String(json), String(reason || 'manual')),
  listBackups: () => ipcRenderer.invoke('backup:list'),
  readBackup: name => ipcRenderer.invoke('backup:read', String(name)),
  exportBackup: json => ipcRenderer.invoke('backup:export', String(json)),
  openBackupFile: () => ipcRenderer.invoke('backup:open'),
  openBackupFolder: () => ipcRenderer.invoke('backup:folder'),
  backupDir: () => ipcRenderer.invoke('backup:dir'),
  saveTextFile: (text, suggestedName) => ipcRenderer.invoke('file:saveText', String(text), String(suggestedName || '')),
  openTextFile: () => ipcRenderer.invoke('file:openText'),
  copy: text => ipcRenderer.invoke('clipboard:write', String(text)),
  setMockRunning: on_ => ipcRenderer.send('mock:running', !!on_),
  toggleFullScreen: () => ipcRenderer.send('win:fullscreen-toggle'),
  setFullScreen: on_ => ipcRenderer.send('win:fullscreen', !!on_),
  isFullScreen: () => ipcRenderer.invoke('win:is-fullscreen'),
  onFullScreen: cb => on('fullscreen-changed', v => cb(!!v)),
  setTheme: t => ipcRenderer.send('theme', String(t)),
  setReminder: r => ipcRenderer.send('reminder:set', { on: !!(r && r.on), time: String((r && r.time) || '19:00') }),
  setDueCount: n => ipcRenderer.send('due:count', Number(n) || 0),
  setOpenAtLogin: on_ => ipcRenderer.invoke('login:set', !!on_),
  onNavigate: cb => on('navigate', v => cb(String(v)))
});
