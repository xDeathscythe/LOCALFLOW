const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel, callback) => {
  const listener = (_event, value) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

// Exposed only on the loopback account page; the main process also checks the sender's origin.
if (/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(location.origin)) {
  contextBridge.exposeInMainWorld('localflowAccount', {
    environment: () => ipcRenderer.invoke('account-environment'),
    signedIn: value => ipcRenderer.invoke('account-signed-in', value),
    environments: value => ipcRenderer.invoke('account-environments', value),
    signedOut: () => ipcRenderer.invoke('account-signed-out'),
    hide: () => ipcRenderer.invoke('account-hide'),
    onPublish: callback => listen('account-publish', callback),
    onSignOut: callback => listen('account-sign-out', callback),
  });
}
