import { Node, mergeAttributes } from '@tiptap/core';
import CodeBlock from '@tiptap/extension-code-block';
import Image from '@tiptap/extension-image';
import { assetUrl } from '../../../lib/asset-url';
import { registerBox, writeBox } from './markdown';

const mediaAttributes = { caption: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('data-caption'), renderHTML: (attrs: Record<string, unknown>) => attrs.caption ? { 'data-caption': attrs.caption } : {} }, align: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('data-align'), renderHTML: (attrs: Record<string, unknown>) => attrs.align ? { 'data-align': attrs.align } : {} } };

const attr = (name: string, json = false) => ({ default: null, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); if (!json) return value; try { return JSON.parse(value || 'null'); } catch { return null; } }, renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: json ? JSON.stringify(attrs[name]) : attrs[name] } : {} });
const linkText = (text: unknown) => String(text || 'Untitled').replace(/[[\]\\]/g, '\\$&');

registerBox('table-of-contents', { node: 'tableOfContents', atom: true, attributes: ['tone', 'textTone', 'blockId'] });
export const TableOfContents = Node.create({
  name: 'tableOfContents', group: 'block', atom: true, draggable: true, parseHTML: () => [{ tag: 'div[data-type="table-of-contents"]' }, { tag: 'nav.table_of_contents' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'table-of-contents' })],
  renderMarkdown: node => writeBox('table-of-contents', node.attrs, ''),
});

registerBox('breadcrumb', { node: 'breadcrumb', atom: true, attributes: ['blockId'] });
export const Breadcrumb = Node.create({
  name: 'breadcrumb', group: 'block', atom: true, draggable: true, parseHTML: () => [{ tag: 'div[data-type="breadcrumb"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'breadcrumb' })],
  renderMarkdown: node => writeBox('breadcrumb', node.attrs, ''),
});

registerBox('page-link', { node: 'pageLink', atom: true, attributes: ['id', 'label', 'blockId'] });
export const PageLink = Node.create({
  name: 'pageLink', group: 'block', atom: true, draggable: true, addAttributes: () => ({ id: { ...attr('id'), default: '' }, label: attr('label') }), parseHTML: () => [{ tag: 'div[data-type="page-link"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'page-link' }), ['a', { href: `localflow-note://${node.attrs.id}` }, node.attrs.label || 'Untitled']],
  renderMarkdown: node => writeBox('page-link', node.attrs, `[${linkText(node.attrs?.label)}](localflow-note://${node.attrs?.id})`),
});

export const Tabs = Node.create({ name: 'tabs', group: 'block', content: 'tab{1,20}', defining: true, isolating: true, parseHTML: () => [{ tag: 'div[data-type="tabs"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tabs' }), 0], renderMarkdown: (node, helpers) => writeBox('tabs', node.attrs, helpers.renderChildren(node.content || [], '\n\n')) });
export const Tab = Node.create({ name: 'tab', content: 'block+', defining: true, isolating: true, addAttributes: () => ({ title: { ...attr('title'), default: 'Tab' }, icon: attr('icon') }), parseHTML: () => [{ tag: 'div[data-type="tab"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tab' }), 0], renderMarkdown: (node, helpers) => writeBox('tab', node.attrs, helpers.renderChildren(node.content || [], '\n\n')) });

registerBox('button', { node: 'buttonBlock', atom: true, attributes: ['label', 'icon', 'color', 'actions', 'blockId'] });
export const ButtonBlock = Node.create({
  name: 'buttonBlock', group: 'block', atom: true, draggable: true, addAttributes: () => ({ label: attr('label'), icon: attr('icon'), color: attr('color'), actions: attr('actions', true), fresh: { default: null, rendered: false } }), parseHTML: () => [{ tag: 'div[data-type="button"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'button' }), node.attrs.label || 'Button'], renderMarkdown: node => writeBox('button', node.attrs, String(node.attrs?.label || 'Button')),
});

export const SyncedBlock = Node.create<{ openNote?: (id: string) => void }>({
  name: 'syncedBlock', group: 'block', content: 'block*', atom: true, draggable: true, addOptions: () => ({ openNote: undefined }),
  addAttributes: () => ({ sourceId: { default: '', parseHTML: element => element.getAttribute('data-source-id'), renderHTML: attrs => ({ 'data-source-id': attrs.sourceId }) } }), parseHTML: () => [{ tag: 'div[data-type="synced-block"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'synced-block' }), 0],
  renderMarkdown: (node, helpers) => node.content?.length ? writeBox('synced-block', node.attrs, helpers.renderChildren(node.content, '\n\n')) : `<div data-type="synced-block" data-source-id="${String(node.attrs?.sourceId || '').replace(/[^\w-]/g, '')}"></div>`,
});
registerBox('synced-block', { node: 'syncedBlock', attributes: ['sourceId', 'blockId'], build: (attrs, content) => ({ type: 'syncedBlock', attrs, content }), read: element => ({ sourceId: element['data-source-id'] || '' }) });

registerBox('ai', { node: 'aiBlock', attributes: ['prompt', 'at', 'blockId'] });
export const AiBlock = Node.create({ name: 'aiBlock', group: 'block', content: 'block+', defining: true, isolating: true, draggable: true, addAttributes: () => ({ prompt: attr('prompt'), at: attr('at') }), parseHTML: () => [{ tag: 'div[data-type="ai"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'ai' }), 0], renderMarkdown: (node, helpers) => writeBox('ai', node.attrs, helpers.renderChildren(node.content || [], '\n\n')) });

registerBox('code', { node: 'codeBlock', tag: 'figure', attributes: ['caption', 'wrap', 'lineNumbers', 'view', 'blockId'], build: (attrs, content) => ({ ...content[0], type: 'codeBlock', attrs: { ...content[0]?.attrs, ...attrs }, content: content[0]?.type === 'codeBlock' ? content[0].content : undefined }) });
const flag = (name: string, initial: unknown) => ({ default: initial, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); return value === null ? initial : value === 'true' ? true : value === 'false' ? false : value; }, renderHTML: (attrs: Record<string, unknown>) => { const value = attrs[name]; return value === null || value === undefined ? {} : { [`data-${name}`]: String(value) }; } });
export const NoteCode = CodeBlock.extend({
  addAttributes() { return { ...this.parent?.(), wrap: flag('wrap', null), caption: flag('caption', null), view: flag('view', null), lineNumbers: { ...flag('lineNumbers', null), parseHTML: element => element.getAttribute('data-linenumbers') === 'true' || null } }; },
  renderMarkdown(node, helpers, context) {
    const code = node.content?.map(child => child.text || '').join('') || '', fence = '`'.repeat(Math.max(3, ...[...code.matchAll(/`{3,}/g)].map(match => match[0].length + 1))), plain = `${fence}${node.attrs?.language || ''}\n${code}\n${fence}`; void helpers; void context;
    const { caption, wrap, lineNumbers, view } = node.attrs || {}; return caption || wrap || lineNumbers || view ? writeBox('code', node.attrs, plain) : plain;
  },
}).configure({ enableTabIndentation: true, tabSize: 2, HTMLAttributes: {} });

registerBox('attachment', { node: 'attachment', atom: true, attributes: ['href', 'title', 'kind', 'size', 'width', 'height', 'caption', 'align', 'blockId'] });

export const Attachment = Node.create({
  name: 'attachment', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ href: { default: '' }, title: { default: 'Attachment' }, ...Object.fromEntries(['kind', 'size', 'width', 'height'].map(name => [name, { default: null, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); return name === 'kind' ? value : Number(value) || null; }, renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: attrs[name] } : {} }])), ...mediaAttributes }),
  parseHTML: () => [{ tag: 'a[data-type="attachment"]', priority: 2000, getAttrs: element => ({ href: element.getAttribute('href'), title: element.textContent }) }],
  renderHTML: ({ node, HTMLAttributes }) => ['a', mergeAttributes(HTMLAttributes, { 'data-type': 'attachment', href: node.attrs.href, title: null }), node.attrs.title],
  renderMarkdown: node => {
    const { kind, size, width, height, caption, align, title, href } = node.attrs || {}, link = `[${String(title).replace(/[[\]]/g, '\\$&')}](${href})`;
    return kind || size || width || height || caption || align ? writeBox('attachment', node.attrs, link) : link;
  },
});

registerBox('image', { node: 'image', tag: 'figure', atom: true, attributes: ['src', 'alt', 'title', 'width', 'height', 'caption', 'align', 'link', 'crop', 'mask', 'blockId'] });

export const NoteImage = Image.extend({
  addAttributes() {
    const json = (name: string) => ({ default: null, parseHTML: (element: HTMLElement) => { try { return JSON.parse(element.getAttribute(`data-${name}`) || 'null'); } catch { return null; } }, renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: JSON.stringify(attrs[name]) } : {} });
    const text = (name: string) => ({ default: null, parseHTML: (element: HTMLElement) => element.getAttribute(`data-${name}`), renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: attrs[name] } : {} });
    return { ...this.parent?.(), src: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('data-asset-src') || element.getAttribute('src'), renderHTML: (attrs: Record<string, string>) => ({ src: assetUrl(attrs.src), 'data-asset-src': attrs.src }) }, ...mediaAttributes, link: text('link'), mask: text('mask'), crop: json('crop') };
  },
  renderMarkdown(node, helpers) {
    const { caption, align, link, crop, mask, width } = node.attrs || {}, plain = (Image.config.renderMarkdown as (node: unknown, helpers: unknown) => string)(node, helpers);
    return caption || align || link || crop || mask || width ? writeBox('image', node.attrs, plain) : plain;
  },
});
const data = (name: string, number = false) => ({ default: null, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); return number ? Number(value) || null : value; }, renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: attrs[name] } : {} });

registerBox('bookmark', { node: 'bookmark', atom: true, attributes: ['url', 'title', 'description', 'image', 'icon', 'site', 'caption', 'align', 'width', 'blockId'] });
registerBox('embed', { node: 'embed', atom: true, attributes: ['url', 'width', 'height', 'caption', 'align', 'blockId'] });

export const Bookmark = Node.create({
  name: 'bookmark', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ url: { default: '', parseHTML: element => element.getAttribute('data-url') }, title: data('title'), description: data('description'), image: data('image'), icon: data('icon'), site: data('site'), width: data('width', true), ...mediaAttributes }),
  parseHTML: () => [{ tag: 'div[data-type="bookmark"]' }, { tag: 'a.bookmark', priority: 2000, getAttrs: element => ({ url: element.getAttribute('href'), title: element.querySelector('.bookmark-title')?.textContent || null, description: element.querySelector('.bookmark-description')?.textContent || null }) }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'bookmark', 'data-url': node.attrs.url }), ['a', { href: node.attrs.url }, node.attrs.title || node.attrs.url]],
  renderMarkdown: node => writeBox('bookmark', node.attrs, `[${String(node.attrs?.title || node.attrs?.url).replace(/[[\]]/g, '\\$&')}](${node.attrs?.url})`),
});
export const EmbedBlock = Node.create({
  name: 'embed', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ url: { default: '', parseHTML: element => element.getAttribute('data-url') }, width: data('width', true), height: data('height', true), ...mediaAttributes }),
  parseHTML: () => [{ tag: 'div[data-type="embed"]' }, { tag: 'iframe[src]', getAttrs: element => { const src = element.getAttribute('src') || ''; return /^https?:\/\//i.test(src) ? { url: src } : false; } }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'embed', 'data-url': node.attrs.url }), ['a', { href: node.attrs.url }, node.attrs.url]],
  renderMarkdown: node => writeBox('embed', node.attrs, `<${node.attrs?.url}>`),
});

registerBox('html', { node: 'htmlBlock', atom: true, attributes: ['src', 'height', 'width', 'caption', 'align', 'blockId'] });

export const HtmlBlock = Node.create({
  name: 'htmlBlock', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ src: { default: null, parseHTML: element => element.getAttribute('data-src'), renderHTML: attrs => attrs.src ? { 'data-src': attrs.src } : {} }, height: { default: null, parseHTML: element => Number(element.getAttribute('data-height')) || null, renderHTML: attrs => attrs.height ? { 'data-height': attrs.height } : {} }, width: { default: null, parseHTML: element => Number(element.getAttribute('data-width')) || null, renderHTML: attrs => attrs.width ? { 'data-width': attrs.width } : {} }, ...mediaAttributes }),
  parseHTML: () => [{ tag: 'div[data-type="html"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'html' }), 'Interactive block'],
  renderMarkdown: node => writeBox('html', node.attrs, node.attrs?.src ? `[Interactive block](${node.attrs.src})` : ''),
});

registerBox('meeting', { node: 'meetingBlock', attributes: ['meetingId', 'blockId'] });

export const MeetingBlock = Node.create({
  name: 'meetingBlock', group: 'block', content: 'block+', defining: true, isolating: true, draggable: true,
  addAttributes: () => ({ meetingId: { default: null, parseHTML: element => element.getAttribute('data-meeting-id'), renderHTML: attrs => attrs.meetingId ? { 'data-meeting-id': attrs.meetingId } : {} } }),
  parseHTML: () => [{ tag: 'div[data-type="meeting"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'meeting' }), 0],
  renderMarkdown: (node, helpers) => writeBox('meeting', node.attrs, helpers.renderChildren(node.content || [], '\n\n')),
});

registerBox('database-embed',{node:'databaseEmbed',atom:true,attributes:['id','label','blockId']});

export const DatabaseEmbed=Node.create({name:'databaseEmbed',group:'block',atom:true,
  addOptions:()=>({openNote:undefined as undefined|((id:string)=>void)}),
  addAttributes:()=>({id:{default:'',parseHTML:element=>element.getAttribute('data-id')||element.querySelector('a[href^="localflow-note://"]')?.getAttribute('href')?.slice('localflow-note://'.length)},label:{default:'Database',parseHTML:element=>element.getAttribute('data-label')||element.querySelector('.collection-title')?.textContent||'Database'}}),
  parseHTML:()=>[{tag:'div[data-type="database-embed"]',getAttrs:element=>({id:element.getAttribute('data-id'),label:element.getAttribute('data-label')})},{tag:'div.collection-content',getAttrs:element=>{const href=element.querySelector('a[href^="localflow-note://"]')?.getAttribute('href');return href?{id:href.slice('localflow-note://'.length),label:element.querySelector('.collection-title')?.textContent||'Database'}:false;}}],
  renderHTML:({node,HTMLAttributes})=>['div',mergeAttributes(HTMLAttributes,{'data-type':'database-embed','data-id':node.attrs.id,'data-label':node.attrs.label}),['a',{href:`localflow-note://${node.attrs.id}`},node.attrs.label]],
  renderMarkdown:node=>writeBox('database-embed',node.attrs,`[${String(node.attrs?.label||'Database').replace(/[[\]\\]/g,'\\$&')}](localflow-note://${node.attrs?.id})`),
});
