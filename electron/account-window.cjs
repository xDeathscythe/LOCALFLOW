// The LocalFlow account page (Clerk) runs in its own window on the loopback sync host, because Clerk
// needs an http(s) origin. It stays open hidden while signed in to keep the account's computers current.
const { BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');

function createAccountWindow({ manager, isQuitting }) {
  let win = null, origin = '';
  const pageUrl = async () => (process.env.VITE_DEV_SERVER_URL ? new URL('account.html', process.env.VITE_DEV_SERVER_URL).href : (await manager()).accountUrl());
  // Only the account page itself may use the bridge, not sites it navigates to during sign-in.
  const fromAccount = event => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return false;
    try { return new URL(event.senderFrame.url).origin === origin; } catch { return false; }
  };
  const handle = (channel, fn) => ipcMain.handle(channel, async (event, value) => {
    if (!fromAccount(event)) throw new Error('Not allowed.');
    return fn(value);
  });

  handle('account-environment', async () => { const sync = await manager(); return { environment: sync.environment(), status: sync.status() }; });
  handle('account-signed-in', async value => (await manager()).signedIn({ userId: String(value?.userId || ''), account: value?.account || null }));
  handle('account-environments', async value => (await manager()).setEnvironments(Array.isArray(value?.environments) ? value.environments : [], String(value?.userId || '')));
  handle('account-signed-out', async () => (await manager()).signedOut());
  handle('account-hide', async () => { win?.hide(); });

  async function open({ show = true } = {}) {
    const url = await pageUrl();
    origin = new URL(url).origin;
    if (!win || win.isDestroyed()) {
      win = new BrowserWindow({
        width: 480, height: 720, show: false, title: 'LocalFlow account', autoHideMenuBar: true,
        webPreferences: { preload: path.join(__dirname, 'account-preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'persist:localflow-account' },
      });
      // Google refuses sign-in from user agents that name an embedded framework.
      win.webContents.setUserAgent(win.webContents.getUserAgent().replace(/\s(Electron|LocalFlow|localflow)\/\S+/g, ''));
      win.webContents.setWindowOpenHandler(({ url: target }) => { if (/^https?:/i.test(target)) void shell.openExternal(target); return { action: 'deny' }; });
      win.on('close', event => { if (!isQuitting()) { event.preventDefault(); win.hide(); } });
      await win.loadURL(url);
    }
    if (show) { win.show(); win.focus(); }
    return win;
  }
  const send = (channel, value) => { if (win && !win.isDestroyed()) win.webContents.send(channel, value); };

  return {
    open,
    publish: environment => send('account-publish', environment),
    async signOut() { if (win && !win.isDestroyed()) send('account-sign-out'); else await (await manager()).signedOut(); },
    close() { if (win && !win.isDestroyed()) win.destroy(); win = null; },
  };
}

module.exports = { createAccountWindow };
