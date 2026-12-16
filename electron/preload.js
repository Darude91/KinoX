// Brug tussen de web-app en Windows: externe spelers (VLC, mpv, …) starten en vinden.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('kdNative', {
  detectPlayers: () => ipcRenderer.invoke('kd:detectPlayers'),
  browsePlayer: () => ipcRenderer.invoke('kd:browsePlayer'),
  openPlayer: opts => ipcRenderer.invoke('kd:openPlayer', opts),
  recStart: o => ipcRenderer.invoke('kd:recStart', o),
  recStop: id => ipcRenderer.invoke('kd:recStop', id),
  recFolder: () => ipcRenderer.invoke('kd:recFolder'),
  onRecEnd: cb => ipcRenderer.on('kd:recend', (_e, d) => cb(d)),
  subReady: o => ipcRenderer.invoke('kd:subReady', o),
  setEmbedSw: on => ipcRenderer.invoke('kd:embedSw', !!on),
  onPlayerExit: cb => ipcRenderer.on('kd:playerexit', (_e, d) => cb(d)),
  onNotice: cb => ipcRenderer.on('kd:notice', (_e, m) => cb(m)),
  download: o => ipcRenderer.invoke('kd:download', o),
  pauseDownload: id => ipcRenderer.invoke('kd:dlpause', id),
  removeDownload: id => ipcRenderer.invoke('kd:dlremove', id),
  openDownloads: () => ipcRenderer.invoke('kd:dlfolder'),
  onDownloadProgress: cb => ipcRenderer.on('kd:dlprogress', (_e, d) => cb(d)),
  castDevices: () => ipcRenderer.invoke('kd:castDevices'),
  castStart: o => ipcRenderer.invoke('kd:castStart', o),
  castControl: o => ipcRenderer.invoke('kd:castControl', o),
  onCastState: cb => ipcRenderer.on('kd:caststate', (_e, d) => cb(d)),
});
