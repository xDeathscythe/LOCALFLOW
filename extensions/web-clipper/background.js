// Talks to LocalFlow on this computer. The connection secret stays in the storage of the extension.
const api = globalThis.browser ?? chrome;
async function request(route, body) {
  const { connection } = await api.storage.local.get('connection'); if (!connection) throw new Error('Connect LocalFlow first.');
  let response; try { response = await fetch(`http://127.0.0.1:${connection.port}/v1/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${connection.token}` }, body: JSON.stringify(body), credentials: 'omit', redirect: 'error' }); } catch { throw new Error('LocalFlow is not running.'); }
  const value = await response.json(); if (!response.ok) throw new Error(value.error || 'LocalFlow could not save this page.'); return value;
}
// Runs inside the page, only after a click on the extension.
function readPage() {
  const selection = getSelection(), holder = document.createElement('div'); for (let index = 0; index < (selection?.rangeCount || 0); index++) holder.append(selection.getRangeAt(index).cloneContents());
  for (const element of holder.querySelectorAll('[href],[src]')) for (const name of ['href', 'src']) if (element.getAttribute(name)) try { element.setAttribute(name, new URL(element.getAttribute(name), document.baseURI).href); } catch { /* Left as it is. */ }
  const canonical = document.querySelector('link[rel=canonical]')?.href; let url = location.href; try { if (canonical && new URL(canonical).host === location.host && new URL(canonical).pathname !== '/') url = canonical; } catch { /* The address bar is right. */ }
  return { url, title: document.title, selection: holder.innerHTML.trim(), html: document.documentElement.outerHTML.slice(0, 30_000_000) };
}
async function capture() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true }); if (!tab?.id || !/^https?:/.test(tab.url || '')) throw new Error('This page cannot be clipped.');
  const [{ result }] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: readPage }); return result;
}
async function handle(message) {
  if (message.type === 'status') { const { connection } = await api.storage.local.get('connection'); return { paired: Boolean(connection) }; }
  if (message.type === 'pair') {
    const code = String(message.code || '').trim(); let value; try { if (!code.startsWith('localflow-clip:') || code.length > 1024) throw 0; value = JSON.parse(atob(code.slice(15).replace(/-/g, '+').replace(/_/g, '/'))); } catch { throw new Error('Paste a clipper code from LocalFlow.'); }
    if (value.version !== 1 || !Number.isInteger(value.port) || value.port < 1024 || value.port > 65535 || !/^[\w-]{43}$/.test(value.secret)) throw new Error('This connection code is invalid.');
    let response; try { response = await fetch(`http://127.0.0.1:${value.port}/v1/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret: value.secret }), credentials: 'omit', redirect: 'error' }); } catch { throw new Error('LocalFlow is not running.'); }
    const reply = await response.json(); if (!response.ok) throw new Error(reply.error); await api.storage.local.set({ connection: { port: value.port, token: reply.token } }); return { paired: true };
  }
  if (message.type === 'disconnect') { await api.storage.local.remove('connection'); return { paired: false }; }
  if (message.type === 'page') return capture();
  if (message.type === 'targets') return request('targets', { query: message.query });
  if (message.type === 'clip') return request('clip', message.clip);
  throw new Error('Unknown request.');
}
api.runtime.onMessage.addListener((message, sender, reply) => {
  // Only pages of this extension (the popup, also when it is opened in a tab); there are no content scripts.
  if (sender.id !== api.runtime.id || !String(sender.url || '').startsWith(api.runtime.getURL(''))) return false;
  handle(message || {}).then(value => reply({ value }), error => reply({ error: error.message })); return true;
});
api.runtime.onInstalled.addListener(() => { api.contextMenus.create({ id: 'selection', title: 'Save selection to LocalFlow', contexts: ['selection'] }); api.contextMenus.create({ id: 'page', title: 'Save page to LocalFlow', contexts: ['page'] }); });
const mark = (text, title) => { void api.action.setBadgeText({ text }); void api.action.setTitle({ title }); setTimeout(() => { void api.action.setBadgeText({ text: '' }); void api.action.setTitle({ title: 'Save to LocalFlow' }); }, 4000); };
// The menu saves to the place used last, without questions.
api.contextMenus.onClicked.addListener(async (info, tab) => {
  try { const [{ result }] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: readPage }), { last } = await request('targets', { query: '' }); const saved = await request('clip', { ...result, html: info.menuItemId === 'selection' ? '' : result.html, mode: info.menuItemId === 'selection' ? 'selection' : 'article', target: last }); mark('✓', `Saved: ${saved.title}`); } catch (error) { mark('!', error.message); }
});
