// The inbox tab of open comment threads: read, answer and resolve them without opening the page.
import { useEffect, useMemo, useState } from 'react';
import { Check, CornerDownLeft, MessageSquare } from 'lucide-react';
import type { CommentThread } from '../../../lib/features-editor';
import type { InboxItem } from '../../../lib/features-workspace';
import { ago, errorText, showToast, useWorkspace } from './data';
import './inbox-more.css';

const shown = 3;
export function InboxComments({ open }: { open: (ref: string, newTab?: boolean) => void }) {
  const workspace = useWorkspace(), [threads, setThreads] = useState<CommentThread[] | null>(null), [error, setError] = useState(''), [drafts, setDrafts] = useState<Record<string, string>>({}), [busy, setBusy] = useState('');
  const load = () => void window.localflow.notesCall('commentsAll', { resolved: false, limit: 300 }).then(value => { setThreads(value.threads); setError(''); }, failure => setError(errorText(failure)));
  useEffect(() => { load(); let timer: ReturnType<typeof setTimeout>; const off = window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed') { clearTimeout(timer); timer = setTimeout(load, 150); } }); return () => { clearTimeout(timer); off(); }; }, []);
  const groups = useMemo(() => { const map = new Map<string, CommentThread[]>(); for (const thread of [...(threads || [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) map.set(thread.pageId, [...(map.get(thread.pageId) || []), thread]); return [...map.values()]; }, [threads]);
  const store = async (thread: CommentThread, patch: Partial<CommentThread>) => { setBusy(thread.id); try { const { page: _page, updatedAt: _updated, pageId, ...rest } = thread; await window.localflow.notesCall('commentsSave', { pageId, thread: { ...rest, ...patch } }); load(); return true; } catch (failure) { setError(errorText(failure)); return false; } finally { setBusy(''); } };
  const reply = async (thread: CommentThread) => { const text = (drafts[thread.id] || '').trim(); if (!text) return; if (await store(thread, { comments: [...thread.comments, { id: crypto.randomUUID(), text, by: workspace.settings.user.name || 'Me', createdAt: new Date().toISOString() }] })) setDrafts(current => ({ ...current, [thread.id]: '' })); };
  const resolve = async (thread: CommentThread) => { if (await store(thread, { resolved: true })) showToast({ text: 'Comment resolved', action: { label: 'Undo', run: () => void store({ ...thread }, { resolved: false }) } }); };
  return <div className="wsInbox wsInboxComments">{error && <p role="alert" className="wsError">{error}</p>}
    {groups.map(group => <section key={group[0].pageId}><header><MessageSquare size={14}/><button type="button" onClick={() => open(group[0].pageId)}>{group[0].page || 'Page'}</button><small>{group.length === 1 ? '1 open thread' : `${group.length} open threads`}</small></header>
      {group.map(thread => <article key={thread.id} className="wsThread" aria-label={`Comment by ${thread.comments[0]?.by || 'someone'}`}>
        {thread.quote && <button type="button" className="wsThreadQuote" dir="auto" onClick={() => open(thread.blockId ? `${thread.pageId}#block-${thread.blockId}` : thread.pageId)}>{thread.quote}</button>}
        {thread.comments.length > shown && <small className="wsThreadMore">{thread.comments.length - shown} earlier</small>}
        {thread.comments.slice(-shown).map(comment => <div key={comment.id} className="wsThreadComment"><strong>{comment.by}</strong><time title={new Date(comment.createdAt).toLocaleString()}>{ago(comment.createdAt)}</time><p dir="auto">{comment.text || (comment.files?.length ? `${comment.files.length} file${comment.files.length > 1 ? 's' : ''}` : '')}</p></div>)}
        <form className="wsThreadReply" onSubmit={event => { event.preventDefault(); void reply(thread); }}><input aria-label={`Reply to ${thread.comments[0]?.by || 'comment'}`} placeholder="Reply…" value={drafts[thread.id] || ''} disabled={busy === thread.id} onChange={event => setDrafts(current => ({ ...current, [thread.id]: event.target.value }))}/><button type="submit" aria-label="Send reply" title="Send reply" disabled={!drafts[thread.id]?.trim() || busy === thread.id}><CornerDownLeft size={13}/></button><button type="button" aria-label="Resolve" title="Resolve" disabled={busy === thread.id} onClick={() => void resolve(thread)}><Check size={13}/></button></form>
      </article>)}</section>)}
    {threads && !threads.length && <p className="wsEmpty">No open comments.</p>}
  </div>;
}

const kinds: [InboxItem['kind'], string][] = [['reminder', 'Reminders'], ['comment', 'Comments'], ['mention', 'Mentions'], ['automation', 'Automations'], ['import', 'Imports'], ['backup', 'Backups'], ['verification', 'Verifications'], ['update', 'Other notices']];
/** Which kinds of notices also show as a system notification. */
export function NoticeKinds({ quiet, change }: { quiet: InboxItem['kind'][]; change: (quiet: InboxItem['kind'][]) => void }) {
  return <fieldset className="wsNoticeKinds"><legend>Notify me about</legend>{kinds.map(([kind, label]) => <label key={kind} className="wsCheck"><input type="checkbox" checked={!quiet.includes(kind)} onChange={event => change(event.target.checked ? quiet.filter(item => item !== kind) : [...quiet, kind])}/>{label}</label>)}</fieldset>;
}
