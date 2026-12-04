const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('recordingOverlay', {
  onState: callback => ipcRenderer.on('recording-pill-state', (_event, state) => callback(state)),
  stop: () => ipcRenderer.send('recording-pill-stop'),
});
