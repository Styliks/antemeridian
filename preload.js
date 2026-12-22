const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('antemeridianData', {
  info: () => ipcRenderer.invoke('data:info'),
  cached: () => ipcRenderer.invoke('data:cached'),
  refresh: opts => ipcRenderer.invoke('data:refresh', opts),
  days: () => ipcRenderer.invoke('data:days'),
  day: d => ipcRenderer.invoke('data:day', d),
  settings: { get: () => ipcRenderer.invoke('settings:get'), set: p => ipcRenderer.invoke('settings:set', p), test: () => ipcRenderer.invoke('settings:test') },
  voice: { status: () => ipcRenderer.invoke('voice:status'), installPiper: () => ipcRenderer.invoke('voice:installPiper'), onProgress: cb => { ipcRenderer.removeAllListeners('voice:progress'); ipcRenderer.on('voice:progress', (e, m) => cb(m)); } },
  exportPdf: (html, name) => ipcRenderer.invoke('export:pdf', html, name),
  onProgress: cb => { ipcRenderer.removeAllListeners('data:progress'); ipcRenderer.on('data:progress', (e, m) => cb(m)); },
  onPartial: cb => { ipcRenderer.removeAllListeners('data:partial'); ipcRenderer.on('data:partial', (e, b) => cb(b)); }
});
contextBridge.exposeInMainWorld('antemeridianTTS', {
  available: () => ipcRenderer.invoke('tts:available'),
  speak: (text, ep, speed) => ipcRenderer.invoke('tts:speak', text, ep, speed),
  epoch: n => ipcRenderer.send('tts:epoch', n)
});
