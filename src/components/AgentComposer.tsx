import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useNotesTree, type PageEntry } from './ai/ai';
import { PagePicker } from './ai/PagePicker';
import { below, Popover, type Anchor } from './notes/blocks/Popover';
import { StormyModels } from './StormyModels';
import { ArrowUp, NotebookPen, Plus, ShieldCheck, Square, X, FileText } from 'lucide-react';
import type { NiwaModel, NiwaSettings, NiwaSnapshot } from '../lib/niwa';

type Draft = { input: string; attachments: string[]; notes: Pick<PageEntry, 'id' | 'title'>[] };
const empty: Draft = { input: '', attachments: [], notes: [] };

export function AgentComposer({ draftKey, loadingModels, connected, snapshot, disabled, busy, voiceControls, configure, connect, send, interrupt, onError, allowAttachments = true, claude, placeholder = 'Ask Stormy or attach a note' }: {
  draftKey: string; loadingModels: boolean; connected: boolean;
  snapshot: NiwaSnapshot | null; disabled: boolean; busy: boolean; voiceControls: ReactNode;
  allowAttachments?: boolean; placeholder?: string;
  claude?: { selected: boolean; models: NiwaModel[]; ready: boolean };
  configure: (patch: Partial<NiwaSettings>) => Promise<void>; connect: () => void; send: (text: string, notes?: Draft['notes']) => Promise<void>; interrupt: () => void; onError: (message: string) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const draft = drafts[draftKey] || empty;
  const { input, attachments, notes } = draft;
  const edit = (patch: Partial<Draft>) => setDrafts(all => ({ ...all, [draftKey]: { ...(all[draftKey] || empty), ...patch } }));
  const [picker, setPicker] = useState<Anchor | null>(null);
  const tree = useNotesTree(Boolean(picker));
  useEffect(() => { setPicker(null); }, [draftKey]);
  useEffect(() => window.localflow.onNiwaEvent(event => {
    if (event.type === 'notes-changed' && event.workspace) {
      setPicker(null);
      setDrafts(all => Object.fromEntries(Object.entries(all).map(([key, value]) => [key, { ...value, notes: [] }])));
    }
  }), []);
  const hasNotes = !claude?.selected && notes.length > 0;
  const hasInput = Boolean(input.trim() || attachments.length || hasNotes);
  // A Claude task runs in the background, so a busy Codex turn or a call does not hold back its message.
  const blocked = claude?.selected ? !claude.ready : disabled || busy;
  const sending = useRef(false), generation = useRef(draftKey);
  generation.current = draftKey;
  const submit = async () => {
    const text = [
      input.trim(),
      attachments.length ? `Attached local files:\n${attachments.map(path => JSON.stringify(path)).join('\n')}` : '',
    ].filter(Boolean).join('\n\n');
    if (!hasInput || blocked || sending.current) return;
    sending.current = true;
    try {
      await send(text, hasNotes ? notes : undefined);
      setDrafts(all => {
        if (all[draftKey] !== draft) return all;
        const next = { ...all };
        if (claude?.selected && notes.length) next[draftKey] = { ...empty, notes };
        else delete next[draftKey];
        return next;
      });
    }
    catch (error) { onError(String(error)); }
    finally { sending.current = false; }
  };
  const attach = async () => {
    const before = generation.current;
    try { const paths = await window.localflow.niwaSelectFiles(); if (generation.current === before) edit({ attachments: [...new Set([...attachments, ...paths])] }); }
    catch (error) { onError(String(error)); }
  };
  const textarea = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const element = textarea.current; if (element) { element.style.height = '0px'; element.style.height = `${Math.min(180, Math.max(44, element.scrollHeight))}px`; } }, [input]);
  return <div className="niwaComposer" data-has-input={hasInput}>
    {!!attachments.length && <div className="chatAttachments">{attachments.map(path => <span key={path} title={path}><FileText size={13} /><span>{path.split(/[\\/]/).at(-1)}</span><button aria-label={`Remove ${path}`} onClick={() => edit({ attachments: attachments.filter(item => item !== path) })}><X size={12} /></button></span>)}</div>}
    {hasNotes && <div className="chatAttachments">{notes.map(note => <span key={note.id}>
      <NotebookPen size={13}/><span>{note.title}</span>
      <button aria-label={`Remove ${note.title}`} onClick={() => edit({ notes: notes.filter(entry => entry.id !== note.id) })}><X size={12}/></button>
    </span>)}</div>}
    {picker && <Popover anchor={picker} label="Attach a note" className="stormyNotes" close={() => setPicker(null)}>
      <PagePicker entries={tree.entries} kinds={['note']} close={() => setPicker(null)} choose={({ id, title }) => {
        if (!notes.some(note => note.id === id)) edit({ notes: [...notes, { id, title }] });
        setPicker(null);
        requestAnimationFrame(() => textarea.current?.focus());
      }}/>
    </Popover>}
    <textarea ref={textarea} aria-label="Message Stormy" value={input} onChange={event => edit({ input: event.target.value })} placeholder={placeholder} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (!event.repeat) void submit(); } }} />
    <div className="composerFooter">
      {allowAttachments && <button className="composerAdd" title="Add files" aria-label="Add files" disabled={blocked} onClick={attach}><Plus size={18} /></button>}
      {!claude?.selected && <button className="composerAdd" disabled={blocked} aria-label="Attach a note" title="Attach a note"
        aria-expanded={!!picker} onClick={event => setPicker(below(event.currentTarget))}><NotebookPen size={16}/></button>}
      {snapshot && <label className="composerPermissions" title="Agent permissions"><ShieldCheck size={14} /><select aria-label="Agent permissions" value={snapshot.settings.access} disabled={disabled} onChange={event => void configure({ access: event.target.value as NiwaSettings['access'] })}><option value="read">Read only</option><option value="workspace">Ask for approval</option><option value="full">Full access</option></select></label>}
      {snapshot && <StormyModels snapshot={snapshot} claude={claude} disabled={disabled} loading={loadingModels}
        connected={connected} refresh={connect} configure={configure}/>}
      {voiceControls}
      {busy && <button className="composerSend" title="Stop task" aria-label="Stop task" onClick={interrupt}><Square size={14} fill="currentColor" /></button>}
      {(!busy || claude?.selected) && hasInput && <button className="composerSend" disabled={blocked && !!claude?.selected} title={claude?.selected ? 'Start a background task' : 'Send message'} aria-label={claude?.selected ? 'Start a background task' : 'Send message'} onClick={() => void submit()}><ArrowUp size={18} /></button>}
    </div>
  </div>;
}
