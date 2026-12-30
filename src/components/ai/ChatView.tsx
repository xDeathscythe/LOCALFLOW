import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AssistantFace } from './AssistantFace';
import { ArrowUp, AtSign, Check, ChevronRight, CircleStop, Clipboard, Download, FileText, Globe, ListPlus, Paperclip, Pencil, RotateCcw, Sparkles, TextSelect, ThumbsDown, ThumbsUp, Undo2, X, Hammer, User, CalendarDays, Plug, Star, Info } from 'lucide-react';
import type { AiApproval, AiChat, AiMessage, AiEvent, ChatMode } from '../../lib/features-ai';
import { MarkdownContent } from '../MarkdownContent';
import { BuildDialog } from './BuildDialog';
import { AnswerCharts } from './AnswerCharts';
import { ContextPicker, dayText, type Days } from './ContextPicker';
import { OutsideTools } from './OutsideTools';
import { ModelCompare } from './ModelCompare';
import { PageIcon } from './PagePicker';
import { errorText, openPage, saveDraft, type useAi, type useNotesTree } from './ai';
import type { AskRequest } from './AskPanel';

type Ai = ReturnType<typeof useAi>; type Tree = ReturnType<typeof useNotesTree>;
const MODES: { id: ChatMode; label: string; hint: string }[] = [{ id: 'ask', label: 'Ask', hint: 'Answer, and change notes when you ask for it' }, { id: 'plan', label: 'Plan first', hint: 'Ask questions and propose a plan, change nothing' }, { id: 'research', label: 'Research', hint: 'Search widely and write a report' }];
const LANGUAGES = ['English', 'German', 'French', 'Spanish', 'Italian', 'Portuguese', 'Dutch', 'Polish', 'Serbian', 'Croatian', 'Turkish', 'Ukrainian', 'Russian', 'Arabic', 'Hindi', 'Chinese', 'Japanese', 'Korean'];

export function NotConnected({ ai, onSettings }: { ai: Ai; onSettings: (tab: 'niwa' | 'notes' | 'connections') => void }) {
  if (!ai.status || (ai.status.enabled && ai.status.connected)) return null;
  return <div className="aiNotConnected" role="status">{!ai.status.enabled ? <><strong>AI is turned off</strong><span>Nothing from your notes is sent anywhere.</span><button onClick={() => onSettings('niwa')}>Open settings</button></>
    : <><strong>No AI account is connected</strong><span>{ai.status.error || 'Connect your ChatGPT account or an OpenAI key to use AI in Notes. Everything else works without it.'}</span><div><button onClick={() => onSettings('niwa')}>Connect</button><button onClick={() => void ai.refresh(true)}>Check again</button></div></>}</div>;
}
export function ApprovalCard({ approval, answer, chat = false }: { approval: AiApproval; answer: (allow: boolean | 'all') => void; chat?: boolean }) {
  return <section className="aiApproval" aria-label={`Allow: ${approval.title}`}>
    <strong>{approval.title}</strong>{approval.page && <button className="aiSource" onClick={() => openPage(approval.page!.id)}><FileText size={12} />{approval.page.title}</button>}
    {approval.lines.length > 0 && <ul>{approval.lines.map(line => <li key={line}>{line}</li>)}</ul>}
    {approval.before !== undefined && <div className="aiChange" data-kind="before"><small>Now</small><pre>{approval.before}</pre></div>}{approval.after !== undefined && <div className="aiChange" data-kind="after"><small>{approval.before === undefined ? 'New text' : 'After'}</small><pre>{approval.after}</pre></div>}
    <div className="aiButtons"><button className="primary" onClick={() => answer(true)}>Allow</button>{(chat || approval.always) && <button onClick={() => answer('all')}>{approval.always || 'Allow all in this chat'}</button>}<button onClick={() => answer(false)}>Decline</button></div>
  </section>;
}
export function Steps({ steps, running, seconds }: { steps: AiMessage['steps']; running: boolean; seconds?: number }) {
  if (!steps?.length) return running ? <p className="aiThinking" role="status">Thinking…</p> : null;
  return <details className="aiSteps"><summary><ChevronRight size={12} />{running ? steps.filter(step => step.status === 'running').at(-1)?.title || 'Thinking…' : `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${seconds ? ` · ${seconds} s` : ''}`}</summary><ol>{steps.map(step => <li key={step.id} data-status={step.status}>{step.title}{step.error && <small>{step.error}</small>}</li>)}</ol></details>;
}
export function Changes({ changes, undone, undo }: { changes: AiMessage['changes']; undone?: boolean; undo: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  if (!changes?.length) return null;
  return <div className="aiChanges" aria-label="Changes"><ul>{changes.map(change => <li key={change.id}><button onClick={() => openPage(change.pageId)}>{change.label}</button></li>)}</ul>{undone ? <small>Undone</small> : <button disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await saveDraft(); await undo(); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); } }}><Undo2 size={13} />Undo</button>}{error && <p role="alert">{error}</p>}</div>;
}
export const Sources = ({ sources }: { sources: AiMessage['sources'] }) => sources?.length ? <div className="aiSources" aria-label="Sources"><small>Sources</small>{sources.map(source => <button key={source.id} className="aiSource" title={source.title} onClick={event => openPage(source.id, event.metaKey || event.ctrlKey)}><FileText size={12} /><span>{source.title}</span></button>)}</div> : null;

function Answer({ message, pageId, pageTitle, retry, undo, rate, notify, by }: { message: AiMessage; pageId: string; pageTitle?: string; /** name and picture of the assistant, when the user set them */ by?: { name: string; icon: string }; retry: () => void; undo: () => Promise<unknown>; rate: (rating: 1 | -1 | 0) => void; notify: (text: string) => void }) {
  const [copied, setCopied] = useState(false), [save, setSave] = useState(false), running = message.status === 'running';
  const run = async (work: () => Promise<string | null | void>) => { setSave(false); try { const text = await work(); if (text) notify(text); } catch (error) { notify(errorText(error)); } };
  const title = () => message.text.match(/^#+\s+(.+)$/m)?.[1]?.replace(/[*_`[\]]/g, '').slice(0, 100) || 'AI answer';
  const append = async () => { await saveDraft(); await window.localflow.notesCall('aiInsert', { pageId, markdown: message.text }); return `Added to “${pageTitle}”.`; };
  return <article className="aiMessage assistant" aria-label="Answer" aria-busy={running}>
    {by && (by.name || by.icon) && <header className="aiAnswerBy"><AssistantFace icon={by.icon} size={16} /><span>{by.name || 'AI'}</span></header>}
    <Steps steps={message.steps} running={running} seconds={message.endedAt && Math.round((message.endedAt - message.at) / 1000)} />
    {message.text && <MarkdownContent content={message.text} streaming={running} />}
    <AnswerCharts charts={message.charts} />
    {message.status === 'stopped' && <small className="aiState">Stopped</small>}{message.error && <div className="errorBox" role="alert">{message.error}</div>}
    <Sources sources={message.sources} /><Changes changes={message.changes} undone={message.undone} undo={undo} />
    {!running && <div className="aiActions">
      {message.text && <><button title="Copy" aria-label="Copy answer" onClick={() => void run(async () => { await window.localflow.copyText(message.text); setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? <Check size={14} /> : <Clipboard size={14} />}</button>
        {pageTitle && <button title={`Add to “${pageTitle}”`} aria-label="Add to the open page" onClick={() => void run(append)}><ListPlus size={14} /></button>}
        <button title="Save as a new page" aria-label="Save as a new page" onClick={() => void run(async () => { const page = await window.localflow.notesCreate({ label: title(), content: message.text }); openPage(page.id); })}><FileText size={14} /></button>
        <span className="aiMenuAnchor"><button title="Download" aria-label="Download answer" aria-expanded={save} onClick={() => setSave(!save)}><Download size={14} /></button>{save && <div className="aiMenu" role="menu" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setSave(false); } }}>{([['docx', 'Word'], ['pdf', 'PDF'], ['pptx', 'PowerPoint'], ['md', 'Markdown'], ['xlsx', 'Excel'], ['csv', 'CSV']] as const).map(([format, label], index) => <button key={format} autoFocus={!index} role="menuitem" onClick={() => void run(async () => { const file = await window.localflow.notesCall('aiExport', { title: title(), markdown: message.text, format }); return file && `Saved: ${file}`; })}>{label}</button>)}</div>}</span></>}
      <button title="Try again" aria-label="Try again" onClick={retry}><RotateCcw size={14} /></button>
      {message.text && <><button title="Good answer" aria-label="Good answer" aria-pressed={message.rating === 1} onClick={() => rate(message.rating === 1 ? 0 : 1)}><ThumbsUp size={14} /></button><button title="Bad answer" aria-label="Bad answer" aria-pressed={message.rating === -1} onClick={() => rate(message.rating === -1 ? 0 : -1)}><ThumbsDown size={14} /></button></>}
    </div>}
  </article>;
}

export function ChatView({ chatId, setChatId, chat, ai, tree, pageId, selection, clearSelection, request, onSettings, onSkills }: { chatId: string; setChatId: (id: string) => void; chat?: AiChat; ai: Ai; tree: Tree; pageId: string; selection: string; clearSelection: () => void; request: { id: number; value: AskRequest } | null; onSettings: (tab: 'niwa' | 'notes' | 'connections') => void; onSkills: () => void }) {
  const [messages, setMessages] = useState<AiMessage[]>([]), [approvals, setApprovals] = useState<AiApproval[]>([]), [text, setText] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [usePage, setUsePage] = useState(true), [pages, setPages] = useState<string[]>([]), [people, setPeople] = useState<string[]>([]), [days, setDays] = useState<Days[]>([]), [connectors, setConnectors] = useState<string[]>([]), [browser, setBrowser] = useState(false), [files, setFiles] = useState<string[]>([]), [picker, setPicker] = useState<'' | 'pages' | 'skills' | 'translate' | 'tools'>(''), [skillId, setSkillId] = useState(''), [mode, setMode] = useState<ChatMode>('ask'), [web, setWeb] = useState(false), [model, setModel] = useState(''), [effort, setEffort] = useState(''), [change, setChange] = useState<'read' | 'ask' | 'auto'>('ask'), [editing, setEditing] = useState<{ id: string; text: string } | null>(null), [build, setBuild] = useState<'' | 'database' | 'form' | 'formula'>('');
  const [quoted, setQuoted] = useState(''), log = useRef<HTMLDivElement>(null), follow = useRef(true), input = useRef<HTMLTextAreaElement>(null), current = useRef(chatId), handled = useRef(0); current.current = chatId;
  const page = tree.byId.get(pageId), selected = quoted || selection, running = Boolean(chat?.running) || messages.at(-1)?.status === 'running', ready = Boolean(ai.status?.enabled && ai.status.connected), skill = ai.prompts.find(item => item.id === skillId);
  useEffect(() => { if (ai.settings) { setWeb(ai.settings.web); setChange(ai.settings.approval); setModel(ai.settings.model); setEffort(ai.settings.effort); } }, [ai.settings?.web, ai.settings?.approval, ai.settings?.model, ai.settings?.effort]);
  // Replies and approvals can arrive before an older history read finishes.
  // Show each event immediately and replay it over the snapshot in arrival order.
  const pending = useRef<AiEvent[] | null>(null);
  const applyEvent = (event: AiEvent) => {
    if (event.type === 'message') { setMessages(value => value.some(item => item.id === event.message.id) ? value.map(item => item.id === event.message.id ? event.message : item) : [...value, event.message]); if (event.message.status && event.message.status !== 'running') setApprovals([]); }
    if (event.type === 'delta') setMessages(value => value.map(item => item.id === event.messageId ? { ...item, text: event.text } : item));
    if (event.type === 'step') setMessages(value => value.map(item => item.id === event.messageId ? { ...item, steps: [...(item.steps || []).filter(step => step.id !== event.step.id), event.step] } : item));
    if (event.type === 'approval') setApprovals(value => [...value.filter(item => item.id !== event.approval.id), event.approval]);
    if (event.type === 'approval-resolved') setApprovals(value => value.filter(item => item.id !== event.id));
  };
  const load = async (id: string) => {
    if (current.current !== id) return;
    const events: AiEvent[] = pending.current = [];
    try {
      const value = await window.localflow.notesCall('aiChatRead', { id });
      if (current.current !== id || pending.current !== events) return;
      setMessages(value.messages); setApprovals(value.approvals);
      events.forEach(applyEvent);
    } catch (failure) { if (current.current === id && pending.current === events) setError(errorText(failure)); }
    finally { if (pending.current === events) pending.current = null; }
  };
  useEffect(() => { setMessages([]); setApprovals([]); setError(''); setEditing(null); follow.current = true; if (chatId) void load(chatId); }, [chatId]);
  useEffect(() => window.localflow.onNotesAi(event => {
    if (!('chatId' in event) || event.chatId !== current.current) return;
    if (event.type === 'reload') return void load(event.chatId);
    pending.current?.push(event);
    applyEvent(event);
  }), []);
  useLayoutEffect(() => { if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight; }, [messages, approvals]);
  useLayoutEffect(() => { const element = input.current; if (element) { element.style.height = '0px'; element.style.height = `${Math.min(200, Math.max(40, element.scrollHeight))}px`; } }, [text]);
  const [sendingToNiwa, setSendingToNiwa] = useState(false);
  const giveToNiwa = async () => {
    const task = text.trim();
    if (!task || sendingToNiwa) return;
    setSendingToNiwa(true); setError('');
    try {
      const { projects, settings, busy } = await window.localflow.niwaSnapshot();
      if (busy) throw new Error('Stormy is working. Wait for it to finish or stop it in Brainstorm space.');
      const chat = projects?.chats.find(item => item.id === projects.activeId);
      if (!window.confirm(`Send this draft to Stormy in “${chat?.label || 'current chat'}”?\n\n${task}\n\nOnly this text goes to Stormy. It can use your computer and code tools with its current access (${settings.access}) in ${settings.cwd}.`)) return;
      await window.localflow.niwaSend(task);
      setPicker(''); setText(current => current.trim() === task ? '' : current);
      window.dispatchEvent(new Event('localflow-open-niwa-chat'));
    } catch (failure) { setPicker(''); setError(errorText(failure)); }
    finally { setSendingToNiwa(false); }
  };
  const send = async (value: Partial<AskRequest> & { text: string; mode?: ChatMode }) => {
    if (!value.text.trim() && !value.skillId) return; setError(''); setNotice(''); follow.current = true; const target = value.pageId || (usePage && page ? page.id : undefined);
    try {
      await saveDraft();
      if (model === 'claude') { const task = await window.localflow.notesCall('aiHandOver', { text: [skill?.prompt, value.text.trim(), selected && `Selected text:\n${selected}`].filter(Boolean).join('\n\n'), pageIds: [...new Set([target, ...pages].filter(Boolean) as string[])] }); setText(''); setPages([]); setSkillId(''); setNotice(`Claude works on “${task.title}”. Follow it under Brainstorm space → Chat → Background tasks.`); return; }
      const result = await window.localflow.notesCall('aiChatSend', { chatId: chatId || undefined, text: value.text.trim() || skill?.name || 'Do this', skillId: value.skillId || skillId || undefined, mode: value.mode || mode, pageId: target, pageIds: pages, people, dates: days, connectors, browser, selection: (value.selection ?? selected) || undefined, files, web, write: change !== 'read', approval: change === 'auto' ? 'auto' : 'ask', model: model || undefined, effort: effort || undefined });
      setText(now => now === text ? '' : now); setPages([]); setPeople([]); setDays([]); setFiles([]); setSkillId(''); setQuoted(''); clearSelection(); if (result.chatId === chatId) void load(chatId); else setChatId(result.chatId);
    } catch (failure) { setError(errorText(failure)); }
  };
  useEffect(() => {
    if (!request || handled.current === request.id || !ai.status) return; handled.current = request.id; const { value } = request;
    if (value.selection) setQuoted(value.selection); if (value.skillId) setSkillId(value.skillId); if (value.pageId && value.pageId !== pageId) setPages([value.pageId]);
    if (value.send && ready && value.text) void send({ ...value, text: value.text }); else if (value.text) setText(value.text); requestAnimationFrame(() => input.current?.focus());
  }, [request?.id, Boolean(ai.status)]);
  const [comparing, setComparing] = useState<{ x: number; y: number; top?: number } | null>(null);
  const pinned = ai.settings?.pinnedModels || [], models = ai.status?.models || [], automatic = models.find(item => item.isDefault), active = models.find(item => item.model === model) || automatic, subject = selected ? 'the selected text' : page?.kind === 'database' ? 'this database' : 'this page';
  const suggestions = page || selected ? [
    { label: `Summarise ${selected ? 'the selection' : page!.kind === 'database' ? 'the database' : 'this page'}`, text: `Summarise ${subject}.` }, ...(page?.kind === 'database' && !selected ? [{ label: 'What stands out?', text: 'Look at the rows of this database. What stands out: patterns, gaps, overdue items? Show a small table.' }] : [{ label: 'Find action items', text: `List the action items and open questions in ${subject}.` }, { label: 'Improve the writing', text: `Improve the wording of ${subject} and keep its meaning and formatting. Change it on the page.` }]),
  ] : [{ label: 'What did I work on lately?', text: 'Which pages did I change lately, and what are they about?' }];
  return <>
    <div className="aiLog" ref={log} aria-live="polite" onScroll={event => { const element = event.currentTarget; follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80; }}>
      {!messages.length && <div className="aiWelcome"><NotConnected ai={ai} onSettings={onSettings} />
        {ai.settings?.icon && <AssistantFace icon={ai.settings.icon} size={32} />}<h3>{ai.settings?.name ? `Ask ${ai.settings.name} about your notes` : 'Ask about your notes'}</h3>
        <div className="aiSuggestions">{suggestions.map(item => <button key={item.label} disabled={!ready} onClick={() => void send({ text: item.text })}><Sparkles size={13} />{item.label}</button>)}
          <button disabled={!ready || (!page && !selected)} aria-expanded={picker === 'translate'} onClick={() => setPicker(picker === 'translate' ? '' : 'translate')}><Globe size={13} />Translate…</button>
          {picker === 'translate' && <div className="aiLanguages" role="group" aria-label="Translate into">{LANGUAGES.map(language => <button key={language} onClick={() => { setPicker(''); void send({ text: `Translate ${subject} into ${language}. Return the full translation here.` }); }}>{language}</button>)}</div>}
          <button disabled={!ready} onClick={() => setBuild('database')}><Hammer size={13} />Build a database…</button>{page?.kind === 'database' && <><button disabled={!ready} onClick={() => setBuild('formula')}><Hammer size={13} />Write a formula…</button><button disabled={!ready} onClick={() => setBuild('form')}><Hammer size={13} />Build a form…</button></>}
          {ai.prompts.filter(item => item.favorite).slice(0, 6).map(item => <button key={item.id} disabled={!ready} onClick={() => { setSkillId(item.id); input.current?.focus(); }}><Sparkles size={13} />{item.icon} {item.name}</button>)}</div>
      </div>}
      {messages.map(message => message.role === 'user' ? <article key={message.id} className="aiMessage user" aria-label="Your message">
        {editing?.id === message.id ? <form onSubmit={event => { event.preventDefault(); const value = editing; setEditing(null); void window.localflow.notesCall('aiChatRetry', { chatId, messageId: value.id, text: value.text }).then(() => load(chatId)).catch(failure => setError(errorText(failure))); }}><textarea autoFocus aria-label="Edit message" value={editing.text} onChange={event => setEditing({ ...editing, text: event.target.value })} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setEditing(null); } }} /><div className="aiButtons"><button className="primary" disabled={!editing.text.trim()}>Ask again</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div></form>
          : <><p dir="auto">{message.text}</p>{Boolean(message.context?.length) && <div className="aiContext">{message.context!.map((item, index) => <span key={`${item.id || item.title}-${index}`}>{item.kind === 'file' ? <Paperclip size={11} /> : item.kind === 'person' ? <User size={11} /> : item.kind === 'date' ? <CalendarDays size={11} /> : item.kind === 'selection' ? <TextSelect size={11} /> : <FileText size={11} />}{item.title}</span>)}</div>}{!running && <button className="aiEdit" title="Edit and ask again" aria-label="Edit message" onClick={() => setEditing({ id: message.id, text: message.text })}><Pencil size={12} /></button>}</>}
      </article> : <Answer key={message.id} message={message} by={ai.settings ? { name: ai.settings.name, icon: ai.settings.icon } : undefined} pageId={pageId} pageTitle={page?.kind === 'note' ? page.title : undefined} notify={setNotice} retry={() => void window.localflow.notesCall('aiChatRetry', { chatId, messageId: message.id }).then(() => load(chatId)).catch(failure => setError(errorText(failure)))} undo={() => window.localflow.notesCall('aiChatUndo', { chatId, messageId: message.id })} rate={rating => void window.localflow.notesCall('aiChatFeedback', { chatId, messageId: message.id, rating }).catch(failure => setError(errorText(failure)))} />)}
      {approvals.map(approval => <ApprovalCard key={approval.id} chat approval={approval} answer={allow => void window.localflow.notesCall('aiChatApprove', { chatId, id: approval.id, allow }).catch(failure => setError(errorText(failure)))} />)}
    </div>
    <form className="aiComposer" onSubmit={event => { event.preventDefault(); if (!running) void send({ text }); }}>
      {error && <div className="errorBox" role="alert">{error}</div>}{notice && <p className="aiNotice" role="status">{notice}<button type="button" aria-label="Dismiss" onClick={() => setNotice('')}><X size={12} /></button></p>}
      {messages.length > 0 && <NotConnected ai={ai} onSettings={onSettings} />}
      {picker === 'pages' && <ContextPicker entries={tree.entries} pages={pages} togglePage={id => setPages(value => value.includes(id) ? value.filter(item => item !== id) : [...value, id])} people={people} togglePerson={name => setPeople(value => value.includes(name) ? value.filter(item => item !== name) : [...value, name])} days={days} toggleDay={next => setDays(value => value.some(item => dayText(item) === dayText(next)) ? value.filter(item => dayText(item) !== dayText(next)) : [...value, next])} close={() => { setPicker(''); input.current?.focus(); }} />}
      {picker === 'tools' && <div className="aiPicker aiTools" role="group" aria-label="Tools outside the notes" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setPicker(''); input.current?.focus(); } }}><OutsideTools status={ai.status} connectors={connectors} browser={browser} change={value => { if (value.connectors) setConnectors(value.connectors); if (value.browser !== undefined) setBrowser(value.browser); }} onSettings={() => onSettings('connections')} />
        <p>For tasks on your computer or in code, type a draft and review it before sending.</p>
        <button type="button" disabled={!text.trim() || sendingToNiwa || running || !ai.status?.enabled} onClick={() => void giveToNiwa()}>Send draft to Stormy…</button>
      </div>}
      {picker === 'skills' && <div className="aiPicker" role="listbox" aria-label="Skills" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setPicker(''); input.current?.focus(); } }}>{ai.prompts.map((item, index) => <button type="button" key={item.id} role="option" autoFocus={!index} aria-selected={item.id === skillId} onClick={() => { setSkillId(item.id); setPicker(''); input.current?.focus(); }}><Sparkles size={13} /><span>{item.icon} {item.name}</span></button>)}{!ai.prompts.length && <p>No skills yet.</p>}<button type="button" onClick={() => { setPicker(''); onSkills(); }}>Manage skills…</button></div>}
      <div className="aiContext">
        {page && usePage && <span><PageIcon entry={page} size={11} />{page.title}<button type="button" aria-label="Leave out the open page" onClick={() => setUsePage(false)}><X size={11} /></button></span>}{page && !usePage && <button type="button" className="aiAddPage" onClick={() => setUsePage(true)}>+ {page.title}</button>}
        {selected && <span title={selected}><TextSelect size={11} />Selected text<button type="button" aria-label="Leave out the selected text" onClick={() => { setQuoted(''); clearSelection(); }}><X size={11} /></button></span>}
        {pages.filter(id => !(usePage && id === page?.id)).map(id => <span key={id}><PageIcon entry={tree.byId.get(id)} size={11} />{tree.byId.get(id)?.title || 'Page'}<button type="button" aria-label={`Leave out ${tree.byId.get(id)?.title}`} onClick={() => setPages(value => value.filter(item => item !== id))}><X size={11} /></button></span>)}
        {people.map(name => <span key={name}><User size={11} />{name}<button type="button" aria-label={`Leave out ${name}`} onClick={() => setPeople(value => value.filter(item => item !== name))}><X size={11} /></button></span>)}
        {days.map(value => <span key={dayText(value)}><CalendarDays size={11} />{dayText(value)}<button type="button" aria-label={`Leave out ${dayText(value)}`} onClick={() => setDays(current => current.filter(item => dayText(item) !== dayText(value)))}><X size={11} /></button></span>)}
        {files.map(file => <span key={file} title={file}><Paperclip size={11} />{file.split(/[\\/]/).at(-1)}<button type="button" aria-label={`Remove ${file.split(/[\\/]/).at(-1)}`} onClick={() => setFiles(value => value.filter(item => item !== file))}><X size={11} /></button></span>)}
        {skill && <span><Sparkles size={11} />{skill.name}<button type="button" aria-label={`Remove skill ${skill.name}`} onClick={() => setSkillId('')}><X size={11} /></button></span>}
      </div>
      <textarea ref={input} aria-label="Ask AI" placeholder={skill ? 'Add details (optional)' : 'Ask, or describe a change. @ adds pages, people or days, / a skill'} value={text} onChange={event => { const value = event.target.value; if (value === '/') { setPicker('skills'); return; } if (value.length === text.length + 1 && /(^|\s)@$/.test(value.slice(0, event.target.selectionStart))) { setPicker('pages'); return; } setText(value); }} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (!running && ready) void send({ text }); } }} />
      <div className="aiComposerBar">
        <button type="button" title="Add pages, people or days" aria-label="Add pages, people or days" aria-expanded={picker === 'pages'} onClick={() => setPicker(picker === 'pages' ? '' : 'pages')}><AtSign size={15} /></button>
        <button type="button" title="Attach files" aria-label="Attach files" onClick={() => void window.localflow.notesCall('aiPickFiles').then(paths => setFiles(value => [...new Set([...value, ...paths])])).catch(failure => setError(errorText(failure)))}><Paperclip size={15} /></button>
        <button type="button" title={web ? 'Web search is on' : 'Web search is off'} aria-label="Search the web" aria-pressed={web} onClick={() => setWeb(!web)}><Globe size={15} /></button>
        <button type="button" title="Connectors and browser" aria-label="Tools outside the notes" aria-expanded={picker === 'tools'} aria-pressed={browser || connectors.length > 0} onClick={() => setPicker(picker === 'tools' ? '' : 'tools')}><Plug size={15} /></button>
        <select aria-label="Mode" title={MODES.find(item => item.id === mode)!.hint} value={mode} onChange={event => setMode(event.target.value as ChatMode)}>{MODES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
        <select aria-label="Changes to notes" value={change} onChange={event => setChange(event.target.value as typeof change)}><option value="read">Read only</option><option value="ask">Ask before changes</option><option value="auto">Make changes</option></select>
        {models.length > 0 && <select aria-label="Model" title={active?.description || 'Model'} value={model} onChange={event => { setModel(event.target.value); setEffort(''); }}><option value="">Auto{automatic && ` · ${automatic.label}`}</option>{[...models].sort((a, b) => Number(pinned.includes(b.model)) - Number(pinned.includes(a.model))).map(item => <option key={item.model} value={item.model} title={item.description}>{pinned.includes(item.model) ? '★ ' : ''}{item.label}</option>)}{ai.status?.claude && <option value="claude">Claude (background task)</option>}</select>}
        {models.length > 0 && <button type="button" title="Compare models" aria-label="Compare models" aria-expanded={Boolean(comparing)} onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); setComparing({ x: Math.max(8, rect.right - 640), y: rect.bottom + 6, top: rect.top - 6 }); }}><Info size={13} /></button>}
        {comparing && <ModelCompare models={models} current={model || automatic?.model || ''} pinned={pinned} anchor={comparing} close={() => setComparing(null)} choose={value => { setModel(value); setEffort(''); }}/>}
        {model && model !== 'claude' && <button type="button" title={pinned.includes(model) ? 'Unpin this model' : 'Pin this model to the top of the list'} aria-label="Pin model" aria-pressed={pinned.includes(model)} onClick={() => void ai.save({ pinnedModels: pinned.includes(model) ? pinned.filter(item => item !== model) : [...pinned, model] })}><Star size={13} fill={pinned.includes(model) ? 'currentColor' : 'none'} /></button>}
        {model !== 'claude' && Boolean(active?.efforts.length) && <select aria-label="Effort" value={effort} onChange={event => setEffort(event.target.value)}><option value="">Effort</option>{active!.efforts.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select>}
        {running ? <button type="button" className="aiSend" title="Stop" aria-label="Stop answer" onClick={() => void window.localflow.notesCall('aiChatStop', { chatId })}><CircleStop size={17} /></button> : <button className="aiSend" title="Send" aria-label="Send" disabled={!ready || (!text.trim() && !skill)}><ArrowUp size={16} /></button>}
      </div>
    </form>
    {build && <BuildDialog kind={build} databaseId={build === 'database' ? undefined : pageId} parentId={build === 'database' && page && page.kind !== 'database' ? page.id : undefined} parentTitle={page?.kind !== 'database' ? page?.title : undefined} close={() => setBuild('')} done={id => { setBuild(''); openPage(id); }} />}
  </>;
}
