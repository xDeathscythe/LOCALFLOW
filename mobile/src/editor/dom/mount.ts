import { createDocument, getSchema } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { Selection } from '@tiptap/pm/state';
import { Editor } from '@tiptap/react';
import type { Command, EditorPage, EditorState, PageChange } from '../contract';
import { createAssets, type LoadAsset } from './assets';
import { pick, picked, readState, release, runCommand, setLink, slashRange } from './commands';
import { createDictation, dictationPlugin } from './dictation';
import { createGestures } from './gestures';
import { phoneSchema } from './schema';
import { createKeeper, morph } from './sync';
import { phoneViews } from './views';

const REPORT_AFTER = 350, UNTITLED = 'Untitled';
export type Ask = { kind: 'link' | 'math'; value: string; at?: number };
export type SurfaceHost = {
  elements: { page: HTMLElement; title: HTMLTextAreaElement; body: HTMLElement; tail: HTMLElement; scroller(): Element };
  topInset: number;
  onChange(value: PageChange): unknown; onState(state: EditorState): void; onCopy(html: string): void;
  openPage(id: string): void; openLink(url: string): void; loadAsset: LoadAsset; ask(question: Ask | null): void;
};

/** What a page says, in the order the desktop looks for it. */
const contentOf = (page: EditorPage) => page.document ? { content: page.document as object, contentType: 'json' as const } : page.html ? { content: page.html, contentType: 'html' as const } : { content: page.content, contentType: 'markdown' as const };

export function mountSurface(first: EditorPage, writable: boolean, host: SurfaceHost) {
  const { page, title, body, tail, scroller } = host.elements;
  let latest = first, canWrite = writable, writing = false, timer = 0, slash: string | null = null, said = '', later: EditorPage | null = null, broken = false, gestures: ReturnType<typeof createGestures> | undefined;
  const assets = createAssets(host.loadAsset), views = phoneViews({ assets, canEdit: () => canWrite && !broken });
  const extensions = [...phoneSchema(views, (latex, pos) => { if (canWrite && !broken && !gestures?.held) { write(pos); host.ask({ kind: 'math', value: latex, at: pos }); } }),
    Placeholder.configure({ includeChildren: false, showOnlyWhenEditable: false, showOnlyCurrent: false, placeholder: ({ editor, node }) => node.type.name === 'heading' ? 'Heading' : editor.isEmpty && canWrite ? 'Write here' : '' })];

  // A block this version does not know would be dropped on the first save, so such a page only opens for reading.
  if (first.document) try { getSchema(extensions).nodeFromJSON(first.document as object); } catch { broken = true; }

  const editor = new Editor({
    element: body, extensions, editable: false, ...contentOf(broken ? { ...first, document: undefined } : first),
    editorProps: {
      attributes: { class: 'prose', 'aria-label': 'Page text', 'aria-multiline': 'true', autocapitalize: 'sentences', autocorrect: 'on', spellcheck: 'true' },
      scrollMargin: { top: host.topInset + 16, bottom: 36, left: 0, right: 0 }, scrollThreshold: { top: host.topInset + 16, bottom: 36, left: 0, right: 0 },
    },
    onTransaction: ({ transaction }) => { if (transaction.docChanged && transaction.getMeta('outside') !== true) schedule(); if (transaction.docChanged || transaction.selectionSet) gestures?.place(); notify(); },
  });
  editor.registerPlugin(dictationPlugin());
  const { view } = editor, keeper = createKeeper(editor.state.doc, first.label, first.revision), dictation = createDictation(editor);
  const grow = () => { title.style.height = '0'; title.style.height = `${title.scrollHeight}px`; };
  const setTitle = (label: string) => { title.value = label === UNTITLED ? '' : label; grow(); }, label = () => title.value.trim() || UNTITLED;
  setTitle(first.label);

  // Reporting. The words are read when they are sent, never while they are typed.
  const report = () => {
    clearTimeout(timer); timer = 0;
    const { doc } = editor.state;
    if (broken || !keeper.changed(doc, label())) return;
    // A new title leaves the text exactly as it came. Changed text is saved without HTML, as on the desktop.
    const words = keeper.textChanged(doc) ? { content: editor.getMarkdown(), document: editor.getJSON() as unknown, html: '' } : { content: latest.content, document: latest.document, html: latest.html ?? '' };
    keeper.report(doc, label());
    return host.onChange({ label: label(), ...words, revision: keeper.revision });
  };
  const schedule = () => { clearTimeout(timer); timer = window.setTimeout(report, REPORT_AFTER); };

  const focus = (): EditorState['focus'] => writing ? 'page' : document.activeElement === title ? 'title' : null;
  const notify = () => {
    slash = writing ? slashRange(editor)?.query ?? null : null;
    const state = readState(editor, focus(), slash), text = JSON.stringify(state);
    if (text !== said) { said = text; host.onState(state); }
  };

  // Reading and writing. Text only becomes editable under a tap, so scrolling and long presses never open the keyboard.
  const write = (at: number | 'end' | null) => {
    if (!canWrite || broken) return;
    release(editor); writing = true; editor.setEditable(true, false); page.classList.add('writing');
    const { state } = view;
    if (at !== null) view.dispatch(state.tr.setSelection(at === 'end' ? Selection.atEnd(state.doc) : Selection.near(state.doc.resolve(at))));
    view.focus(); view.dispatch(view.state.tr.scrollIntoView()); notify();
  };
  const read = () => {
    if (writing) {
      // A lone "/" only asked for the list of blocks.
      const lone = slashRange(editor); if (lone && !lone.query) editor.commands.deleteRange(lone);
      writing = false; editor.setEditable(false, false); page.classList.remove('writing');
    }
    report(); gestures?.place(); notify();
  };
  const rest = () => { const active = document.activeElement; host.ask(null); if (page.contains(active)) (active as HTMLElement).blur(); read(); };
  const writeBelow = () => {
    const { state } = view, last = state.doc.lastChild!;
    if (last.type.name !== 'paragraph' || last.childCount) view.dispatch(state.tr.insert(state.doc.content.size, state.schema.nodes.paragraph.create()));
    write('end');
  };

  const signal = new AbortController(), on = { signal: signal.signal };
  gestures = createGestures(editor, {
    page, scroller, canPick: target => canWrite && !broken && (!writing || !!target.closest('.row,.picture')),
    onPick: () => { if (writing) { const at = view.state.selection.from; rest(); pick(editor, at); } notify(); },
    onDrag: active => { if (active) { said = ''; host.onState({ ...readState(editor, null, null), block: null }); } else notify(); },
  });

  page.addEventListener('click', event => {
    const target = event.target as HTMLElement;
    if (gestures!.held || target.closest('button,label,input,textarea,form')) return;
    const link = target.closest<HTMLElement>('a[href],[data-page],[data-link]');
    if (link) {
      event.preventDefault();
      const to = link.dataset.page ? `localflow-note://${link.dataset.page}` : link.dataset.link ?? link.getAttribute('href')!, own = /^localflow-note:\/\/([\w-]{1,100})/.exec(to);
      report(); if (own) host.openPage(own[1]); else host.openLink(to); return;
    }
    if (writing || !canWrite) return;
    if (picked(editor)) { release(editor); notify(); return; }
    if (target.closest('.picture') || String(getSelection() ?? '')) return;
    if (tail.contains(target)) return writeBelow();
    if (!view.dom.contains(target)) return;
    const found = view.posAtCoords({ left: event.clientX, top: event.clientY }); if (found) write(found.pos);
  }, on);
  page.addEventListener('mousedown', event => {
    const target = event.target as HTMLElement, below = tail.contains(target);
    // From the title to the text the keyboard stays open: the title lets go only when the text takes over.
    if (document.activeElement === title && (below || view.dom.contains(target))) event.preventDefault();
    if (writing && below) { event.preventDefault(); writeBelow(); }
  }, on);

  view.dom.addEventListener('blur', () => setTimeout(() => { report(); if (writing && !view.dom.contains(document.activeElement) && !page.querySelector('form:focus-within')) read(); }), on);
  window.addEventListener('blur', report, on);
  document.addEventListener('visibilitychange', () => { if (document.hidden) report(); }, on);
  window.addEventListener('resize', () => { if (writing || picked(editor)) view.dispatch(view.state.tr.scrollIntoView()); grow(); }, on);
  view.dom.addEventListener('compositionend', () => setTimeout(() => { if (dictation.open) dictation.settle(); if (later) receive(later); }), on);

  // The title is one paragraph of plain text; Enter goes on to the page.
  title.addEventListener('input', () => { if (/[\r\n]/.test(title.value)) { const at = title.selectionStart; title.value = title.value.replace(/[\r\n]+/g, ' '); title.setSelectionRange(at, at); } grow(); schedule(); }, on);
  title.addEventListener('beforeinput', event => { if (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph') { event.preventDefault(); if (!event.isComposing) write(0); } }, on);
  title.addEventListener('focus', () => { release(editor); notify(); }, on);
  title.addEventListener('blur', () => { report(); notify(); }, on);

  function receive(next: EditorPage) {
    const same = next.revision === latest.revision && next.content === latest.content && next.label === latest.label && JSON.stringify(next.document) === JSON.stringify(latest.document);
    if (view.composing) { later = next; return; }
    later = null; if (same) { latest = next; return; }
    latest = next; if (broken) return;
    const { content, contentType } = contentOf(next); let doc;
    try { doc = contentType === 'html' ? createDocument(content, editor.schema) : editor.schema.nodeFromJSON(contentType === 'json' ? content : editor.markdown!.parse(content)); } catch { broken = true; rest(); return; }
    if (keeper.receive({ doc, label: next.label, revision: next.revision }, editor.state.doc, label()) !== 'take') return;
    if (label() !== next.label) setTitle(next.label);
    const tr = morph(view.state.tr, doc); if (tr.docChanged) view.dispatch(tr.setMeta('outside', true).setMeta('addToHistory', false));
  }

  return {
    broken: () => broken, report, receive, write,
    /** A new page starts with its title, any other where it ends. */
    begin() { if (title.value || !canWrite) write('end'); else title.focus(); },
    show: (image: HTMLImageElement, url: string) => void assets.show(image, url).catch(() => image.removeAttribute('src')),
    answer({ kind, at }: Ask, value: string | null) {
      host.ask(null); write(at ?? null);
      if (value === null) return;
      if (kind === 'link') return setLink(editor, value);
      if (at === undefined) { if (value) editor.commands.insertContent({ type: 'blockMath', attrs: { latex: value } }); return; }
      view.dispatch(value ? view.state.tr.setNodeAttribute(at, 'latex', value) : view.state.tr.delete(at, at + 1));
    },
    setWritable(value: boolean) { if (canWrite === value) return; canWrite = value; if (!value) rest(); },
    insertMarkdown(markdown: string) {
      const { doc, selection } = view.state, end = !writing, last = doc.lastChild!, blank = last.type.name === 'paragraph' && !last.childCount;
      editor.commands.insertContentAt(end ? blank ? { from: doc.content.size - last.nodeSize, to: doc.content.size } : doc.content.size : { from: selection.from, to: selection.to }, markdown, { contentType: 'markdown' });
      report();
    },
    run(command: Command) {
      if (command.do === 'listen') { if (document.activeElement === title) { if (view.state.doc.firstChild!.content.size) view.dispatch(view.state.tr.insert(0, view.state.schema.nodes.paragraph.create())); write(0); } return dictation.start(); }
      if (command.do === 'hear') return dictation.hear(command.phrases);
      if (command.do === 'heard') { dictation.stop(command.phrases); return report(); }
      runCommand(editor, command, { copy: host.onCopy, leave: rest, askMath: () => host.ask({ kind: 'math', value: '' }), askLink: () => host.ask({ kind: 'link', value: editor.getAttributes('link').href ?? '' }) });
      gestures!.place(); notify();
    },
    close() { report(); clearTimeout(timer); signal.abort(); gestures!.close(); assets.close(); editor.destroy(); },
  };
}
export type Surface = ReturnType<typeof mountSurface>;
