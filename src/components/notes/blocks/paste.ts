import type { Editor, JSONContent } from '@tiptap/core';
import { Fragment, Slice, type Node as ProseNode } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import type { EditorView } from '@tiptap/pm/view';
import { isItem, withoutIdentity } from './block-ops';

const markdownLine = /^(#{1,6} \S|\s*([-*+]|\d+[.)]) \S|\s*- \[[ xX]\] |> \S|```|~~~|\|.+\|\s*$|(-{3,}|\*{3,})\s*$|\$\$\s*$)/, markdownInline = /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)|(^|\s)`[^`\n]+`|~~[^~\n]+~~/;
export const looksLikeMarkdown = (text: string) => { const lines = text.split('\n'); return lines.some(line => markdownLine.test(line)) || markdownInline.test(text); };
/** HTML without any structure of its own, for example Markdown copied out of a code editor. */
const bareHtml = (html: string) => !/<(p|h[1-6]|ul|ol|li|table|blockquote|a|img|strong|b|em|i|code|details|hr)[\s>]/i.test(html);
export const isWebAddress = (text: string) => /^https?:\/\/[^\s<>"]+$/i.test(text);
export const isPageLink = (text: string) => /^localflow-note:\/\/[\w-]{1,100}(?:[?#][\w=&-]{1,150})?$/.test(text);

function listLevels(root: HTMLElement) {
  // Word writes lists as plain paragraphs with "mso-list:l0 level2 lfo1".
  const document = root.ownerDocument; let stack: { level: number; list: HTMLElement }[] = [];
  for (const paragraph of [...root.querySelectorAll<HTMLElement>('p')]) {
    const level = Number(/mso-list:[^;]*level(\d)/i.exec(paragraph.getAttribute('style') || '')?.[1]) || 0; if (!level) { stack = []; continue; }
    const mark = paragraph.querySelector<HTMLElement>('span[style*="mso-list:Ignore"],span[style*="mso-list: Ignore"]'), ordered = /^\s*(\d+|[a-z]{1,3}|[ivx]+)[.)]/i.test(mark?.textContent || ''); mark?.remove();
    const connected = stack.length && stack[0].list.nextElementSibling === paragraph; if (!connected) stack = []; while (stack.length && stack.at(-1)!.level > level) stack.pop();
    if (!stack.length || stack.at(-1)!.level < level) { const list = document.createElement(ordered ? 'ol' : 'ul'); if (stack.length) stack.at(-1)!.list.lastElementChild!.append(list); else paragraph.before(list); stack.push({ level, list }); }
    const item = document.createElement('li'), body = document.createElement('p'); body.append(...paragraph.childNodes); item.append(body); stack.at(-1)!.list.append(item); paragraph.remove();
  }
}
/** Rich text from web pages, Word and Google Docs without their styling; content of LocalFlow passes untouched. */
export function cleanHtml(html: string): string {
  if (/data-pm-slice/.test(html)) return html;
  const document = new DOMParser().parseFromString(html.replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '').replace(/<\/?(o|w|m|v|st1):[^>]*>/gi, ''), 'text/html'), { body } = document;
  for (const math of body.querySelectorAll('.katex-display,.katex')) { const latex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent; if (!latex || !math.isConnected) continue; const block = math.matches('.katex-display'), node = document.createElement(block ? 'div' : 'span'); node.setAttribute('data-type', block ? 'block-math' : 'inline-math'); node.setAttribute('data-latex', latex.trim()); math.replaceWith(node); }
  body.querySelectorAll('script,style,meta,link,title,svg,button,noscript,template,iframe:not([src]),[hidden],[aria-hidden=true]').forEach(element => element.remove());
  listLevels(body);
  for (const element of [...body.querySelectorAll<HTMLElement>('*')]) {
    const style = element.getAttribute('style') || '', of = (name: string) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(style)?.[1].trim().toLowerCase() || '';
    if (/^docs-internal-guid/.test(element.id)) { element.replaceWith(...element.childNodes); continue; }
    if (element.matches('li[role=checkbox],li[aria-checked]')) { element.setAttribute('data-checked', String(element.getAttribute('aria-checked') === 'true')); element.setAttribute('data-type', 'taskItem'); element.parentElement?.setAttribute('data-type', 'taskList'); element.querySelectorAll('img').forEach(image => image.remove()); }
    if (element.localName === 'span' || element.localName === 'font') {
      const weight = of('font-weight'), wraps = [...(weight === 'bold' || Number(weight) >= 600 ? ['strong'] : []), ...(of('font-style') === 'italic' ? ['em'] : []), ...(/underline/.test(of('text-decoration')) && !element.closest('a') ? ['u'] : []), ...(/line-through/.test(of('text-decoration')) ? ['s'] : []), ...(/^(courier|consolas|menlo|monaco|"?roboto mono|"?source code)/.test(of('font-family')) ? ['code'] : [])];
      let inner: HTMLElement = element; for (const name of wraps) { const wrap = document.createElement(name); wrap.append(...inner.childNodes); inner.append(wrap); inner = wrap; }
    }
    const align = of('text-align'); element.removeAttribute('style'); element.removeAttribute('class'); if (/^(center|right|justify)$/.test(align) && /^(p|h[1-6])$/.test(element.localName)) element.style.textAlign = align;
    if (element.localName === 'p' && !element.textContent!.trim() && !element.querySelector('img,br,span[data-type]')) element.remove();
  }
  // <pre> keeps its language.
  const original = new DOMParser().parseFromString(html, 'text/html'), languages = [...original.querySelectorAll('pre')].map(pre => /language-([\w+#-]+)/.exec(pre.innerHTML.slice(0, 400) + pre.className)?.[1]);
  body.querySelectorAll('pre').forEach((pre, index) => { if (languages[index]) { let code = pre.querySelector('code'); if (!code) { code = document.createElement('code'); code.append(...pre.childNodes); pre.append(code); } code.className = `language-${languages[index]}`; } });
  return body.innerHTML;
}
export function markdownSlice(editor: Editor, text: string): Slice | null {
  const content = editor.markdown!.parse(text.replace(/\r\n?/g, '\n')).content; if (!content?.length) return null;
  const fragment = Fragment.fromJSON(editor.schema, content), open = (node: ProseNode | null | undefined) => node?.type.name === 'paragraph' ? 1 : 0;
  return new Slice(fragment, open(fragment.firstChild), open(fragment.lastChild));
}
export type PasteOffer = { url: string; from: number; to: number; page: boolean; /** the short text shown for a long address */ shown?: string; block?: { pageId: string; blockId: string } };
const known = (doc: ProseNode) => { const ids = new Set<string>(); doc.descendants(node => { if (node.attrs.blockId) ids.add(node.attrs.blockId); }); return ids; };
/** Copies get their own identity; blocks that were cut keep links and comments. */
export function pastedSlice(slice: Slice, view: EditorView): Slice {
  let marked = false; slice.content.descendants(node => { if (node.attrs.blockId || node.marks.some(mark => mark.type.name === 'comment')) marked = true; return !marked; }); if (!marked) return slice;
  const ids = known(view.state.doc); let copied = false; slice.content.descendants(node => { if (node.attrs.blockId && ids.has(node.attrs.blockId)) copied = true; }); if (!copied) return slice;
  const nodes: ProseNode[] = []; slice.content.forEach(node => { nodes.push(withoutIdentity(node)); }); return new Slice(Fragment.from(nodes), slice.openStart, slice.openEnd);
}
/** Other programs receive Markdown when whole blocks are copied, plain words when it is a part of one line. */
export function clipboardText(editor: Editor, slice: Slice): string {
  const { content } = slice, plain = () => content.textBetween(0, content.size, '\n', leaf => leaf.type.spec.leafText?.(leaf) || (leaf.type.name === 'hardBreak' ? '\n' : ''));
  const first = content.firstChild; if (!first || first.isInline || content.childCount === 1 && first.isTextblock && slice.openStart > 0 || ['tableRow', 'tableCell', 'tableHeader'].includes(first.type.name)) return plain();
  try { const nodes = content.toJSON() as JSONContent[]; return editor.markdown!.serialize({ type: 'doc', content: isItem(first.type.name) ? [{ type: first.type.name === 'taskItem' ? 'taskList' : 'bulletList', content: nodes }] : nodes }).trim(); } catch { return plain(); }
}
/** A long address as a short text: example.com/…/last-part. Short ones stay as they are. */
export function shortAddress(url: string) {
  if (url.length <= 48) return url; let parsed: URL; try { parsed = new URL(url); } catch { return url; }
  const host = parsed.host.replace(/^www\./, ''), parts = parsed.pathname.split('/').filter(Boolean), last = decodeURIComponent(parts.at(-1) || '').replace(/\.(html?|php|aspx?)$/i, ''), tail = last.length > 30 ? `${last.slice(0, 29)}…` : last;
  return !parts.length ? host : parts.length === 1 ? `${host}/${tail}` : `${host}/…/${tail}`;
}
/** Handles text; true when it was inserted. Links offer their choices afterwards through `offer`. */
export function pasteText(editor: Editor, view: EditorView, event: ClipboardEvent, offer: (value: PasteOffer) => void): boolean {
  const data = event.clipboardData; if (!data) return false; const text = data.getData('text/plain'), html = data.getData('text/html'), trimmed = text.trim(), { state } = view, { selection, schema } = state;
  if (selection.$from.parent.type.spec.code || (view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey) return false;
  const lines = trimmed.split(/\s*\n\s*/);
  if (lines.length > 1 && lines.every(isPageLink)) { const nodes = lines.map(line => schema.nodes.pageLink.create({ id: line.slice('localflow-note://'.length) })); view.dispatch(state.tr.replaceSelection(new Slice(Fragment.from(nodes), 0, 0)).setMeta('paste', true).scrollIntoView()); return true; }
  const page = isPageLink(trimmed);
  if (page || isWebAddress(trimmed)) {
    const mark = schema.marks.link.create({ href: trimmed }); if (!selection.empty && selection.$from.sameParent(selection.$to) && selection.$from.parent.inlineContent) { view.dispatch(state.tr.addMark(selection.from, selection.to, mark).setMeta('paste', true)); return true; }
    if (!selection.$from.parent.inlineContent) return false; const from = selection.from, tr = state.tr;
    if (page) { tr.replaceSelectionWith(schema.nodes.mention.create({ kind: 'page', id: trimmed.slice('localflow-note://'.length) }), false); } else tr.replaceSelectionWith(schema.text(trimmed, [mark]), false);
    const to = page ? from + 1 : from + trimmed.length; tr.removeStoredMark(schema.marks.link); view.dispatch(tr.setMeta('paste', true).scrollIntoView());
    // A long address is shown short at once; the first undo brings back the whole address.
    const short = page ? trimmed : shortAddress(trimmed);
    if (short !== trimmed) { const next = view.state.tr.insertText(short, from, to).addMark(from, from + short.length, mark).removeStoredMark(schema.marks.link); view.dispatch(closeHistory(next).setMeta('paste', true)); offer({ url: trimmed, from, to: from + short.length, page, shown: short }); return true; }
    offer({ url: trimmed, from, to, page }); return true;
  }
  if (trimmed && (!html || bareHtml(html)) && !data.getData('vscode-editor-data') && looksLikeMarkdown(text)) { const slice = markdownSlice(editor, text); if (slice) { view.dispatch(state.tr.replaceSelection(slice).setMeta('paste', true).scrollIntoView()); return true; } }
  return false;
}
