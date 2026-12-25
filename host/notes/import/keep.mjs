// One note of Google Keep from Google Takeout (Keep/<note>.json beside its pictures, drawings and recordings).
import { escapeHtml } from './html.mjs';

export const isKeepNote = value => Boolean(value && typeof value === 'object' && !Array.isArray(value) && ('textContent' in value || 'listContent' in value) && ('userEditedTimestampUsec' in value || 'createdTimestampUsec' in value || 'isTrashed' in value || 'color' in value));
const time = value => { const number = Number(value) / 1000; return Number.isFinite(number) && number > 0 ? new Date(number).toISOString() : undefined; };
const tones = { RED: 'red', ORANGE: 'orange', YELLOW: 'yellow', GREEN: 'green', TEAL: 'green', BLUE: 'blue', CERULEAN: 'blue', PURPLE: 'purple', PINK: 'pink', BROWN: 'brown', GRAY: 'gray', GREY: 'gray' };

/** attach(filePath, mimetype) returns { url, name } of the file in the export, or null. */
export function keepNote(value, attach) {
  const lost = [], parts = [], state = [value.isPinned && 'Pinned', value.isArchived && 'Archived', value.isTrashed && 'In the Keep trash', tones[String(value.color || '').toUpperCase()] && `Keep color: ${tones[String(value.color).toUpperCase()]}`].filter(Boolean);
  const labels = (value.labels || []).map(label => label?.name).filter(Boolean);
  if (labels.length || state.length) parts.push(`<p>${[...labels.map(label => `#${escapeHtml(label)}`), ...state.map(escapeHtml)].join(' ')}</p>`);
  // Newer exports carry the formatting beside the plain text.
  if (value.textContentHtml) parts.push(value.textContentHtml);
  else if (value.textContent) parts.push(String(value.textContent).split(/\n{2,}/).map(part => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`).join(''));
  if (value.listContent?.length) parts.push(`<ul data-type="taskList">${value.listContent.map(entry => `<li data-type="taskItem" data-checked="${Boolean(entry.isChecked)}">${entry.textHtml || `<p>${escapeHtml(entry.text || '')}</p>`}</li>`).join('')}</ul>`);
  for (const file of value.attachments || []) {
    const found = attach(String(file.filePath || ''), String(file.mimetype || '')); if (!found) { lost.push(`its file ${file.filePath || 'without a name'} is missing from the export`); continue; }
    const type = String(file.mimetype || '');
    parts.push(type.startsWith('image/') ? `<img src="${escapeHtml(found.url)}" alt="${escapeHtml(found.name)}">` : `<a data-type="attachment" data-kind="${type.startsWith('audio/') ? 'audio' : type.startsWith('video/') ? 'video' : type === 'application/pdf' ? 'pdf' : 'file'}" href="${escapeHtml(found.url)}">${escapeHtml(found.name)}</a>`);
  }
  for (const entry of value.annotations || []) if (entry?.url) parts.push(`<div data-type="bookmark" data-url="${escapeHtml(entry.url)}" data-title="${escapeHtml(entry.title || entry.url)}"${entry.description ? ` data-description="${escapeHtml(entry.description)}"` : ''}><a href="${escapeHtml(entry.url)}">${escapeHtml(entry.title || entry.url)}</a></div>`);
  if ((value.sharees || []).length) lost.push('who it was shared with was not taken over');
  const title = String(value.title || '').replace(/\s+/g, ' ').trim() || String(value.textContent || '').split('\n')[0].trim() || value.listContent?.[0]?.text || '';
  return { html: parts.join(''), title, createdAt: time(value.createdTimestampUsec), updatedAt: time(value.userEditedTimestampUsec), lost };
}
