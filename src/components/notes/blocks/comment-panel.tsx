import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { Check, MessageSquare, X } from 'lucide-react';
import type { CommentThread } from '../../../lib/features-editor';
import { Avatar, CommentInput, ThreadView } from '../Comments';
import { targetBlocks } from './block-ops';
import { newComment, saveThread, useComments } from './comment-store';
import { localUser } from './pages';
import { below, Popover, type Anchor } from './Popover';
import { revealPosition } from './structure';
import { isSuggesting, resolveSuggestions, setSuggesting, suggestionsOf, type Suggestion } from './suggest';

/** Where a thread is in the text: its marked words or its block. */
export function threadPlace(doc: ProseNode, thread: CommentThread): { from: number; to: number } | null {
  let from = -1, to = -1; const id = thread.suggestion || thread.id;
  doc.descendants((node, pos) => {
    if (thread.suggestion ? node.marks.some(mark => /^(insertion|deletion)$/.test(mark.type.name) && mark.attrs.id === id) : node.marks.some(mark => mark.type.name === 'comment' && mark.attrs.thread === id)) { if (from < 0) from = pos; to = pos + node.nodeSize; }
    if (thread.kind === 'block' && node.attrs.blockId === thread.blockId) { from = pos; to = pos + node.nodeSize; return false; } return from < 0 || !node.isBlock || pos < to + 1;
  }); return from < 0 ? null : { from, to };
}
/** Comments written with earlier versions are stored in the block itself. They move into threads when somebody answers. */
type Legacy = { pos: number; comments: { id: string; text: string; createdAt: string; resolved?: boolean }[]; node: ProseNode };
const legacyOf = (doc: ProseNode) => { const list: Legacy[] = []; doc.descendants((node, pos) => { if (node.attrs.comments?.length) list.push({ pos, comments: node.attrs.comments, node }); }); return list; };
export async function moveLegacyComments(editor: Editor, pageId: string) {
  const list = legacyOf(editor.state.doc); if (!list.length || !editor.isEditable) return; const { tr } = editor.state;
  for (const { pos, comments, node } of list) {
    const blockId = node.attrs.blockId || crypto.randomUUID();
    for (const comment of comments) await saveThread(pageId, { id: comment.id, kind: 'block', blockId, quote: node.textContent.slice(0, 200) || undefined, resolved: Boolean(comment.resolved), createdAt: comment.createdAt, comments: [{ id: comment.id, text: comment.text, by: localUser().name, createdAt: comment.createdAt }] });
    const current = tr.doc.nodeAt(pos); if (current?.eq(node)) { tr.setNodeAttribute(pos, 'comments', []); if (!node.attrs.blockId) tr.setNodeAttribute(pos, 'blockId', blockId); }
  }
  if (tr.docChanged) editor.view.dispatch(tr.setMeta('addToHistory', false));
}

/** Writes a new discussion about the selection: words get a mark, whole blocks are remembered by their id. */
export function NewThread({ editor, pageId, anchor, close }: { editor: Editor; pageId: string; anchor: Anchor; close: () => void }) {
  const target = useRef<{ from: number; to: number; text: boolean; block: number; quote: string } | null>(null);
  if (!target.current) { const { state } = editor, { selection } = state, text = selection instanceof TextSelection && !selection.empty, [block = -1] = targetBlocks(state); target.current = { from: selection.from, to: selection.to, text, block, quote: (text ? state.doc.textBetween(selection.from, selection.to, ' ', ' ') : block >= 0 ? state.doc.nodeAt(block)!.textContent : '').slice(0, 300) }; }
  return <Popover anchor={anchor} label="New comment" className="noteThreadPopover" close={close}><CommentInput autoFocus submit={async value => {
    const { from, to, text, block, quote } = target.current!, id = crypto.randomUUID(), { tr, schema, doc } = editor.state; let blockId: string | undefined;
    if (text) tr.addMark(from, to, schema.marks.comment.create({ thread: id })); else { const node = block >= 0 ? doc.nodeAt(block) : null; if (!node || !('blockId' in node.attrs)) throw new Error('Select text or a block to comment on.'); blockId = node.attrs.blockId || crypto.randomUUID(); if (!node.attrs.blockId) tr.setNodeAttribute(block, 'blockId', blockId); }
    await saveThread(pageId, { id, kind: text ? 'text' : 'block', blockId, quote: quote || undefined, comments: [newComment(value)] }); if (tr.docChanged) editor.view.dispatch(tr.setMeta('suggested', true)); close();
  }}/></Popover>;
}

function SuggestionCard({ editor, pageId, suggestion, thread, show }: { editor: Editor; pageId?: string; suggestion: Suggestion; thread?: CommentThread; show?: () => void }) {
  const [talking, setTalking] = useState(Boolean(thread));
  return <article className="noteSuggestion" aria-label="Suggested edit"><header><Avatar name={suggestion.by || 'Me'}/><strong>{suggestion.by || 'Me'}</strong><span>{editor.isEditable && <><button type="button" aria-label="Accept suggestion" title="Accept" onClick={() => resolveSuggestions(editor, true, suggestion.id)}><Check size={14}/></button><button type="button" aria-label="Reject suggestion" title="Reject" onClick={() => resolveSuggestions(editor, false, suggestion.id)}><X size={14}/></button></>}{pageId && <button type="button" aria-label="Discuss suggestion" title="Discuss" onClick={() => setTalking(true)}><MessageSquare size={14}/></button>}</span></header>
    <button type="button" className="noteSuggestionText" onClick={show} disabled={!show}>{suggestion.added && <><small>Add</small><ins>{suggestion.added.slice(0, 240)}</ins></>}{suggestion.removed && <><small>Remove</small><del>{suggestion.removed.slice(0, 240)}</del></>}</button>
    {pageId && talking && (thread ? <ThreadView pageId={pageId} thread={thread}/> : <CommentInput autoFocus label="Discuss suggestion" submit={value => saveThread(pageId, { id: crypto.randomUUID(), kind: 'text', suggestion: suggestion.id, quote: (suggestion.added || suggestion.removed).slice(0, 200), comments: [newComment(value)] })}/>)}</article>;
}
/** Under the words one clicks: the discussion, or the suggested edit. */
export function InlineThread({ editor, pageId, target, close, onOpenNote }: { editor: Editor; pageId?: string; target: { thread?: string; suggestion?: string; anchor: Anchor }; close: () => void; onOpenNote?: (id: string) => void }) {
  const threads = useComments(pageId), thread = threads.find(value => target.thread ? value.id === target.thread : value.suggestion === target.suggestion), suggestion = useEditorState({ editor, selector: ({ editor }) => target.suggestion ? suggestionsOf(editor.state.doc).find(value => value.id === target.suggestion) : undefined });
  const gone = target.suggestion ? !suggestion : thread?.resolved || threads.length > 0 && !thread; useEffect(() => { if (gone) close(); }, [gone]); if (gone) return null;
  return <Popover anchor={target.anchor} label={target.suggestion ? 'Suggested edit' : 'Discussion'} className="noteThreadPopover" focus={false} close={close}>{suggestion ? <SuggestionCard editor={editor} pageId={pageId} suggestion={suggestion} thread={thread}/> : thread && pageId ? <ThreadView pageId={pageId} thread={{ ...thread, quote: undefined }} autoReply onOpenNote={onOpenNote}/> : <p>Loading…</p>}</Popover>;
}

/** All discussions and suggestions of the page beside the text. */
export function CommentsPanel({ editor, pageId, close, onOpenNote }: { editor: Editor; pageId: string; close: () => void; onOpenNote?: (id: string) => void }) {
  const threads = useComments(pageId), [filter, setFilter] = useState<'open' | 'resolved' | 'all'>('open'), [person, setPerson] = useState(''), suggestions = useEditorState({ editor, selector: ({ editor }) => suggestionsOf(editor.state.doc) }), doc = useEditorState({ editor, selector: ({ editor }) => editor.state.doc });
  useEffect(() => { void moveLegacyComments(editor, pageId).catch(console.error); }, []);
  const people = [...new Set(threads.flatMap(thread => thread.comments.map(comment => comment.by)))], shown = useMemo(() => threads.filter(thread => !thread.suggestion && (filter === 'all' || thread.resolved === (filter === 'resolved')) && (!person || thread.comments.some(comment => comment.by === person))).map(thread => ({ thread, place: threadPlace(doc, thread) })).sort((a, b) => (a.place?.from ?? -1) - (b.place?.from ?? -1)), [threads, filter, person, doc]);
  return <aside className="noteCommentsPanel" aria-label="All comments"><header><strong>Comments</strong><select aria-label="Show comments" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}><option value="open">Open</option><option value="resolved">Resolved</option><option value="all">All</option></select>{people.length > 1 && <select aria-label="Person" value={person} onChange={event => setPerson(event.target.value)}><option value="">Everybody</option>{people.map(name => <option key={name}>{name}</option>)}</select>}<button type="button" aria-label="Close comments" onClick={close}><X size={15}/></button></header>
    <div>{filter !== 'resolved' && suggestions.length > 0 && <section><small>Suggested edits · {suggestions.length}</small>{suggestions.map(suggestion => <SuggestionCard key={suggestion.id} editor={editor} pageId={pageId} suggestion={suggestion} thread={threads.find(thread => thread.suggestion === suggestion.id && !thread.resolved)} show={() => revealPosition(editor, suggestion.from)}/>)}</section>}
      {shown.map(({ thread, place }) => <ThreadView key={thread.id} pageId={pageId} thread={thread} onOpenNote={onOpenNote} onShow={place ? () => revealPosition(editor, place.from) : undefined}/>)}{!shown.length && !(suggestions.length && filter !== 'resolved') && <p>{filter === 'resolved' ? 'Nothing was resolved yet.' : 'No open comments. Select text and press the comment button to start one.'}</p>}</div></aside>;
}
/** Small counters at the right of commented blocks. */
export function CommentMarkers({ editor, pageId, container, open }: { editor: Editor; pageId: string; container: React.RefObject<HTMLDivElement | null>; open: (thread: string, anchor: Anchor) => void }) {
  const threads = useComments(pageId).filter(thread => !thread.resolved && thread.kind !== 'page' && thread.kind !== 'property' && !thread.suggestion), [marks, setMarks] = useState<{ top: number; left: number; count: number; thread: string }[]>([]);
  useLayoutEffect(() => {
    let frame = 0; const place = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      if (!container.current || editor.isDestroyed) return; const base = container.current.getBoundingClientRect(), box = editor.view.dom.getBoundingClientRect(), right = box.right - parseFloat(getComputedStyle(editor.view.dom).paddingRight), lines = new Map<number, { top: number; left: number; count: number; thread: string }>();
      for (const thread of threads) { const at = threadPlace(editor.state.doc, thread); if (!at) continue; let top; try { const dom = thread.kind === 'block' ? editor.view.nodeDOM(at.from) : null; top = dom instanceof HTMLElement ? dom.getBoundingClientRect().top + 3 : editor.view.coordsAtPos(at.from).top; if (dom instanceof HTMLElement && !dom.offsetParent) continue; } catch { continue; } const key = Math.round((top - base.top) / 8), line = lines.get(key); if (line) line.count++; else lines.set(key, { top: top - base.top, left: Math.min(right - base.left + 8, base.width - 42), count: 1, thread: thread.id }); }
      setMarks(current => { const next = [...lines.values()]; return JSON.stringify(current) === JSON.stringify(next) ? current : next; });
    }); }; place(); editor.on('update', place); const observer = new ResizeObserver(place); observer.observe(editor.view.dom); return () => { cancelAnimationFrame(frame); editor.off('update', place); observer.disconnect(); };
  }, [threads.map(thread => thread.id + thread.resolved).join(), editor]);
  return <>{marks.map(mark => <button key={mark.thread} type="button" data-note-ui className="noteCommentMarker" aria-label={`${mark.count} ${mark.count === 1 ? 'discussion' : 'discussions'} here`} style={{ top: mark.top, left: mark.left }} onClick={event => open(mark.thread, below(event.currentTarget))}><MessageSquare size={13}/>{mark.count}</button>)}</>;
}
/** While suggesting: what is open and how to finish. */
export function SuggestionBar({ editor }: { editor: Editor }) {
  const { on, count } = useEditorState({ editor, selector: ({ editor }) => ({ on: isSuggesting(editor.state), count: suggestionsOf(editor.state.doc).length }) }); if (!on && !count || !editor.isEditable) return null;
  return <div className="noteSuggestBar" role="status"><span>{on ? 'Suggesting edits' : 'Suggested edits'}{count > 0 && ` · ${count}`}</span>{count > 0 && <><button type="button" onClick={() => resolveSuggestions(editor, true)}>Accept all</button><button type="button" onClick={() => resolveSuggestions(editor, false)}>Reject all</button></>}<button type="button" onClick={() => { setSuggesting(editor, !on); editor.commands.focus(); }}>{on ? 'Done' : 'Suggest more'}</button></div>;
}
