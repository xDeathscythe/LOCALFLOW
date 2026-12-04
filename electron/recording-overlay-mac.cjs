const { BrowserWindow, ipcMain } = require('electron');
const { join } = require('node:path');

function createRecordingOverlay(size, stop) {
  const window = new BrowserWindow({
    ...size, show: false, frame: false, transparent: true, focusable: false,
    resizable: false, alwaysOnTop: true, hasShadow: false,
    webPreferences: { preload: join(__dirname, 'recording-overlay-preload.cjs'), sandbox: true },
  });
  let state;
  const sync = () => {
    if (!state || window.webContents.isLoadingMainFrame()) return;
    const { x, y, visible } = state;
    window.setPosition(x, y);
    window.webContents.send('recording-pill-state', state);
    if (visible && !window.isVisible()) window.showInactive();
    if (!visible && window.isVisible()) window.hide();
  };
  const handleStop = event => { if (event.sender === window.webContents) stop(); };
  ipcMain.on('recording-pill-stop', handleStop);
  window.on('closed', () => ipcMain.removeListener('recording-pill-stop', handleStop));
  window.webContents.on('did-finish-load', sync);
  window.loadFile(join(__dirname, 'recording-overlay-mac.html'));
  return {
    update(next) { state = next; sync(); },
    close() { if (!window.isDestroyed()) window.destroy(); },
  };
}
module.exports = { createRecordingOverlay };
