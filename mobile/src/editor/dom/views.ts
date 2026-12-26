import { type Editor, type NodeViewRendererProps } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import type { Assets } from './assets';
import { mentionText, type MentionAttrs } from '~/src/components/notes/blocks/mention-schema';
import type { Ask } from './mount';
import type { Views } from './schema';

type Host = { readPicture?(url: string): void; ask(value: Ask): void; breadcrumb(): string; assets: Assets; /** False on locked pages, true while reading a page that can be written. */ canEdit(): boolean };
const make = (tag: string, attributes: Record<string, unknown> = {}, ...children: (globalThis.Node | string)[]) => {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value != null && value !== false) element.setAttribute(name, String(value));
  element.append(...children); return element;
};
const glyph = (path: string) => { const span = make('span', { class: 'glyph', 'aria-hidden': 'true' }); span.innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>`; return span; };
const CHEVRON = 'm9 18 6-6-6-6', TICK = 'm5.5 12.5 4.2 4.2L18.5 7.5';
const DATABASE = 'M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18';
const FILE = 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7zM14 2v5h6';
const SYNCED = 'M21 12a9 9 0 0 0-15.5-6.2L3 8M3 3v5h5M3 12a9 9 0 0 0 15.5 6.2L21 16M21 21v-5h-5';

/** Changes one attribute without moving the caret or asking for the keyboard. */
const setAttribute = ({ view }: Editor, at: number | undefined, name: string, value: unknown) => { if (at !== undefined) view.dispatch(view.state.tr.setNodeAttribute(at, name, value)); };
/** True when only `free` attributes differ, so the element can stay. */
const sameLook = (a: Node, b: Node, ...free: string[]) => a.type === b.type && Object.keys(a.attrs).every(name => free.includes(name) || JSON.stringify(a.attrs[name]) === JSON.stringify(b.attrs[name]));

/** A quiet row for something that lives on its own page. `mount.ts` opens it from its data attributes. */
const row = (icon: string, text: (node: Node) => string, target: (node: Node) => Record<string, string>) => ({ node }: NodeViewRendererProps) =>
  ({ dom: make('div', { class: 'row', role: 'link', contenteditable: 'false', dir: 'auto', ...target(node) }, glyph(icon), make('span', {}, text(node)), glyph(CHEVRON)) });

// A card never runs desktop buttons, HTML or embedded scripts.
const card = (title: string, ...fields: string[]) => ({ node }: NodeViewRendererProps) => {
  const { attrs } = node;
  const dom = make('div', { class: 'blockCard', contenteditable: 'false', dir: 'auto', 'data-type': node.type.name,
    'data-link': /^https?:\/\//i.test(attrs.url) ? attrs.url : null }, make('strong', {}, title));
  for (const key of fields) if (attrs[key]) dom.append(make('div', {}, String(attrs[key])));
  return { dom };
};
const section = (title: string, field: string) => ({ node, HTMLAttributes }: NodeViewRendererProps) => {
  const content = make('div'), label = [title, node.attrs[field]].filter(Boolean).join(' · ');
  const dom = make('div', { ...HTMLAttributes, class: 'blockCard', dir: 'auto' }, make('strong', { contenteditable: 'false' }, label), content);
  return { dom, contentDOM: content };
};

export const phoneViews = (host: Host): Views => ({
  bookmark: card('Bookmark', 'title', 'description', 'url', 'caption'),
  embed: card('Embedded page', 'url', 'caption'),
  htmlBlock: card('Interactive HTML · Open on computer', 'caption'),
  buttonBlock: card('Button · Run on computer', 'label'),
  pageLink: row(FILE, node => node.attrs.label || 'Untitled', node => ({ 'data-page': node.attrs.id })),
  aiBlock: section('AI', 'prompt'), meetingBlock: section('Meeting notes', 'meetingId'), tab: section('', 'title'),
  breadcrumb: () => ({ dom: make('div', { class: 'blockCard', contenteditable: 'false' }, host.breadcrumb()) }),
  tableOfContents: ({ editor }) => {
    const dom = make('nav', { class: 'blockCard', contenteditable: 'false' });
    const paint = () => {
      dom.replaceChildren(make('strong', {}, 'Table of contents'));
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== 'heading') return;
        const button = make('button', { type: 'button' }, node.textContent || 'Heading');
        button.onclick = () => (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ block: 'center' });
        dom.append(button);
      });
    };
    paint(); editor.on('update', paint);
    return { dom, ignoreMutation: () => true, destroy: () => { editor.off('update', paint); } };
  },
  codeBlock: ({ node, HTMLAttributes }) => {
    const code = make('code'), dom = make('div', {}, make('small', {}, node.attrs.language || 'Code'), make('pre', HTMLAttributes, code));
    if (node.attrs.caption) dom.append(make('small', {}, node.attrs.caption));
    return { dom, contentDOM: code };
  },
  callout: ({ node, HTMLAttributes, getPos }) => {
    const icon = node.attrs.icon, button = make('button', { type: 'button', 'aria-label': 'Callout icon', contenteditable: 'false' }, !icon || icon === 'none' ? '+' : icon);
    if (/^(localflow-asset|https?):/.test(icon)) {
      const image = make('img', { alt: 'Icon', width: 20, height: 20 }) as HTMLImageElement;
      button.replaceChildren(image); void host.assets.show(image, icon).catch(() => { button.textContent = '◆'; });
    }
    button.onclick = () => { if (host.canEdit()) host.ask({ kind: 'icon', value: icon || '', at: getPos() }); };
    const content = make('div'), dom = make('aside', { ...HTMLAttributes, 'data-type': 'callout', dir: 'auto' }, button, content);
    return { dom, contentDOM: content, stopEvent: event => button.contains(event.target as globalThis.Node) };
  },
  mention: ({ node, getPos }) => {
    const attrs = node.attrs as MentionAttrs, date = attrs.kind === 'date';
    const dom = make('span', { class: 'mention', contenteditable: 'false', 'data-kind': attrs.kind });
    const label = make('span', { 'data-page': attrs.kind === 'page' && attrs.id, 'data-link': attrs.kind === 'link' && attrs.url }, mentionText(attrs));
    dom.append(label);
    if (!attrs.template) {
      const edit = make('button', { type: 'button', 'aria-label': date ? 'Edit date' : 'Edit mention' }, '✎');
      edit.onclick = () => { if (host.canEdit()) host.ask({ kind: date ? 'date' : 'mention', value: date ? attrs.value?.start?.slice(0, 10) || '' : attrs.label || '', at: getPos() }); };
      if (!['page', 'link'].includes(attrs.kind)) label.onclick = event => { event.stopPropagation(); edit.click(); };
      dom.append(edit);
    }
    return { dom, ignoreMutation: () => true };
  },
  taskItem: ({ node, HTMLAttributes, getPos, editor }) => {
    const box = make('input', { type: 'checkbox' }) as HTMLInputElement, content = make('div', { class: 'taskText' });
    const label = make('label', { contenteditable: 'false' }, box, glyph(TICK)), dom = make('li', { ...HTMLAttributes, 'data-type': 'taskItem' }, label, content);
    const paint = () => { box.checked = node.attrs.checked; dom.dataset.checked = String(node.attrs.checked); box.setAttribute('aria-label', node.firstChild?.textContent || 'To-do'); };
    // The box never takes the focus, so the keyboard stays as it is, open or closed.
    label.addEventListener('mousedown', event => event.preventDefault());
    box.addEventListener('change', () => { if (host.canEdit()) setAttribute(editor, getPos(), 'checked', box.checked); else box.checked = node.attrs.checked; });
    paint();
    return { dom, contentDOM: content, stopEvent: event => label.contains(event.target as globalThis.Node), ignoreMutation: change => change.type !== 'selection' && !content.contains(change.target), update: next => { if (!sameLook(node, next, 'checked')) return false; node = next; paint(); return true; } };
  },
  details: ({ node, HTMLAttributes, getPos, editor }) => {
    const { open: _open, ...attributes } = HTMLAttributes, button = make('button', { type: 'button', contenteditable: 'false' }, glyph(CHEVRON)), content = make('div');
    const dom = make('div', { ...attributes, 'data-type': 'details', dir: 'auto' }, button, content);
    const paint = (open: boolean) => { dom.classList.toggle('is-open', open); button.setAttribute('aria-expanded', String(open)); button.setAttribute('aria-label', `${open ? 'Close' : 'Open'} ${node.firstChild?.textContent || 'toggle'}`); };
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', event => { event.stopPropagation(); if (host.canEdit()) setAttribute(editor, getPos(), 'open', !node.attrs.open); else paint(!dom.classList.contains('is-open')); });
    paint(node.attrs.open);
    return { dom, contentDOM: content, stopEvent: event => button.contains(event.target as globalThis.Node), ignoreMutation: change => change.type !== 'selection' && (change.target === dom || !content.contains(change.target)), update: next => { if (!sameLook(node, next, 'open')) return false; const moved = next.attrs.open !== node.attrs.open; node = next; if (moved) paint(node.attrs.open); return true; } };
  },
  detailsContent: ({ HTMLAttributes }) => { const dom = make('div', { ...HTMLAttributes, 'data-type': 'detailsContent' }); return { dom, contentDOM: dom }; },
  image: ({ node, HTMLAttributes }) => {
    const { src, alt, title, width, height } = node.attrs, image = make('img', { alt: alt ?? '', title }) as HTMLImageElement, { src: _src, ...attributes } = HTMLAttributes;
    const dom = make('div', { ...attributes, width: null, height: null, class: 'picture', contenteditable: 'false' }, image);
    if (host.readPicture && typeof src === 'string' && src.startsWith('localflow-asset:')) {
      const button = make('button', { type: 'button', class: 'readPicture', 'aria-label': 'Select text, links or QR codes in picture' }, 'Read text');
      button.addEventListener('click', event => { event.stopPropagation(); host.readPicture?.(src); });
      dom.append(button);
    }
    if (node.attrs.caption) dom.append(make('small', {}, node.attrs.caption));
    if (width) dom.style.width = `${width}px`;
    if (width && height) dom.style.aspectRatio = `${width} / ${height}`;
    const load = () => { dom.dataset.state = 'loading'; host.assets.show(image, src ?? '').then(() => { dom.dataset.state = 'shown'; }, () => { dom.dataset.state = 'missing'; }); };
    dom.dataset.state = 'loading';
    dom.addEventListener('click', event => { if (dom.dataset.state === 'missing') { event.stopPropagation(); load(); } });
    const forget = host.assets.whenNear(dom, load);
    return { dom, ignoreMutation: () => true, destroy: forget };
  },
  pageIcon: ({ node }) => {
    const image = make('img', { alt: node.attrs.alt }) as HTMLImageElement, dom = make('span', { class: 'pageIcon' }, image);
    host.assets.show(image, node.attrs.src).catch(() => { dom.textContent = node.attrs.alt; });
    return { dom, ignoreMutation: () => true };
  },
  databaseEmbed: row(DATABASE, node => node.attrs.label || 'Database', node => ({ 'data-page': node.attrs.id })),
  syncedBlock: row(SYNCED, node => node.textContent ? 'Synced block · ' + node.textBetween(0, node.content.size, ' ') : 'Synced block, open its page', node => ({ 'data-page': node.attrs.sourceId })),
  attachment: row(FILE, node => [node.attrs.title, node.attrs.caption].filter(Boolean).join(' · '), node => ({ 'data-link': node.attrs.href })),
});
