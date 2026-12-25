// One note of an Evernote export (.enex) as HTML. Evernote writes checklists, code blocks and the tasks of version 10 in
// its own way; links between notes name a note ID the export does not contain, so they are matched by the note title.
import { createHash } from 'node:crypto';
import { documentOf, escapeHtml } from './html.mjs';
import { child, children, find, textOf } from './xml.mjs';

const mimeExtension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/mp4': 'm4a', 'video/mp4': 'mp4', 'text/plain': 'txt' };
export const evernoteTime = value => { const match = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(String(value || '').trim()); return match ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}.000Z` : undefined; };
/** The address a link to another note gets until all notes are known. */
export const titleKey = title => `enote-${createHash('sha256').update(String(title).trim().replace(/\s+/g, ' ').toLowerCase()).digest('hex').slice(0, 24)}`;
const noteLink = /^(evernote:\/\/\/view\/|https?:\/\/(?:share|www)\.evernote\.com\/(?:note\/|shard\/[^/]+\/(?:nl|sh)\/))/i;
const styleOf = element => element.getAttribute('style') || '';
const day = (time, zone) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: zone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(time)); } catch { return time.slice(0, 10); } };
const shown = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** note: the parsed <note>. store(name, data) keeps a file and returns its address. Returns { html, lost: [] }. */
export function evernoteNote(note, store) {
  const lost = [], resources = new Map(), used = new Set();
  for (const resource of children(note, 'resource')) {
    const data = Buffer.from(textOf(child(resource, 'data')).replace(/\s/g, ''), 'base64'), type = textOf(child(resource, 'mime')).trim(), key = createHash('md5').update(data).digest('hex');
    const file = textOf(find(resource, 'file-name')).trim() || `${key.slice(0, 12)}.${mimeExtension[type] || 'bin'}`;
    resources.set(key, { type, name: file, url: store(`${key.slice(0, 8)}-${file.replace(/[/\\]/g, '_')}`, data) });
  }
  const source = textOf(child(note, 'content')).replace(/<\?xml[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>/g, '').replace(/<(en-media|en-todo|en-crypt)\b([^>]*?)\s*\/>/g, '<$1$2></$1>').replace(/<(\/?)en-note\b/g, '<$1div');
  const document = documentOf(source), all = selector => [...document.body.querySelectorAll(selector)];
  for (const media of all('en-media')) {
    const file = resources.get(media.getAttribute('hash')); if (!file) { media.remove(); continue; } used.add(media.getAttribute('hash'));
    const node = document.createElement(file.type.startsWith('image/') ? 'img' : 'a');
    if (node.localName === 'img') { node.setAttribute('src', file.url); const width = parseFloat(media.getAttribute('width')); if (width > 1 && !/width:\s*auto/i.test(styleOf(media))) node.setAttribute('width', String(Math.round(width))); }
    else { node.setAttribute('data-type', 'attachment'); node.setAttribute('data-kind', file.type === 'application/pdf' ? 'pdf' : file.type.startsWith('audio/') ? 'audio' : file.type.startsWith('video/') ? 'video' : 'file'); node.setAttribute('href', file.url); node.textContent = file.name; }
    media.replaceWith(node);
  }
  // Checklists of Evernote 10, and the older boxes in front of a line.
  for (const list of all('ul, ol')) if (/--en-todo:\s*true/.test(styleOf(list))) {
    const next = document.createElement('ul'); next.setAttribute('data-type', 'taskList');
    for (const item of [...list.children]) { item.setAttribute('data-type', 'taskItem'); item.setAttribute('data-checked', String(/--en-checked:\s*true/.test(styleOf(item)))); item.removeAttribute('style'); next.append(item); }
    list.replaceWith(next);
  }
  for (const list of all('ul, ol')) { const items = [...list.children]; if (items.length && items.every(item => item.localName === 'li' && item.querySelector(':scope > en-todo'))) { list.setAttribute('data-type', 'taskList'); for (const item of items) { const box = item.querySelector(':scope > en-todo'); item.setAttribute('data-type', 'taskItem'); item.setAttribute('data-checked', String(box.getAttribute('checked') === 'true')); box.remove(); } if (list.localName === 'ol') { const next = document.createElement('ul'); for (const { name, value } of [...list.attributes]) next.setAttribute(name, value); next.append(...list.childNodes); list.replaceWith(next); } } }
  for (const box of all('en-todo')) {
    if (!box.isConnected) continue; const line = box.closest('div,p,li') || box.parentElement, done = box.getAttribute('checked') === 'true'; box.remove();
    const list = document.createElement('ul'), entry = document.createElement('li'); list.setAttribute('data-type', 'taskList'); entry.setAttribute('data-type', 'taskItem'); entry.setAttribute('data-checked', String(done)); entry.append(...line.childNodes); list.append(entry);
    if (line === document.body.firstElementChild && line.localName === 'div') line.append(list); else line.replaceWith(list);
  }
  // Code blocks: a <div> whose style says so, one line per inner <div>.
  for (const block of all('div')) {
    if (!block.isConnected || !/-en-codeblock:\s*true/.test(styleOf(block))) continue;
    const lines = []; const walk = node => { for (const part of node.childNodes) { if (part.nodeType === 3) { if (!lines.length) lines.push(''); lines[lines.length - 1] += part.textContent; } else if (part.localName === 'br') lines.push(''); else if (part.localName === 'div' || part.localName === 'p') { if (lines.length && lines.at(-1) !== '') lines.push(''); walk(part); lines.push(''); } else walk(part); } };
    walk(block); while (lines.length && lines.at(-1) === '') lines.pop();
    const language = (styleOf(block).match(/--en-codeblockLanguage:\s*([^;]+)/)?.[1] || '').trim().toLowerCase().replace(/\s+/g, ''), pre = document.createElement('pre'), code = document.createElement('code');
    if (language && language !== 'plaintext') code.setAttribute('class', `language-${language}`); code.textContent = lines.join('\n').replace(/\u00a0/g, ' '); pre.append(code); block.replaceWith(pre);
  }
  for (const element of all('[style*="-evernote-highlight"]')) element.setAttribute('style', 'background-color: #cb912f33');
  // Encrypted text can only be opened with its password in Evernote.
  for (const secret of all('en-crypt')) { const box = document.createElement('aside'); box.setAttribute('data-type', 'callout'); box.setAttribute('data-icon', '🔒'); box.innerHTML = `<p>Encrypted text${secret.getAttribute('hint') ? ` (hint: ${escapeHtml(secret.getAttribute('hint'))})` : ''}. Decrypt it in Evernote and export again to bring it over.</p>`; secret.replaceWith(box); lost.push('encrypted text could not be taken over; only Evernote can open it'); }
  for (const anchor of all('a[href]')) if (noteLink.test(anchor.getAttribute('href'))) { anchor.setAttribute('data-evernote', anchor.getAttribute('href')); anchor.setAttribute('href', `localflow-note://${titleKey(anchor.textContent)}`); }
  // Tasks of Evernote 10 are stored beside the note; their group marks where they stand.
  const tasks = children(note, 'task').map(task => ({ title: textOf(child(task, 'title')).trim() || 'Untitled task', done: textOf(child(task, 'taskStatus')).trim() === 'completed', flag: textOf(child(task, 'taskFlag')).trim() === 'true', weight: textOf(child(task, 'sortWeight')).trim(), group: textOf(child(task, 'taskGroupNoteLevelID')).trim(), due: evernoteTime(textOf(child(task, 'dueDate'))), zone: textOf(child(task, 'timeZone')).trim(), reminder: Boolean(child(task, 'reminder')) }));
  const render = list => `<ul data-type="taskList">${list.sort((a, b) => a.weight < b.weight ? -1 : a.weight > b.weight ? 1 : 0).map(task => { const date = task.due && day(task.due, task.zone); return `<li data-type="taskItem" data-checked="${task.done}"><p>${escapeHtml(task.title)}${date ? ` <span data-type="mention" data-kind="date" data-value="${escapeHtml(JSON.stringify({ start: date, end: null }))}">${shown(date)}</span>` : ''}${task.flag ? ' <strong>(flagged)</strong>' : ''}</p></li>`; }).join('')}</ul>`;
  const groups = new Map(); for (const task of tasks) groups.set(task.group, [...(groups.get(task.group) || []), task]);
  for (const holder of all('div')) {
    if (!holder.isConnected || !/--en-task-group:\s*true/.test(styleOf(holder))) continue; const id = styleOf(holder).match(/--en-id:\s*([^;]+)/)?.[1]?.trim(), list = groups.get(id);
    if (list) { holder.outerHTML = render(list); groups.delete(id); } else holder.remove();
  }
  const rest = [...groups.values()].flat(); if (rest.length) document.body.insertAdjacentHTML('beforeend', `<h3>Tasks</h3>${render(rest)}`);
  if (tasks.some(task => task.reminder)) lost.push('reminders of its tasks could not be taken over');
  const attributes = child(note, 'note-attributes');
  if (textOf(child(attributes, 'reminder-time')).trim()) lost.push('its reminder could not be taken over');
  const tags = children(note, 'tag').map(tag => textOf(tag).trim()).filter(Boolean), url = textOf(child(attributes, 'source-url')).trim(), extra = [...resources].filter(([key]) => !used.has(key));
  const html = `${tags.length ? `<p>${tags.map(tag => `#${escapeHtml(tag)}`).join(' ')}</p>` : ''}${url ? `<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>` : ''}${document.body.innerHTML}${extra.map(([, file]) => file.type.startsWith('image/') ? `<img src="${file.url}" alt="${escapeHtml(file.name)}">` : `<a data-type="attachment" href="${file.url}">${escapeHtml(file.name)}</a>`).join('')}`;
  return { html, lost, createdAt: evernoteTime(textOf(child(note, 'created'))), updatedAt: evernoteTime(textOf(child(note, 'updated'))) };
}
