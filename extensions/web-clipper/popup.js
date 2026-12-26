const api = globalThis.browser ?? chrome, element = id => document.getElementById(id), status = text => { element('status').textContent = text; };
const send = async message => { const reply = await api.runtime.sendMessage(message); if (!reply) throw new Error('Reload the extension and try again.'); if (reply.error) throw new Error(reply.error); return reply.value; };
let page, target = null, timer;
function show(places) {
  const list = element('places'); list.replaceChildren(); const entries = [{ id: null, title: 'Notes (top level)', path: '' }, { id: 'new-links', title: 'New “Web clips” database', path: 'Title, address and date of each clip' }, ...places];
  if (!entries.some(entry => entry.id === target)) target = null;
  for (const entry of entries) { const button = document.createElement('button'), small = document.createElement('small'); button.type = 'button'; button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(entry.id === target)); button.textContent = [entry.icon, entry.title].filter(Boolean).join(' '); small.textContent = [entry.kind === 'database' ? 'Database' : '', entry.path].filter(Boolean).join(' · '); if (small.textContent) button.append(small); button.onclick = () => { target = entry.id; for (const other of list.children) other.setAttribute('aria-selected', String(other === button)); }; list.append(button); }
}
async function load(first) { const { targets, last } = await send({ type: 'targets', query: element('find').value }); if (first) target = last; show(targets); }
async function open() {
  const { paired } = await send({ type: 'status' }); element('pair').hidden = paired; element('clip').hidden = !paired; if (!paired) return;
  page = await send({ type: 'page' }); element('title').value = page.title; if (page.selection) { element('selectionChoice').hidden = false; document.querySelector('[value=selection]').checked = true; } await load(true); element('title').select();
}
const run = async (button, work) => { button.disabled = true; try { await work(); } catch (error) { status(error.message); } finally { button.disabled = false; } };
element('pair').onsubmit = event => { event.preventDefault(); void run(event.submitter, async () => { await send({ type: 'pair', code: element('code').value }); status(''); await open(); }); };
element('find').oninput = () => { clearTimeout(timer); timer = setTimeout(() => load().catch(error => status(error.message)), 150); };
element('disconnect').onclick = event => run(event.target, async () => { await send({ type: 'disconnect' }); status('Disconnected.'); await open(); });
element('clip').onsubmit = event => { event.preventDefault(); void run(element('save'), async () => {
  status('Saving…'); const mode = new FormData(event.target).get('mode') || document.querySelector('[name=mode]:checked').value, title = element('title').value;
  const saved = await send({ type: 'clip', clip: { ...page, html: mode === 'article' || mode === 'page' ? page.html : '', selection: mode === 'selection' ? page.selection : '', title, ownTitle: title !== page.title, mode, target } }); status(`Saved: ${saved.title}${saved.failed ? ` · ${saved.failed} pictures stay on the website` : ''}`); setTimeout(() => window.close(), 1400);
}); };
open().catch(error => status(error.message));
