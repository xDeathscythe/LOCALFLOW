import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import type { JSONContent } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { GripVertical, MessageSquare, MoreHorizontal, Plus } from 'lucide-react';
import type { ViewType } from '../lib/database';
import { BlockActionsMenu } from './notes/BlockActionsMenu';
import { BlockPresentation } from './notes/BlockPresentation';
import { DatePicker } from './notes/DatePicker';
import { IconPicker } from './notes/IconPicker';
import { NoteHistory } from './notes/NoteHistory';
import { TablePicker } from './notes/TablePicker';
import { noteExtensions } from './notes/extensions';
import { FreshCaret } from './notes/blocks/fresh-caret';
import { blockAt, BlockSelection, insertBlocks, insertBlocksLater, insertLine, selectBlocks, targetBlocks } from './notes/blocks/block-ops';
import { moveToPage, pagesFromBlocks, syncBlocks } from './notes/blocks/block-pages';
import { AgentChooser, AgentWork, type AgentInfo } from './notes/blocks/agents';
import { iconText, openPage, type BlockRequest, type Bridge, type EditorCommand } from './notes/blocks/bridge';
import { databaseTemplates, TemplateChoice } from './notes/blocks/turn-into';
import { starterTemplates, useTemplate as makeTemplate } from './notes/workspace/templates';
import { CommentMarkers, CommentsPanel, InlineThread, NewThread, SuggestionBar } from './notes/blocks/comment-panel';
import { reactTo, useComments } from './notes/blocks/comment-store';
import { blockNear, dropBlocks, dropTarget, endDrag, isDragging, startDrag, startMarquee } from './notes/blocks/drag';
import { Find } from './notes/blocks/find';
import { BlockKeys } from './notes/blocks/keys';
import { AiPanel, assetNode, FindBar, FloatingOutline, LinkEditor, LinkHover, MathEditor, MediaDialog, PasteMenu } from './notes/blocks/panels';
import { PagePicker } from './notes/blocks/PagePicker';
import { allPages, loadPeople, usePage } from './notes/blocks/pages';
import { cleanHtml, clipboardText, pastedSlice, pasteText, type PasteOffer } from './notes/blocks/paste';
import { callNotes, message } from './notes/blocks/platform';
import { Popover, type Anchor } from './notes/blocks/Popover';
import { revealPosition } from './notes/blocks/structure';
import { SelectionToolbar } from './notes/blocks/SelectionToolbar';
import { checkSpelling, SpellingMenu, wordAt } from './notes/blocks/spelling';
import { isSuggesting, setSuggesting, Suggest } from './notes/blocks/suggest';
import { ColumnResizer, TableControls, tableText } from './notes/blocks/tables';
import { Triggers } from './notes/blocks/triggers';
import { InsertMenu, TriggerMenu, type MenuApi } from './notes/blocks/TriggerMenu';
import '../styles/note-editor.css';

type Asset = { url: string; name: string; mime: string; size: number };
type Panel = { anchor: Anchor } & (
  | { kind: 'insert'; block?: number } | { kind: 'menu' } | { kind: 'media'; media: string; pos?: number } | { kind: 'math'; inline: boolean; latex: string; pos?: number; from?: number; to?: number }
  | { kind: 'link'; from: number; to: number } | { kind: 'date'; pos: number } | { kind: 'icon'; pos: number } | { kind: 'emoji' } | { kind: 'react'; from: number; to: number } | { kind: 'comment' } | { kind: 'thread'; thread?: string; suggestion?: string } | { kind: 'ai'; prompt?: string }
  | { kind: 'spelling'; word: string; from: number; to: number; suggestions: string[]; block: number | null }
  | { kind: 'page-link' } | { kind: 'move' } | { kind: 'page-in' } | { kind: 'linked' } | { kind: 'create'; title: string } | { kind: 'table' } | { kind: 'agent-work'; agent: AgentInfo } | { kind: 'agent-choose' } | { kind: 'page-in-template'; database: { id: string; label: string } });
let aiSwitch: Promise<boolean> | undefined;
/** AI can be turned off; without the AI area it follows the connected account as before. */
const aiEnabled = () => aiSwitch ||= callNotes<{ enabled?: boolean }>('aiSettings').then(settings => settings.enabled !== false).catch(() => true);

/** The line after a table or picture is there from the start; adding it on the first click would count as an edit. */
const addTail = (editor: Editor) => { const { doc, tr, schema } = editor.state; if (doc.lastChild?.type.name !== 'paragraph') editor.view.dispatch(tr.insert(doc.content.size, schema.nodes.paragraph.create()).setMeta('preventUpdate', true).setMeta('addToHistory', false)); };

export function NoteEditor({ onReady, presentPage, content, document: noteDocument, html, loadVersion, noteId, blockTarget, historyTarget, editable = true, embedded = false, onChange, onOpenNote }: { onReady?: () => void; presentPage?: () => void; content: string; document?: JSONContent; html?: string; loadVersion: number; noteId?: string; blockTarget?: string; historyTarget?: HTMLElement | null; editable?: boolean; /** a small field inside a form */ embedded?: boolean; onChange: (read: () => { content: string; document?: JSONContent }) => void; onOpenNote?: (id: string) => void }) {
  const [source, setSource] = useState<string | null>(null), [error, setError] = useState(''), [uploading, setUploading] = useState(false), [panel, setPanel] = useState<Panel | null>(null), [offer, setOffer] = useState<PasteOffer | null>(null);
  const [handle, setHandle] = useState<{ from: number; x: number; y: number } | null>(null), [drop, setDrop] = useState<{ left: number; top: number; width: number; height: number } | null>(null), [finding, setFinding] = useState(false), [comments, setComments] = useState(false), [presenting, setPresenting] = useState(false), [ai, setAi] = useState(true), whole = useRef(false);
  const container = useRef<HTMLDivElement>(null), loadedVersion = useRef(loadVersion), editableRef = useRef(editable), latest = useRef({ onChange, onOpenNote }); editableRef.current = editable; latest.current = { onChange, onOpenNote };
  const page = usePage(noteId), look = page?.presentation, pageTitle = page?.label, openThreads = useComments(noteId).filter(thread => !thread.resolved && thread.kind !== 'page').length, simple = embedded || !noteId;
  const bridge = useRef<Bridge>(null!); bridge.current ||= { noteId, simple }; bridge.current.noteId = noteId; bridge.current.simple = simple; bridge.current.openNote = id => { if (latest.current.onOpenNote) latest.current.onOpenNote(id); else window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })); };
  useEffect(() => setHandle(null), [comments, finding]);
  useEffect(() => { let live = true; void loadPeople(); void aiEnabled().then(value => { if (live) setAi(value); }); return () => { live = false; }; }, []);
  const editorRef = useRef<Editor | null>(null), pressed = useRef({ x: 0, y: 0 });
  const extensions = useMemo(() => [...noteExtensions(id => bridge.current.openNote!(id), bridge.current), FreshCaret, BlockKeys, Triggers, Find, Suggest], []);
  const editor = useEditor({
    immediatelyRender: false, editable, extensions,
    content: noteDocument || html || content, contentType: noteDocument ? 'json' : html ? 'html' : 'markdown',
    editorProps: {
      attributes: { class: 'noteProse markdownBody', 'aria-label': 'Note content', role: 'textbox', 'aria-multiline': 'true' },
      transformPastedHTML: cleanHtml, transformPasted: (slice, view) => pastedSlice(slice, view), clipboardTextSerializer: slice => editorRef.current ? clipboardText(editorRef.current, slice) : '',
      handlePaste: (view, event) => {
        if (!view.editable) return true; const files = [...(event.clipboardData?.files || [])];
        // Office programs add a picture of the copied text; the text is wanted then.
        if (files.length && !(event.clipboardData?.getData('text/html') && event.clipboardData.getData('text/plain').trim())) { event.preventDefault(); void uploadFiles(files); return true; }
        if (!pasteText(editorRef.current!, view, event, value => setOffer(value))) return false; event.preventDefault(); return true;
      },
      handleDrop: (view, event) => {
        setDrop(null); if (!view.editable) return true;
        if (isDragging()) { event.preventDefault(); return dropBlocks(editorRef.current!, event.clientX, event.clientY, event.altKey); }
        const files = [...(event.dataTransfer?.files || [])]; if (!files.length) return false; event.preventDefault(); const at = blockNear(editorRef.current!, event.clientX, event.clientY); if (at !== null) selectBlocks(editorRef.current!, [at]); void uploadFiles(files); return true;
      },
      handleDOMEvents: {
        mousedown: (_view, event) => { pressed.current = { x: event.clientX, y: event.clientY }; return false; },
        dragstart: (view, event) => { const found = view.posAtCoords({ left: event.clientX, top: event.clientY }), node = found && found.inside >= 0 ? view.state.doc.nodeAt(found.inside) : null; if (!view.editable || !node?.isAtom || node.isInline) return false; startDrag(editorRef.current!, event, found!.inside); return true; },
        contextmenu: (view, event) => {
          const target = event.target as HTMLElement; if (!view.editable || target.closest('.noteNested,input,textarea')) return false; const { selection } = view.state; if (!selection.empty && !(selection instanceof NodeSelection) && !(selection instanceof BlockSelection)) return false;
          const at = blockNear(editorRef.current!, event.clientX, event.clientY), anchor = { x: event.clientX, y: event.clientY }, blockMenu = () => { if (at === null) return; const now = editorRef.current!.state.selection; if (!(now instanceof BlockSelection && now.positions.includes(at))) selectBlocks(editorRef.current!, [at]); setPanel({ kind: 'menu', anchor }); };
          // On a word: the system's spelling suggestions in the own menu when it is misspelled, the block menu otherwise.
          const word = document.documentElement.spellcheck !== false ? wordAt(view, event.clientX, event.clientY) : null;
          if (word) { event.preventDefault(); void checkSpelling(word.word).then(result => { if (result?.misspelled && editorRef.current?.state.doc.textBetween(word.from, word.to) === word.word) setPanel({ kind: 'spelling', ...word, suggestions: result.suggestions, block: at, anchor }); else blockMenu(); }); return true; }
          if (at === null) return false; event.preventDefault(); blockMenu(); return true;
        },
        click: (_view, event) => {
          const target = event.target as HTMLElement, href = target.closest('a')?.getAttribute('href'), open = (value: { thread?: string; suggestion?: string }) => { const rect = target.getBoundingClientRect(); setPanel({ kind: 'thread', ...value, anchor: { x: rect.left, y: rect.bottom + 6, top: rect.top - 6 } }); return true; };
          if (target.closest('[data-node-view-wrapper] .noteMediaFrame')) return false;
          if (href?.startsWith('localflow-note:')) { event.preventDefault(); const id = href.replace(/^localflow-note:\/\//, ''); if (event.metaKey || event.ctrlKey) window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id, newTab: true } })); else bridge.current.openNote!(id); return true; }
          if (href?.startsWith('localflow-asset:')) { event.preventDefault(); void window.localflow.notesOpenAsset(href); return true; } if (href) return false;
          const thread = target.closest<HTMLElement>('[data-comment-thread]')?.dataset.commentThread, suggestion = target.closest<HTMLElement>('[data-suggestion]')?.dataset.suggestion; if (Math.hypot(event.clientX - pressed.current.x, event.clientY - pressed.current.y) > 4) return false; return suggestion ? open({ suggestion }) : thread ? open({ thread }) : false;
        },
      },
    },
    onCreate: ({ editor }) => addTail(editor),
    // Repairs that plugins add to a mere click or focus are no edit: a page that is only opened is never saved.
    onUpdate: ({ editor, transaction }) => { if (transaction.docChanged) latest.current.onChange(() => ({ content: editor.getMarkdown(), document: editor.getJSON() })); },
  });
  editorRef.current = editor;
  useEffect(() => { editor?.setEditable(editable && !uploading, false); if (!editable) { setHandle(null); setPanel(null); setOffer(null); setSource(null); } }, [editor, editable, uploading]);
  useEffect(() => { const suggest = (event: Event) => { const { id } = (event as CustomEvent<{ id: string }>).detail || {}; if (event.defaultPrevented || !editor || !id || id !== noteId || embedded || editor.isDestroyed || !editor.isEditable) return; event.preventDefault(); setSuggesting(editor, !isSuggesting(editor.state)); editor.commands.focus(); }; window.addEventListener('localflow-suggest-page', suggest); return () => window.removeEventListener('localflow-suggest-page', suggest); }, [noteId, embedded, editor]);
  useEffect(() => {
    if (!editor || editor.isDestroyed || loadedVersion.current === loadVersion) return; loadedVersion.current = loadVersion;
    editor.commands.setContent(noteDocument || html || content, { contentType: noteDocument ? 'json' : html ? 'html' : 'markdown', emitUpdate: false }); addTail(editor); if (source !== null) setSource(content);
  }, [editor, loadVersion, content, noteDocument, html, source]);
  // Links to a block or a discussion open everything around them.
  useEffect(() => {
    if (!editor || !blockTarget) return; const id = blockTarget.replace(/^(block|comment)-/, ''), thread = blockTarget.startsWith('comment-');
    const timer = setTimeout(() => { let at = -1; editor.state.doc.descendants((node, pos) => { if (at < 0 && (thread ? node.marks.some(mark => mark.type.name === 'comment' && mark.attrs.thread === id) : node.attrs.blockId === id)) at = pos; return at < 0; }); if (at >= 0) revealPosition(editor, at); else document.getElementById(blockTarget)?.scrollIntoView({ block: 'center' }); if (thread) setComments(true); }, 60); return () => clearTimeout(timer);
  }, [editor, blockTarget]);

  const addAssets = async (load: () => Promise<Asset[]>) => {
    if (!editor || editor.isDestroyed || uploading || !editableRef.current) return; setError(''); setUploading(true); editor.setEditable(false, false);
    try { const assets = await load(); if (!editor.isDestroyed && editableRef.current && assets.length) { editor.setEditable(true, false); insertBlocks(editor, assets.map(asset => editor.schema.nodeFromJSON(assetNode(asset)))); } } catch (failure) { setError(message(failure)); }
    finally { if (!editor.isDestroyed) { editor.setEditable(editableRef.current, false); if (editableRef.current) editor.commands.focus(); } setUploading(false); }
  };
  const uploadFiles = (files: File[]) => addAssets(async () => {
    if (files.length > 30 || files.some(file => file.size > 50_000_000) || files.reduce((total, file) => total + file.size, 0) > 150_000_000) throw new Error('Drop up to 30 files, at most 50 MB each and 150 MB together. Larger ones can be added with / and Upload.');
    return window.localflow.notesUploadAssets(await Promise.all(files.map(async file => ({ name: file.name || 'image.png', data: new Uint8Array(await file.arrayBuffer()) }))));
  });
  const caret = useCallback((): Anchor => { const { state, view } = editorRef.current!, { selection } = state; if (selection instanceof BlockSelection) { const element = view.nodeDOM(selection.positions.at(-1)!); if (element instanceof HTMLElement) { const rect = element.getBoundingClientRect(); return { x: rect.left, y: Math.min(rect.bottom, innerHeight - 100) + 6, top: rect.top - 6 }; } } const at = view.coordsAtPos(selection.to), start = view.coordsAtPos(selection.from); return { x: start.left, y: at.bottom + 7, top: start.top - 7 }; }, []);
  const run = (work: () => Promise<unknown>) => { setError(''); void work().catch(failure => setError(message(failure))); };
  const api = useMemo<MenuApi>(() => {
    const now = () => editorRef.current!, show = (value: Panel extends infer P ? P extends Panel ? Omit<P, 'anchor'> : never : never) => setPanel({ ...value, anchor: caret() } as Panel);
    return {
      aiAvailable: ai, hasPage: Boolean(noteId), noteId, media: kind => show({ kind: 'media', media: kind }), table: () => show({ kind: 'table' }), pageLink: () => show({ kind: 'page-link' }), linkedDatabase: () => show({ kind: 'linked' }), move: () => show({ kind: 'move' }), pageIn: () => show({ kind: 'page-in' }), comment: () => show({ kind: 'comment' }), emoji: () => show({ kind: 'emoji' }), ai: prompt => show({ kind: 'ai', prompt }),
      math: inline => { const { selection, doc } = now().state; show({ kind: 'math', inline, latex: inline ? doc.textBetween(selection.from, selection.to, ' ') : '', from: selection.from, to: selection.to }); },
      page: turn => run(async () => { const editor = now(), filled = targetBlocks(editor.state).some(pos => editor.state.doc.nodeAt(pos)!.textContent.trim()); if (turn && filled) { await pagesFromBlocks(editor, noteId); return; } let page: { id: string; label: string } | undefined; await insertBlocksLater(editor, async () => { page = await window.localflow.notesCreate({ label: 'Untitled', parentId: noteId }); return [editor.schema.nodes.pageLink.create({ id: page.id, label: page.label })]; }); if (!page) return; const made = page;
        // The tree around the page learns about the new one first.
        await allPages(); setTimeout(() => openPage(editor, made.id), 150); }),
      synced: turn => run(async () => { const editor = now(), filled = targetBlocks(editor.state).some(pos => editor.state.doc.nodeAt(pos)!.textContent.trim()); if (!turn && filled) insertBlocks(editor, [editor.schema.nodes.paragraph.create()]); await syncBlocks(editor); }),
      createPage: (title, choose) => { if (choose) { show({ kind: 'create', title }); return; } run(async () => { const page = await window.localflow.notesCreate({ label: title.slice(0, 300), parentId: noteId }); now().chain().focus().insertContent([{ type: 'mention', attrs: { kind: 'page', id: page.id, label: page.label } }, { type: 'text', text: ' ' }]).run(); }); },
      // A block made while the caret waits: it takes the line it was asked on (insertBlocksLater).
      database: (view?: ViewType) => run(() => insertBlocksLater(now(), async () => {
        const database = await window.localflow.notesCreate({ kind: 'database', label: 'New database', parentId: noteId });
        if (view && view !== 'table') { const { database: made } = await window.localflow.notesDatabasePage({ id: database.id, metadataOnly: true }); await window.localflow.notesDatabasePatch({ id: database.id, revision: made.revision, views: made.views.map((entry, index) => index ? entry : { ...entry, type: view, name: view[0].toUpperCase() + view.slice(1) }) }).catch(() => { /* A type this version does not know stays a table. */ }); }
        return [now().schema.nodes.databaseEmbed.create({ id: database.id, label: database.label })];
      })),
      importPages: () => { window.dispatchEvent(new CustomEvent('localflow-notes-import', { detail: { parentId: noteId } })); },
      meeting: () => { window.dispatchEvent(new CustomEvent('localflow-open-section', { detail: { section: 'meetings' } })); },
      templates: () => { window.dispatchEvent(new CustomEvent('localflow-open-page', { cancelable: true, detail: { id: 'view:templates' } })); },
      template: id => run(async () => { const template = starterTemplates.find(entry => entry.id === id); if (!template) return; const editor = now(); await insertBlocksLater(editor, async () => { const made = await makeTemplate(template, noteId); await allPages(); return [template.bare ? editor.schema.nodes.databaseEmbed.create({ id: made, label: template.databases![0].label }) : editor.schema.nodes.pageLink.create({ id: made, label: template.name })]; }); }),
      agent: () => show({ kind: 'agent-choose' }), agentWork: agent => show({ kind: 'agent-work', agent }),
      mention: () => { const editor = now(), { $from } = editor.state.selection, before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc'); editor.commands.focus(); if (before && !/\s$/.test(before)) editor.view.dispatch(editor.state.tr.insertText(' ').setMeta('noTrigger', true)); editor.view.dispatch(editor.state.tr.insertText('@')); },
      date: reminder => { const editor = now(), { from } = editor.state.selection, day = new Date(), key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`; editor.chain().focus().insertContent([{ type: 'mention', attrs: { kind: 'date', value: { start: key, ...(reminder ? { reminder: { minutesBefore: 0, at: '09:00' } } : {}) } } }, { type: 'text', text: ' ' }]).run(); requestAnimationFrame(() => { const at = editor.view.coordsAtPos(from); setPanel({ kind: 'date', pos: from, anchor: { x: at.left, y: at.bottom + 6, top: at.top - 6 } }); }); },
    };
  }, [ai, noteId, caret]);
  const copyLinks = () => run(async () => {
    const { tr, doc } = editor!.state, links = targetBlocks(editor!.state).flatMap(pos => { const node = doc.nodeAt(pos)!; if (!('blockId' in node.attrs)) return []; const id = node.attrs.blockId || crypto.randomUUID(); if (!node.attrs.blockId) tr.setNodeAttribute(pos, 'blockId', id); return [`localflow-note://${noteId}#block-${id}`]; });
    if (tr.docChanged) editor!.view.dispatch(tr); if (links.length) await window.localflow.copyText(links.join('\n'));
  });
  const linkRange = () => { const { selection, schema } = editor!.state; if (!selection.empty) return { from: selection.from, to: selection.to }; const { $from } = selection, mark = $from.marks().find(value => value.type === schema.marks.link); if (!mark) return null; let from = $from.pos, to = $from.pos; $from.parent.forEach((child, offset) => { const start = $from.start() + offset; if (mark.isInSet(child.marks) && start <= $from.pos && start + child.nodeSize >= $from.pos) { from = start; to = start + child.nodeSize; } }); return { from, to }; };
  bridge.current.command = (name: EditorCommand) => {
    if (!editor) return; if (name === 'find') { if (finding) window.dispatchEvent(new Event('localflow-find-again')); setFinding(true); return; } if (!editor.isEditable) return;
    if (name === 'menu') setPanel({ kind: 'menu', anchor: caret() }); if (name === 'link') { const range = linkRange(); if (range) setPanel({ kind: 'link', ...range, anchor: caret() }); } if (name === 'math') api.math(true); if (name === 'ai' && ai) api.ai(); if (!noteId) return; if (name === 'comment') api.comment(); if (name === 'move') api.move(); if (name === 'copy-link') copyLinks(); if (name === 'page') void api.page(true);
  };
  bridge.current.request = (value: BlockRequest) => {
    const below = 'element' in value ? (() => { const rect = value.element.getBoundingClientRect(); return { x: rect.left, y: rect.bottom + 6, top: rect.top - 6 }; })() : caret();
    if (value.type === 'icon') setPanel({ kind: 'icon', pos: value.pos, anchor: below }); if (value.type === 'date') setPanel({ kind: 'date', pos: value.pos, anchor: below }); if (value.type === 'media') setPanel({ kind: 'media', media: value.kind, pos: value.pos, anchor: caret() });
    if (value.type === 'math') { const node = editor!.state.doc.nodeAt(value.pos); if (node) setPanel({ kind: 'math', inline: node.type.name === 'inlineMath', latex: node.attrs.latex, pos: value.pos, anchor: below }); }
  };
  // The free space beside the text, into which columns can be widened.
  useEffect(() => { const root = container.current, prose = editor?.view.dom, scroller = prose?.parentElement; if (!root || !prose || !scroller || simple) return; const measure = () => { const style = getComputedStyle(prose), content = prose.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight); root.style.setProperty('--note-margin', `${Math.max(0, Math.floor((scroller.clientWidth - content) / 2 - 28))}px`); }; const observer = new ResizeObserver(measure); observer.observe(scroller); observer.observe(prose); measure(); return () => observer.disconnect(); }, [editor, simple]);
  // Cmd/Ctrl+F also works while the title or nothing has the focus.
  useEffect(() => { if (simple) return; const key = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f' && !event.defaultPrevented) { const root = container.current; if (!root?.offsetParent || root.closest('.noteNested') || document.querySelector('[aria-modal=true]')) return; const focused = document.activeElement; if (focused && focused !== document.body && !root.closest('.noteDocumentScroll,.notePageBody')?.contains(focused)) return; event.preventDefault(); bridge.current.command!('find'); } }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [simple]);
  useEffect(() => { if (editor && !editor.isDestroyed) onReady?.(); }, [editor]);
  // A page may still be loading when Present is clicked. Only its main editor
  // receives the request, even if another copy is visible in a split or peek.
  useEffect(() => {
    if (!editor || !presentPage) return;
    whole.current = true;
    setPresenting(true);
    presentPage();
  }, [editor, Boolean(presentPage)]);
  if (!editor || editor.isDestroyed) return null;

  // A panel that closes with the focus in it gives it to the page at once: keys typed right after a choice go into the text, not into the leaving panel.
  const close = () => { const editor = editorRef.current; if (editor && !editor.isDestroyed && editor.isEditable && document.activeElement?.closest('[data-note-popover]')) editor.view.focus(); setPanel(null); }, openAt = (event: React.MouseEvent<HTMLElement>, kind: 'insert' | 'menu', block?: number) => { const rect = event.currentTarget.getBoundingClientRect(); setPanel({ kind, block, anchor: { x: rect.left, y: rect.bottom + 6, top: rect.top - 6 } } as Panel); };
  const dragOver = (event: React.DragEvent) => {
    if (!isDragging() || !editor.isEditable || !container.current) return; event.preventDefault(); event.dataTransfer.dropEffect = event.altKey ? 'copy' : 'move'; const target = dropTarget(editor, event.clientX, event.clientY); if (!target) { setDrop(null); return; }
    const base = container.current.getBoundingClientRect(), { rect, side } = target, left = rect.left - base.left, top = rect.top - base.top; setDrop(side === 'left' || side === 'right' ? { left: side === 'left' ? left - 9 : left + rect.width + 5, top, width: 4, height: rect.height } : side === 'inside' ? { left: left + 26, top: top + rect.height, width: rect.width - 26, height: 4 } : { left, top: (side === 'before' ? top : top + rect.height) - 2, width: rect.width, height: 4 });
  };
  const hover = (event: React.MouseEvent) => {
    if (!editor.isEditable || !container.current || event.buttons || panel) return; const target = event.target as HTMLElement; if (target.closest('.noteBlockHandle')) return; if (target.closest('.noteNested,.noteDatabaseEmbed .databaseContent,.noteTableHandle')) { setHandle(null); return; }
    let at = blockNear(editor, event.clientX, event.clientY); if (at === null) return; const { doc } = editor.state;
    // At the left of a callout, toggle or tab the handle belongs to the outer block.
    for (;;) { const $at = doc.resolve(at); if (!$at.depth || $at.index() > 0) break; const outer = blockAt(doc, $at.before()), holder = $at.parent.type.name; if (outer === null || outer === at || !['callout', 'aiBlock'].includes(holder)) break; const inner = editor.view.nodeDOM(at); if (inner instanceof HTMLElement && event.clientX > inner.getBoundingClientRect().left - 4) break; at = outer; }
    const element = editor.view.nodeDOM(at); if (!(element instanceof HTMLElement)) return; const rect = element.getBoundingClientRect(), base = container.current.getBoundingClientRect(), item = element.matches('li') ? element.parentElement! : element, line = element.querySelector('p,summary,h1,h2,h3,h4,h5,h6') || element, height = Math.min(parseFloat(getComputedStyle(line).lineHeight) || 26, rect.height), first = element.matches('p,h1,h2,h3,h4,h5,h6,li,[data-type=details]') ? (element.matches('li,[data-type=details]') ? line.getBoundingClientRect().top : rect.top) + parseFloat(getComputedStyle(element.matches('li,[data-type=details]') ? line : element).paddingTop) : rect.top + 2;
    const x = Math.max(2, item.getBoundingClientRect().left - base.left - (element.matches('li:not([data-checked])') ? 40 : 46)), y = first - base.top + height / 2 - 13; setHandle(current => current?.from === at && Math.abs(current.x - x) < 1 && Math.abs(current.y - y) < 1 ? current : { from: at!, x, y });
  };
  const beside = (event: React.MouseEvent) => {
    if (event.button || event.shiftKey || simple) return; const target = event.target as HTMLElement; if (target !== editor.view.dom && !target.classList.contains('noteEditorScroll')) return; const box = editor.view.dom.getBoundingClientRect(), style = getComputedStyle(editor.view.dom), left = box.left + parseFloat(style.paddingLeft), right = box.right - parseFloat(style.paddingRight); if (event.clientX > left - 6 && event.clientX < right + 6) return;
    event.preventDefault(); event.stopPropagation(); editor.view.focus(); const found = editor.view.posAtCoords({ left: Math.max(left + 2, Math.min(right - 2, event.clientX)), top: event.clientY }); if (found) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(found.pos)))); startMarquee(editor, event as unknown as React.PointerEvent, container.current!);
  };
  const setNode = (pos: number, attrs: Record<string, unknown>) => { const { tr } = editor.state; for (const [name, value] of Object.entries(attrs)) tr.setNodeAttribute(pos, name, value); editor.view.dispatch(tr); };
  const workspace = container.current?.closest('.noteWorkspace') || null, scroller = container.current?.closest<HTMLElement>('.noteDocumentScroll') || null, mention = panel?.kind === 'date' ? editor.state.doc.nodeAt(panel.pos) : null;
  return <div className="richNoteEditor contextualNoteEditor" data-note-id={noteId} data-comments={look?.comments || 'default'} data-embedded={embedded || undefined} ref={container} onDragOver={dragOver} onDragLeave={event => { if (!container.current?.contains(event.relatedTarget as Node)) setDrop(null); }} onMouseLeave={() => { if (!panel) setHandle(null); }}>
    {editable && historyTarget && <NoteHistory editor={editor} target={historyTarget}>{noteId && look?.comments !== 'off' && <button aria-label="Comments" title="Comments" aria-pressed={comments} onClick={() => setComments(!comments)}><MessageSquare size={16}/>{openThreads > 0 && <small>{openThreads}</small>}</button>}</NoteHistory>}
    {editable && !embedded && <div className="noteQuickTools" data-note-ui>
      {source !== null ? <button className="noteSourceToggle" onClick={() => { editor.commands.setContent(source, { contentType: 'markdown', emitUpdate: false }); setSource(null); }}>Back to editor</button> : <button aria-label="Insert block" title="Insert block (or type /)" disabled={uploading} onMouseDown={event => event.preventDefault()} onClick={event => openAt(event, 'insert')}><Plus size={17}/></button>}
      {source === null && <button aria-label="Editor options" title="Editor options" onMouseDown={event => event.preventDefault()} onClick={event => openAt(event, 'menu')}><MoreHorizontal size={17}/></button>}{uploading && <span role="status">Adding files…</span>}
    </div>}
    {error && <div className="noteEditorError" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
    {finding && <FindBar editor={editor} close={() => setFinding(false)}/>}{!simple && <SuggestionBar editor={editor}/>}
    {source !== null ? <textarea className="noteMarkdownSource" aria-label="Markdown source" value={source} onChange={event => { const { value } = event.target; setSource(value); onChange(() => ({ content: value, document: undefined })); }} spellCheck={false}/> : <>
      {noteId && !embedded && look?.outline !== false && scroller && <FloatingOutline editor={editor} scroller={scroller}/>}
      <EditorContent editor={editor} className="noteEditorScroll" onMouseMove={hover} onMouseDownCapture={beside}/>
      {handle && editable && <div className="noteBlockHandle" data-note-ui data-open={panel?.kind === 'menu' || panel?.kind === 'insert' || undefined} style={{ left: handle.x, top: handle.y }}>
        <button title="Click to add below · Alt+click to add above" aria-label="Insert block below" onMouseDown={event => event.preventDefault()} onClick={event => { if (event.altKey) { insertLine(editor, handle.from, true); return; } openAt(event, 'insert', handle.from); }}><Plus size={15}/></button>
        <button title="Drag to move · Click for options" aria-label="Block actions" draggable onMouseDown={event => event.stopPropagation()} onClick={event => { const { selection } = editor.state; if (!(selection instanceof BlockSelection && selection.positions.includes(handle.from))) selectBlocks(editor, [handle.from]); openAt(event, 'menu'); }} onDragStart={event => { startDrag(editor, event.nativeEvent, handle.from); setPanel(null); }} onDragEnd={() => { endDrag(); setDrop(null); setHandle(null); }}><GripVertical size={15}/></button></div>}
      {drop && <div className="noteDropLine" style={drop}/>}{editable && <><TableControls editor={editor} container={container}/><ColumnResizer editor={editor} container={container}/></>}
      {noteId && !embedded && <CommentMarkers editor={editor} pageId={noteId} container={container} open={(thread, anchor) => setPanel({ kind: 'thread', thread, anchor })}/>}
      {editable && <><TriggerMenu editor={editor} bridge={bridge.current} api={api}/><SelectionToolbar editor={editor} api={api} act={action => { const { from, to } = editor.state.selection, anchor = caret(); if (action === 'suggest') setSuggesting(editor, true); else if (action === 'link') setPanel({ kind: 'link', from, to, anchor }); else if (action === 'math') api.math(true); else if (action === 'react') setPanel({ kind: 'react', from, to, anchor }); else setPanel({ kind: action, anchor } as Panel); }}/></>}
      <LinkHover editor={editor} edit={(range, anchor) => setPanel({ kind: 'link', ...range, anchor })}/></>}
    {offer && <PasteMenu editor={editor} offer={offer} close={() => setOffer(null)} fail={setError}/>}
    {comments && noteId && createPortal(<CommentsPanel editor={editor} pageId={noteId} close={() => setComments(false)} onOpenNote={bridge.current.openNote}/>, workspace || container.current!)}
    {presenting && <BlockPresentation editor={editor} title={pageTitle} fromStart={whole.current} close={() => { setPresenting(false); whole.current = false; }}/>}
    {panel?.kind === 'insert' && <Popover anchor={panel.anchor} label="Insert a block" className="noteBlockMenu" close={close}><InsertMenu editor={editor} api={api} prepare={() => { if (panel.block !== undefined) insertLine(editor, panel.block); }} close={close}/></Popover>}
    {panel?.kind === 'spelling' && <SpellingMenu editor={editor} word={panel.word} from={panel.from} to={panel.to} suggestions={panel.suggestions} anchor={panel.anchor} close={close} more={() => { const block = panel.block; if (block === null) return; selectBlocks(editor, [block]); setPanel({ kind: 'menu', anchor: panel.anchor }); }}/>}
    {panel?.kind === 'menu' && <BlockActionsMenu editor={editor} position={panel.anchor} api={api} close={close} info={page?.updatedAt ? `Page last edited ${new Date(page.updatedAt).toLocaleString()}` : undefined} actions={{ copyLink: copyLinks, present: () => setPresenting(true), source: () => setSource(editor.getMarkdown()), suggest: () => setSuggesting(editor, true), ai: () => { api.ai(); return 'stay'; }, comment: () => { api.comment(); return 'stay'; }, toDatabase: () => run(async () => { const table = tableText(editor); if (!table) return; const database = await window.localflow.notesCall('tableToDatabase', { parentId: noteId, label: 'Table', header: table.header, rows: table.rows }), node = editor.state.doc.nodeAt(table.pos); if (node?.eq(table.node)) editor.view.dispatch(editor.state.tr.replaceWith(table.pos, table.pos + node.nodeSize, editor.schema.nodes.databaseEmbed.create({ id: database.id, label: database.label }))); }) }}/>}
    {panel?.kind === 'media' && <MediaDialog editor={editor} kind={panel.media} pos={panel.pos} anchor={panel.anchor} close={close}/>}
    {panel?.kind === 'table' && <Popover anchor={panel.anchor} label="Insert table" close={close}><TablePicker close={close} insert={(rows, columns, header) => { const cell = (type: string) => ({ type, content: [{ type: 'paragraph' }] }); insertBlocks(editor, [editor.schema.nodeFromJSON({ type: 'table', content: Array.from({ length: rows }, (_row, index) => ({ type: 'tableRow', content: Array.from({ length: columns }, () => cell(header && !index ? 'tableHeader' : 'tableCell')) })) })]); }}/></Popover>}
    {panel?.kind === 'math' && <MathEditor latex={panel.latex} inline={panel.inline} anchor={panel.anchor} close={() => { const node = panel.pos !== undefined && panel.inline ? editor.state.doc.nodeAt(panel.pos) : null; /* The caret goes on behind an inline equation; the focus moves at once, before the popover closes. */ if (node?.type.name === 'inlineMath') { editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, panel.pos! + node.nodeSize))); editor.view.focus(); } else editor.commands.focus(); close(); }} save={latex => {
      if (panel.pos !== undefined) { const node = editor.state.doc.nodeAt(panel.pos); if (!node) return; if (latex) setNode(panel.pos, { latex }); else editor.view.dispatch(editor.state.tr.delete(panel.pos, panel.pos + node.nodeSize)); return; } if (!latex) return;
      if (panel.inline) editor.chain().insertContentAt({ from: panel.from!, to: panel.to! }, { type: 'inlineMath', attrs: { latex } }).run(); else insertBlocks(editor, [editor.schema.nodes.blockMath.create({ latex })]); }}/>}
    {panel?.kind === 'link' && <LinkEditor editor={editor} range={panel} anchor={panel.anchor} close={close}/>}
    {panel?.kind === 'date' && mention?.type.name === 'mention' && <Popover anchor={panel.anchor} label="Date" close={close}><DatePicker value={mention.attrs.value} options={{ clear: false }} onChange={value => { if (value) setNode(panel.pos, { value: { ...value, ...(mention.attrs.value?.format ? { format: mention.attrs.value.format } : {}) } }); }} close={() => { close(); editor.commands.focus(panel.pos + 1); }}/><label className="noteDateFormat">Show as<select aria-label="Date format" value={mention.attrs.value?.format || 'relative'} onChange={event => setNode(panel.pos, { value: { ...mention.attrs.value, format: event.target.value === 'relative' ? undefined : event.target.value } })}><option value="relative">Today, Friday…</option><option value="full">Full date</option><option value="short">Short date</option><option value="ymd">Year-month-day</option></select></label></Popover>}
    {panel?.kind === 'icon' && <Popover anchor={panel.anchor} label="Callout icon" close={close}><IconPicker value={{ iconText: 'x' }} onChange={value => setNode(panel.pos, { icon: iconText(value) })} close={close}/></Popover>}
    {panel?.kind === 'emoji' && <Popover anchor={panel.anchor} label="Emoji" close={close}><IconPicker onChange={value => { editor.chain().focus().insertContent(value.icon ? { type: 'pageIcon', attrs: { src: value.icon, alt: '' } } : value.iconText || '').run(); }} close={close}/></Popover>}
    {panel?.kind === 'react' && noteId && <Popover anchor={panel.anchor} label="Reaction" close={close}><IconPicker only="emoji" close={close} onChange={value => { if (!value.iconText) return; const thread = crypto.randomUUID(), quote = editor.state.doc.textBetween(panel.from, panel.to, ' ').slice(0, 300); run(async () => { await reactTo(noteId, thread, quote, value.iconText!); editor.view.dispatch(editor.state.tr.addMark(panel.from, panel.to, editor.schema.marks.comment.create({ thread }))); }); }}/></Popover>}
    {panel?.kind === 'comment' && noteId && <NewThread editor={editor} pageId={noteId} anchor={panel.anchor} close={close}/>}{panel?.kind === 'thread' && <InlineThread editor={editor} pageId={noteId} target={panel} close={close} onOpenNote={bridge.current.openNote}/>}{panel?.kind === 'ai' && <AiPanel editor={editor} anchor={panel.anchor} prompt={panel.prompt} close={close}/>}
    {panel?.kind === 'page-link' && <Popover anchor={panel.anchor} label="Link to page" close={close}><PagePicker placeholder="Link to page…" choose={page => { close(); insertBlocks(editor, [editor.schema.nodes.pageLink.create({ id: page.id, label: page.label })]); }}/></Popover>}
    {panel?.kind === 'linked' && <Popover anchor={panel.anchor} label="Choose a database" close={close}><PagePicker kinds={['database']} placeholder="Search databases…" choose={page => { close(); run(() => insertBlocksLater(editor, async () => { let target: { id: string; label: string } = page; try { target = await callNotes<{ id: string; label: string }>('databaseLinked', { parentId: noteId, sourceId: page.id, name: page.label }); } catch (failure) { if (!/Unknown notes operation/.test(String(failure))) throw failure; } return [editor.schema.nodes.databaseEmbed.create({ id: target.id, label: target.label || page.label })]; })); }}/></Popover>}
    {panel?.kind === 'move' && <Popover anchor={panel.anchor} label="Move to" close={close}><PagePicker kinds={['note', 'database']} exclude={noteId ? [noteId] : []} placeholder="Move blocks to…" choose={page => { close(); run(() => moveToPage(editor, page.id, page.kind)); }}/></Popover>}
    {panel?.kind === 'page-in' && <Popover anchor={panel.anchor} label="Turn into page in" close={close}><PagePicker placeholder="New page in…" choose={page => { const anchor = panel.anchor; if (page.kind !== 'database') { close(); run(() => pagesFromBlocks(editor, page.id)); return; } run(async () => { if ((await databaseTemplates(page.id)).length) setPanel({ kind: 'page-in-template', database: page, anchor }); else { close(); await pagesFromBlocks(editor, page.id); } }); }}/></Popover>}
    {panel?.kind === 'page-in-template' && <TemplateChoice editor={editor} database={panel.database} anchor={panel.anchor} close={close}/>}
    {panel?.kind === 'agent-work' && <AgentWork editor={editor} agent={panel.agent} pageId={noteId} anchor={panel.anchor} close={close}/>}
    {panel?.kind === 'agent-choose' && <AgentChooser anchor={panel.anchor} close={close} choose={agent => { const anchor = panel.anchor; editor.chain().focus().insertContent([{ type: 'mention', attrs: { kind: 'agent', id: agent.id, label: agent.name, icon: agent.icon || null } }, { type: 'text', text: ' ' }]).run(); setPanel({ kind: 'agent-work', agent, anchor }); }}/>}
    {panel?.kind === 'create' && <Popover anchor={panel.anchor} label="New page in" close={close}><PagePicker placeholder={`Create “${panel.title}” in…`} choose={page => { close(); run(async () => { const made = await window.localflow.notesCreate({ label: panel.title.slice(0, 300), parentId: page.id }); editor.chain().focus().insertContent([{ type: 'mention', attrs: { kind: 'page', id: made.id, label: made.label } }, { type: 'text', text: ' ' }]).run(); }); }}/></Popover>}
  </div>;
}
