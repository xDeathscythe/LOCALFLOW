import { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import type { JSONContent } from '@tiptap/core';
import { ArrowUp, Check, Copy, Link, MessageSquare, MoreHorizontal, Paperclip, Pencil, RotateCcw, SmilePlus, Trash2, X } from 'lucide-react';
import type { CommentThread, NoteAsset, PageComment } from '../../lib/features-editor';
import { assetUrl } from '../../lib/asset-url';
import { commentExtensions } from './blocks/comment-editor';
import { newComment, removeComment, saveThread, toggleReaction, useComments } from './blocks/comment-store';
import type { Bridge } from './blocks/bridge';
import { message } from './blocks/platform';
import { TriggerMenu, type MenuApi } from './blocks/TriggerMenu';
import { below, moveFocus, Popover, type Anchor } from './blocks/Popover';
import { IconPicker } from './IconPicker';
import './blocks/comments.css';
import { showMoment } from '../../lib/dates';
import { pictureOf } from './workspace/data';

export type CommentDraft = Pick<PageComment, 'text' | 'document' | 'files'>;
const ago = (value: string) => { const minutes = Math.round((Date.now() - Date.parse(value)) / 60_000); return minutes < 1 ? 'now' : minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.round(minutes / 60)} h` : new Date(value).toLocaleDateString('en', { month: 'short', day: 'numeric', ...(new Date(value).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); };
const initials = (name: string) => name.split(/\s+/).map(part => [...part][0]).join('').slice(0, 2).toUpperCase();
export const Avatar = ({ name }: { name: string }) => pictureOf(name) ? <img className="noteAvatar" src={pictureOf(name)} alt="" style={{ objectFit: 'cover', padding: 0 }}/> : <span className="noteAvatar" aria-hidden style={{ '--avatar': `var(--note-${['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'][[...name].reduce((sum, char) => sum + char.codePointAt(0)!, 0) % 9]})` } as React.CSSProperties}>{initials(name)}</span>;

/** Write with styles, lists, @ mentions, dates and emoji. Enter sends, Shift+Enter makes a new line. */
export function CommentInput({ initial, placeholder = 'Add a comment…', label = 'Write a comment', autoFocus, submit, cancel, editLast }: { initial?: CommentDraft; placeholder?: string; label?: string; autoFocus?: boolean; submit: (value: CommentDraft) => Promise<unknown>; cancel?: () => void; /** up-arrow in an empty field */ editLast?: () => void }) {
  const [files, setFiles] = useState<NoteAsset[]>(initial?.files || []), [busy, setBusy] = useState(false), [error, setError] = useState(''), [empty, setEmpty] = useState(!initial?.text);
  const send = useRef(() => {}), last = useRef(editLast); last.current = editLast;
  const stop = useRef(cancel), bridge = useRef<Bridge>({ simple: true }); stop.current = cancel;
  const add = async (load: () => Promise<NoteAsset[]>) => { setBusy(true); setError(''); try { const next = await load(); setFiles(current => [...current, ...next].slice(0, 30)); } catch (failure) { setError(message(failure)); } finally { setBusy(false); } };
  const upload = (list: File[]) => add(async () => window.localflow.notesUploadAssets(await Promise.all(list.map(async file => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })))));
  const editor = useEditor({
    immediatelyRender: false, autofocus: autoFocus ? 'end' : false, extensions: commentExtensions(placeholder, bridge.current), content: initial?.document || initial?.text || '', contentType: initial?.document ? 'json' : 'markdown',
    editorProps: {
      attributes: { class: 'noteCommentInput markdownBody', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label },
      handleKeyDown: (view, event) => {
        if (event.isComposing || document.querySelector('.noteTriggerMenu')) return Boolean(bridge.current.menuKey?.(event)) && (event.preventDefault(), true);
        if (event.key === 'Enter' && !event.shiftKey && !event.altKey) { event.preventDefault(); send.current(); return true; }
        if (event.key === 'Escape' && stop.current) { event.preventDefault(); event.stopPropagation(); stop.current(); return true; }
        if (event.key === 'ArrowUp' && last.current && !view.state.doc.textContent) { event.preventDefault(); last.current(); return true; }
        return false;
      },
      handlePaste: (_view, event) => { const list = [...(event.clipboardData?.files || [])]; if (!list.length) return false; event.preventDefault(); void upload(list); return true; },
      handleDrop: (_view, event) => { const list = [...(event.dataTransfer?.files || [])]; if (!list.length) return false; event.preventDefault(); void upload(list); return true; },
    },
    onUpdate: ({ editor }) => setEmpty(editor.isEmpty),
  });
  send.current = () => {
    if (!editor || busy || (editor.isEmpty && !files.length)) return;
    const document = editor.getJSON() as JSONContent, text = editor.getMarkdown().trim(); setBusy(true); setError('');
    submit({ text, document, files: files.length ? files : undefined }).then(() => { if (!editor.isDestroyed) editor.commands.clearContent(true); setFiles([]); }).catch(failure => setError(message(failure))).finally(() => setBusy(false));
  };
  return <div className="noteCommentWrite" data-empty={empty && !files.length}>
    <EditorContent editor={editor}/>{editor && <TriggerMenu editor={editor} bridge={bridge.current} api={menuApi}/>}
    {files.length > 0 && <div className="noteCommentFiles">{files.map((file, index) => <span key={file.url + index}>{file.name}<button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, at) => at !== index))}><X size={12}/></button></span>)}</div>}
    <div className="noteCommentTools"><button type="button" aria-label="Attach files" title="Attach files" disabled={busy} onClick={() => void add(() => window.localflow.notesPickAssets())}><Paperclip size={14}/></button>{cancel && <button type="button" onClick={cancel}>Cancel</button>}<button type="button" className="noteCommentSend" aria-label="Send comment" title="Send · Enter" disabled={busy || (empty && !files.length)} onClick={() => send.current()}><ArrowUp size={14}/></button></div>
    {error && <p role="alert">{error}</p>}
  </div>;
}

// In a comment the menus insert pages, people, dates and emoji, nothing else.
const nothing = () => {}, menuApi: MenuApi = { aiAvailable: false, hasPage: false, media: nothing, table: nothing, math: nothing, page: nothing, pageLink: nothing, database: nothing, linkedDatabase: nothing, mention: nothing, date: nothing, emoji: nothing, ai: nothing, comment: nothing, move: nothing, pageIn: nothing, synced: nothing, createPage: nothing, importPages: nothing, meeting: nothing, templates: nothing, template: nothing, agent: nothing, agentWork: nothing };
/** A stored comment, drawn by the same editor that wrote it. */
function CommentText({ comment, onOpenNote }: { comment: PageComment; onOpenNote?: (id: string) => void }) {
  const open = useRef(onOpenNote); open.current = onOpenNote; const bridge = useRef<Bridge>({ simple: true, openNote: id => { if (open.current) open.current(id); else window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })); } });
  const editor = useEditor({ immediatelyRender: false, editable: false, extensions: commentExtensions('', bridge.current), content: comment.document || comment.text, contentType: comment.document ? 'json' : 'markdown', editorProps: { attributes: { class: 'markdownBody noteCommentBody' } } }, [comment.text, comment.editedAt]);
  return <EditorContent editor={editor}/>;
}

function Files({ files }: { files: NoteAsset[] }) {
  return <div className="noteCommentFiles">{files.map(file => file.mime.startsWith('image/') ? <button key={file.url} type="button" aria-label={`Open ${file.name}`} onClick={() => void window.localflow.notesOpenAsset(file.url)}><img src={assetUrl(file.url)} alt={file.name}/></button>
    : file.mime.startsWith('video/') ? <video key={file.url} src={assetUrl(file.url)} controls preload="metadata"/> : file.mime.startsWith('audio/') ? <audio key={file.url} src={assetUrl(file.url)} controls preload="metadata"/>
      : <button key={file.url} type="button" onClick={() => void window.localflow.notesOpenAsset(file.url)}><Paperclip size={12}/>{file.name}</button>)}</div>;
}

export function ThreadView({ pageId, thread, onShow, autoReply, showQuote = true, onOpenNote }: { pageId: string; thread: CommentThread; showQuote?: boolean; /** goes to the commented place */ onShow?: () => void; autoReply?: boolean; onOpenNote?: (id: string) => void }) {
  const [editing, setEditing] = useState(''), [menu, setMenu] = useState<{ comment: PageComment; anchor: Anchor } | null>(null), [react, setReact] = useState<{ comment: PageComment; anchor: Anchor } | null>(null), [error, setError] = useState('');
  const run = (work: () => Promise<unknown>) => { setError(''); void work().catch(failure => setError(message(failure))); };
  const save = (patch: Partial<CommentThread>) => saveThread(pageId, { ...thread, ...patch });
  const update = (next: PageComment) => save({ comments: thread.comments.map(comment => comment.id === next.id ? next : comment) });
  return <article className="noteThread" data-thread={thread.id} data-resolved={thread.resolved} aria-label={`Discussion${thread.quote ? ` about ${thread.quote}` : ''}`}>
    {showQuote && thread.quote && <button type="button" className="noteThreadQuote" onClick={onShow} disabled={!onShow}>{thread.quote}</button>}
    {thread.comments.map((comment, index) => <div className="noteComment" key={comment.id}>
      <header><Avatar name={comment.by}/><strong>{comment.by}</strong><time dateTime={comment.createdAt} title={showMoment(comment.createdAt)}>{ago(comment.createdAt)}{comment.editedAt && ' · edited'}</time>
        <span className="noteCommentActions"><button type="button" aria-label="Add reaction" title="Add reaction" onClick={event => setReact({ comment, anchor: below(event.currentTarget) })}><SmilePlus size={14}/></button>
          {index === 0 && <button type="button" aria-label={thread.resolved ? 'Reopen discussion' : 'Resolve discussion'} title={thread.resolved ? 'Reopen' : 'Resolve'} onClick={() => run(() => save({ resolved: !thread.resolved }))}>{thread.resolved ? <RotateCcw size={14}/> : <Check size={14}/>}</button>}
          <button type="button" aria-label="Comment options" title="More" onClick={event => setMenu({ comment, anchor: below(event.currentTarget) })}><MoreHorizontal size={14}/></button></span></header>
      {editing === comment.id ? <CommentInput autoFocus label="Edit comment" initial={comment} cancel={() => setEditing('')} submit={async value => { await update({ ...comment, ...value, editedAt: new Date().toISOString() }); setEditing(''); }}/>
        : <div className="noteCommentText"><CommentText comment={comment} onOpenNote={onOpenNote}/></div>}
      {comment.files && editing !== comment.id && <Files files={comment.files}/>}
      {comment.reactions && <div className="noteReactions">{Object.entries(comment.reactions).map(([emoji, people]) => <button key={emoji} type="button" title={people.join(', ')} aria-label={`${emoji} ${people.length}`} onClick={() => run(() => update(toggleReaction(comment, emoji)))}>{emoji} {people.length}</button>)}</div>}
    </div>)}
    {!thread.resolved && <CommentInput autoFocus={autoReply} placeholder="Reply…" label="Reply" editLast={() => setEditing(thread.comments.at(-1)!.id)} submit={value => save({ comments: [...thread.comments, newComment(value)] })}/>}
    {error && <p role="alert">{error}</p>}
    {react && <Popover anchor={react.anchor} label="Reaction" close={() => setReact(null)}><IconPicker only="emoji" close={() => setReact(null)} onChange={value => { if (value.iconText) run(() => update(toggleReaction(react.comment, value.iconText!))); }}/></Popover>}
    {menu && <Popover anchor={menu.anchor} label="Comment options" role="menu" className="noteSmallMenu" close={() => setMenu(null)}><div onKeyDown={moveFocus}>
      <button type="button" role="menuitem" onClick={() => { setEditing(menu.comment.id); setMenu(null); }}><Pencil size={14}/>Edit</button>
      <button type="button" role="menuitem" onClick={() => { void window.localflow.copyText(menu.comment.text); setMenu(null); }}><Copy size={14}/>Copy text</button>
      <button type="button" role="menuitem" onClick={() => { void window.localflow.copyText(`localflow-note://${pageId}#comment-${thread.id}`); setMenu(null); }}><Link size={14}/>Copy link to comment</button>
      <button type="button" role="menuitem" onClick={() => { const { comment } = menu; setMenu(null); run(() => removeComment(pageId, thread.id, thread.comments[0].id === comment.id && thread.comments.length === 1 ? undefined : comment.id)); }}><Trash2 size={14}/>Delete</button>
      {thread.comments.length > 1 && <button type="button" role="menuitem" onClick={() => { setMenu(null); run(() => removeComment(pageId, thread.id)); }}><Trash2 size={14}/>Delete discussion</button>}
    </div></Popover>}
  </article>;
}

/** Discussions about the page as a whole, at its top. Each new comment starts its own discussion. */
export function PageComments({ pageId, property, focusNew, onOpenNote }: { pageId: string; focusNew?: boolean; /** only the discussions of this property value */ property?: string; onOpenNote?: (id: string) => void }) {
  const threads = useComments(pageId).filter(thread => property ? thread.kind === 'property' && thread.property === property : thread.kind === 'page');
  const open = threads.filter(thread => !thread.resolved), resolved = threads.length - open.length, [showResolved, setShowResolved] = useState(false), section = useRef<HTMLElement>(null);
  useEffect(() => { const add = () => section.current?.querySelector<HTMLElement>('.notePageCommentNew .noteCommentInput')?.focus(); window.addEventListener('localflow-page-comment', add); return () => window.removeEventListener('localflow-page-comment', add); }, []);
  return <section ref={section} className="notePageComments" aria-label="Page comments">
    {(showResolved ? threads : open).map(thread => <ThreadView key={thread.id} pageId={pageId} thread={thread} onOpenNote={onOpenNote}/>)}
    {resolved > 0 && <button type="button" className="noteQuietButton" onClick={() => setShowResolved(!showResolved)}><MessageSquare size={13}/>{showResolved ? 'Hide resolved' : `${resolved} resolved`}</button>}
    <div className="notePageCommentNew"><CommentInput autoFocus={focusNew} submit={value => saveThread(pageId, { id: crypto.randomUUID(), kind: property ? 'property' : 'page', ...(property ? { property } : {}), comments: [newComment(value)] })}/></div>
  </section>;
}
