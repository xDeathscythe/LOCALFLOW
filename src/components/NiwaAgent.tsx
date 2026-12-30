import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, Mic, AudioLines, Square, Settings2, PanelRight } from 'lucide-react';
import { NiwaVoice, type NiwaApproval, type NiwaSettings, type NiwaSnapshot } from '../lib/niwa';
import { useChatMessages } from '../lib/chat-messages';
import { AgentComposer } from './AgentComposer';
import { WorkDetails, type ChatWork } from './ChatWork';
import { AgentDiff } from './AgentDiff';
import { ProjectSidebar } from './ProjectSidebar';
import { ChatMessage } from './ChatMessage';
import type { AgentActivity } from '../lib/workspace';
import { BrowserConnection } from './BrowserConnection';
import { StormyTabs } from './StormyTabs';
import { GardenSpace } from './garden/GardenSpace';
import './garden/garden-space.css';
import { Approval } from './Approval';
import { Connectors } from './Connectors';
import { ClaudeNotice, ClaudeSetup, ClaudeTasks } from './ClaudeTasks';
import { useClaudeTasks } from '../lib/claude';

export function NiwaAgent({ connected, header, garden, openNote, sidebar, visible, shortcutLabel, recording, microphoneBusy, claimMicrophone, releaseMicrophone, onLocalRecord, onVoiceActive, onListening, onMode, onOpen }: {
  connected: boolean; header: HTMLElement | null; garden: boolean; openNote: (id: string) => void; sidebar: HTMLElement | null; visible: boolean; shortcutLabel: string; recording: boolean; microphoneBusy: boolean; onLocalRecord: () => void; onVoiceActive: (active: boolean) => void; onMode: (mode: string) => void;
  claimMicrophone: () => boolean; releaseMicrophone: () => void;
  onListening: (active: boolean) => void; onOpen: () => void;
}) {
  const [snapshot, setSnapshot] = useState<NiwaSnapshot | null>(null);
  const { messages, receive: receiveMessage, replace: replaceMessages, prepend: prependMessages, clear: clearMessages } = useChatMessages();
  const [work, setWork] = useState<ChatWork | undefined>();
  const [loadingModels, setLoadingModels] = useState(false);
  const [messageLimit, setMessageLimit] = useState(100);
  const [messageOffset, setMessageOffset] = useState(0), [loadingEarlier, setLoadingEarlier] = useState(false);
  const conversationId = useRef<string | undefined>(undefined);
  const refreshVersion = useRef(0);
  const [viewedDiff, setViewedDiff] = useState<string | null>(null);
  const [focusedFile, setFocusedFile] = useState<string | undefined>();
  const transcript = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const followTail = useRef(true);
  const [activities, setActivities] = useState<AgentActivity[]>([]);
  const [diff, setDiff] = useState('');
  // Opens with "View changes" or the toolbar button; an empty panel only took space from the chat.
  const [showDiff, setShowDiff] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [microphoneActive, setMicrophoneActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [approvals, setApprovals] = useState<NiwaApproval[]>([]);
  const voice = useRef<NiwaVoice | null>(null);
  const tail = useRef<HTMLDivElement>(null);
  const session = useRef<'idle' | 'starting' | 'active' | 'stopping'>('idle');
  const sessionVersion = useRef(0);
  const talkSources = useRef(new Set<'shortcut' | 'pointer' | 'keyboard'>());
  const muteMicrophone = () => {
    const muted = voice.current?.setMicrophoneEnabled(false);
    // Capture stops synchronously; dictation can claim it before React renders.
    releaseMicrophone();
    void muted?.catch(error => setError(String(error)));
  };
  const claude = useClaudeTasks(Boolean(snapshot?.claude), error => setError(error instanceof Error ? error.message : String(error)));
  const [openTask, setOpenTask] = useState('');
  const showTask = (id: string) => { setOpenTask(id); void claude.load(id); };
  const act = async (work: () => Promise<unknown>) => { try { setError(''); await work(); } catch (error) { setError(error instanceof Error ? error.message : String(error)); } };
  const refresh = async () => {
    const version = ++refreshVersion.current;
    const next = await window.localflow.niwaSnapshot();
    if (version !== refreshVersion.current) return;
    conversationId.current = next.conversationId; setMessageOffset(next.messageOffset || 0);
    setSnapshot(next); setDiff(next.diff || ''); replaceMessages(next.messages); setActivities(next.activities || []); setWork(next.work); setBusy(next.busy); setApprovals(next.approvals); onMode(next.settings.voiceMode);
  };
  useEffect(() => {
    const element = footer.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      element.parentElement?.style.setProperty('--chat-footer-height', `${element.offsetHeight}px`);
      if (followTail.current && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    voice.current = new NiwaVoice(message => {
      if (talkSources.current.size) { talkSources.current.clear(); muteMicrophone(); }
      setError(message);
    }, active => { setMicrophoneActive(active); onListening(active); });
    void act(refresh);
    const unsubscribe = window.localflow.onNiwaEvent(event => {
      if (event.type === 'conversation') { clearMessages(); setMessageLimit(100); setViewedDiff(null); setFocusedFile(undefined); setActivities([]); followTail.current = true; void act(refresh); }
      if (event.type === 'projects') void act(async () => { const projects = await window.localflow.niwaProjects(); setSnapshot(current => current && { ...current, projects }); });
      if (event.type === 'work') setWork(event.work);
      if (event.activity) setActivities(current => [...current.filter(item => item.id !== event.activity!.id), event.activity!]);
      receiveMessage(event);
      if (event.type === 'diff') { setDiff(event.diff || ''); setViewedDiff(null); setFocusedFile(undefined); }
      if (event.type === 'busy') setBusy(event.busy!);
      if (event.type === 'claude-status') setSnapshot(current => current?.claude ? { ...current, claude: { ...current.claude, status: event.status! } } : current);
      if (event.type === 'settings' && event.settings) setSnapshot(current => current && { ...current, settings: event.settings! });
      if (event.type === 'error') setError(event.message!);
      if (event.type === 'sdp') void act(() => voice.current!.answer(event.sdp!));
      if (event.type === 'voice') {
        if (event.active && session.current === 'stopping') return;
        // A previous session may finish stopping while its replacement negotiates.
        // Failure to start the replacement is handled by its rejected start promise.
        if (!event.active && session.current === 'starting') return;
        setStarting(false); setVoiceActive(event.active!); onVoiceActive(event.active!);
        session.current = event.active ? 'active' : session.current === 'stopping' ? 'stopping' : 'idle';
        if (!event.active) { sessionVersion.current++; talkSources.current.clear(); voice.current?.close(); releaseMicrophone(); }
      }
      if (event.type === 'approval') setApprovals(current => [...current, { id: event.id!, title: event.title!, detail: event.detail, questions: event.questions }]);
      if (event.type === 'approval-resolved') setApprovals(current => current.filter(item => item.id !== event.id));
    });
    return () => { unsubscribe(); voice.current?.close(); releaseMicrophone(); };
  }, []);
  useEffect(() => { if (visible && followTail.current) tail.current?.scrollIntoView({ block: 'nearest' }); }, [messages, visible, work, diff]);
  const beginTalk = async () => {
    if (session.current === 'stopping') { talkSources.current.clear(); return; }
    if (microphoneBusy || !claimMicrophone()) { talkSources.current.clear(); setError('Finish the current dictation before opening Stormy’s microphone.'); return; }
    const needsStart = session.current === 'idle';
    if (needsStart) {
      session.current = 'starting'; sessionVersion.current++;
      setError(''); setStarting(true); onVoiceActive(true);
    }
    const version = sessionVersion.current;
    try {
      await voice.current!.setMicrophoneEnabled(true);
      if (needsStart && version === sessionVersion.current) await voice.current!.start();
    } catch (error) {
      if (version !== sessionVersion.current) return;
      talkSources.current.clear();
      muteMicrophone();
      if (needsStart) { session.current = 'idle'; setStarting(false); setVoiceActive(false); onVoiceActive(false); }
      setError(error instanceof Error ? error.message : String(error));
    }
  };
  const setTalkHeld = (source: 'shortcut' | 'pointer' | 'keyboard', held: boolean) => {
    if (held === talkSources.current.has(source)) return;
    if (held) talkSources.current.add(source); else talkSources.current.delete(source);
    if (talkSources.current.size) void beginTalk();
    else muteMicrophone();
  };
  const talkHandler = useRef(setTalkHeld);
  talkHandler.current = setTalkHeld;
  const realtime = snapshot?.settings.voiceMode !== 'local';
  const realtimeRef = useRef(realtime);
  realtimeRef.current = realtime;
  useEffect(() => window.localflow.onDictationHotkey(payload => {
    if (payload.action === 'niwa-agent' && realtimeRef.current) talkHandler.current('shortcut', payload.event === 'pressed');
  }), []);
  useEffect(() => {
    const releaseButton = () => { talkHandler.current('pointer', false); talkHandler.current('keyboard', false); };
    window.addEventListener('blur', releaseButton);
    return () => window.removeEventListener('blur', releaseButton);
  }, []);
  useEffect(() => {
    if (!visible) { talkHandler.current('pointer', false); talkHandler.current('keyboard', false); }
  }, [visible]);
  const endVoice = async () => {
    session.current = 'stopping'; sessionVersion.current++; talkSources.current.clear();
    voice.current?.close(); releaseMicrophone(); setStarting(false); setVoiceActive(false); onVoiceActive(false);
    await act(() => window.localflow.niwaStopVoice());
    session.current = 'idle';
  };
  const openModels = () => connected ? void refreshModels() : window.dispatchEvent(new CustomEvent('localflow-open-section', { detail: { section: 'settings', tab: 'niwa' } }));
  const refreshModels = async () => {
    setLoadingModels(true);
    try {
      const next = await window.localflow.niwaModels();
      setSnapshot(value => value && value.conversationId === next.conversationId ? { ...value, ...next } : value);
    } catch (failure) { setError(String(failure)); }
    finally { setLoadingModels(false); }
  };
  useEffect(() => {
    if (visible && connected && snapshot?.conversationId) void refreshModels();
  }, [visible, connected, snapshot?.conversationId]);
  const configure = async (patch: Partial<NiwaSettings>) => act(async () => {
    const settings = await window.localflow.niwaConfigure(patch); setSnapshot(current => current && { ...current, settings }); onMode(settings.voiceMode);
  });
  const send = async (text: string, notes?: { id: string; title: string }[]) => { setError(''); followTail.current = true; await window.localflow.niwaSend(text, notes || []); };
  // Claude works beside Codex and voice, so its tasks can start while either is busy.
  const usesClaude = Boolean(snapshot?.claude) && snapshot?.settings.agent === 'claude';
  const startClaude = async (text: string) => { setError(''); const task = await window.localflow.claudeStart(text); showTask(task.id); };
  const active = voiceActive || starting || recording;
  const listening = microphoneActive || recording;
  const viewChanges = useCallback((patch: string, file?: string) => { setViewedDiff(patch); setFocusedFile(file); setShowDiff(true); }, []);
  const undoChanges = useCallback(async (patch: string) => { try { setError(''); await window.localflow.niwaUndoChanges(patch); } catch (error) { setError(String(error)); } }, []);
  const lastAssistantId = messages.filter(message => message.role === 'assistant').at(-1)?.id;
  useEffect(() => {
    const open = () => { setOpenTask(''); onOpen(); };
    window.addEventListener('localflow-open-niwa-chat', open);
    return () => window.removeEventListener('localflow-open-niwa-chat', open);
  }, [onOpen]);
  const reviewTask = (id: string) => { showTask(id); onOpen(); };
  return <>
    {snapshot?.projects && <StormyTabs header={visible ? header : null} projects={snapshot.projects} disabled={active || busy} run={act} />}
    {sidebar && (visible || garden) && snapshot?.projects && <ProjectSidebar target={sidebar} projects={snapshot.projects} disabled={active || busy} run={async work => { await act(work); onOpen(); }} />}
    <GardenSpace visible={garden} claimMicrophone={() => !microphoneBusy && claimMicrophone()} releaseMicrophone={releaseMicrophone} openNote={openNote} openChat={onOpen} />
    <ClaudeNotice tasks={claude.tasks} shown={visible} open={reviewTask} />
    <section className={`niwaPage ${showDiff ? 'withDiff' : ''}`} hidden={!visible}>
    <div className="niwaConversation">
    <header className="niwaToolbar"><span className={`niwaPresence ${listening ? 'live' : ''}`}>{listening ? 'Listening' : busy ? 'Working' : starting ? 'Connecting…' : voiceActive ? 'Mic off' : ''}</span><button onClick={() => setShowDiff(current => !current)} aria-label="Toggle changes" aria-pressed={showDiff} title="Changes"><PanelRight size={17} /></button></header>
    <details className="niwaConfiguration"><summary aria-label="Agent settings" title="Agent settings"><Settings2 size={16} /></summary><div className="niwaConfigurationContent">
      <button disabled={active || busy || loadingModels} onClick={openModels}>{connected ? 'Refresh models' : 'Connect Codex'}</button>
      {snapshot && <div className="niwaSettingsGrid">
        <label>Conversation<select value={snapshot.settings.voiceMode} disabled={active || busy} onChange={event => void configure({ voiceMode: event.target.value as NiwaSettings['voiceMode'] })}><option value="realtime">Codex duplex voice</option><option value="local">Local transcription + voice model</option></select></label>

      </div>}
      <BrowserConnection disabled={active || busy} />
      <Connectors items={snapshot?.connectors || []} disabled={active || busy} change={connectors => setSnapshot(current => current && { ...current, connectors })} />
      <details onToggle={event => { if (event.currentTarget.open) void act(async () => { const next = await window.localflow.niwaSnapshot(); setSnapshot(next); }); }}><summary>Private memory ({snapshot?.memory.active_facts || 0})</summary>{Object.values(snapshot?.memory.documents || {}).flat().map(fact => <div className="niwaFact" key={fact.id}><span>{fact.fact}</span><button onClick={() => void act(async () => { const memory = await window.localflow.niwaForget(fact.id); setSnapshot(current => current && { ...current, memory }); })}>Forget</button></div>)}</details>
    </div></details>
    <div className="niwaTranscript" ref={transcript} aria-live="polite" onScroll={() => { const element = transcript.current; if (element) followTail.current = element.scrollHeight - element.scrollTop - element.clientHeight < 90; }}>
      {!messages.length && <div className="niwaEmpty"><Sparkles size={32} strokeWidth={1.5}/><h3>What shall we work on?</h3></div>}
      {(messageOffset > 0 || messages.length > messageLimit) && <button disabled={loadingEarlier} onClick={() => void act(async () => {
        const element = transcript.current, height = element?.scrollHeight || 0, top = element?.scrollTop || 0;
        followTail.current = false;
        const version = refreshVersion.current;
        setLoadingEarlier(true);
        try {
          if (messages.length <= messageLimit && messageOffset > 0) {
            const earlier = await window.localflow.niwaSnapshot({ before: messageOffset, conversationId: conversationId.current });
            if (version !== refreshVersion.current) return;
            prependMessages(earlier.messages); setMessageOffset(earlier.messageOffset || 0);
          }
          setMessageLimit(current => current + 100);
          requestAnimationFrame(() => { if (element) element.scrollTop = top + element.scrollHeight - height; });
        } finally { setLoadingEarlier(false); }
      })}>Load earlier messages</button>}
      {messages.slice(-messageLimit).map(message => <ChatMessage key={message.id} message={message}
        diff={message.work?.diff || (message.id === lastAssistantId && !message.work ? diff : '')}
        canUndo={!busy && !active && snapshot?.settings.access !== 'read' && (!message.work || message.work.diff === diff)}
        onView={viewChanges} onUndo={undoChanges} />)}
      {busy && <WorkDetails busy work={work || { startedAt: Date.now(), activities, diff }} />}
      {!busy && !work && activities.length > 0 && <details className="chatWork"><summary>Activity</summary><div className="agentActivities">{activities.map(item => <details key={item.id} className="agentActivity"><summary><span>{item.title}</span><small>{item.status}</small></summary><pre>{item.content}</pre></details>)}</div></details>}
      <div ref={tail} />
    </div>
    <div className="niwaChatFooter" ref={footer}>
    {approvals.map(approval => <Approval key={approval.id} approval={approval} respond={answer => void act(() => window.localflow.niwaRespond(approval.id, answer))} />)}
    {error && <div className="errorBox" role="alert">{error}</div>}
    {snapshot?.claude && <ClaudeTasks tasks={claude.tasks} entries={claude.entries} models={snapshot.claude.models} openId={openTask} open={showTask} close={() => setOpenTask('')} remove={id => { setOpenTask(''); void claude.remove(id); }} run={work => void act(work)}
      chatLabel={id => id === snapshot.projects?.activeId ? '' : id === 'niwa' ? 'Stormy' : snapshot.projects?.chats.find(chat => chat.id === id)?.label || 'Removed chat'} />}
    {usesClaude && <ClaudeSetup status={snapshot!.claude!.status} check={() => void act(() => window.localflow.claudeRefresh())} />}
    <AgentComposer draftKey={snapshot?.conversationId || 'niwa'} snapshot={snapshot} loadingModels={loadingModels} connected={connected} disabled={active || busy} busy={busy} claude={snapshot?.claude ? { selected: usesClaude, models: snapshot.claude.models, ready: snapshot.claude.status.ready } : undefined} configure={configure} onError={setError}
      connect={openModels}
      send={usesClaude ? startClaude : send} interrupt={() => void act(() => window.localflow.niwaInterrupt())}
      voiceControls={<div className="niwaVoiceBar">{realtime && <button className="composerDictate" title={recording ? 'Stop local recording' : 'Dictate with local voice'} aria-label={recording ? 'Stop local recording' : 'Dictate with local voice'} disabled={microphoneBusy && !recording} onClick={onLocalRecord}>{recording ? <Square size={14} /> : <Mic size={15} />}</button>}<button className={`niwaTalk ${listening ? 'live' : ''}`} aria-label={realtime ? 'Hold to talk to Stormy' : recording ? 'Stop local recording' : 'Talk with local voice'} title={realtime ? `Hold to talk · ${shortcutLabel}` : 'Talk with local voice'} aria-pressed={listening}
      onClick={() => { if (!realtime) onLocalRecord(); }}
      onPointerDown={event => { if (realtime && event.button === 0) { event.currentTarget.setPointerCapture(event.pointerId); setTalkHeld('pointer', true); } }}
      onPointerUp={() => setTalkHeld('pointer', false)} onPointerCancel={() => setTalkHeld('pointer', false)} onLostPointerCapture={() => setTalkHeld('pointer', false)}
      onKeyDown={event => { if (realtime && (event.key === ' ' || event.key === 'Enter')) { event.preventDefault(); if (!event.repeat) setTalkHeld('keyboard', true); } }}
      onKeyUp={event => { if (realtime && (event.key === ' ' || event.key === 'Enter')) { event.preventDefault(); setTalkHeld('keyboard', false); } }}
      onBlur={() => setTalkHeld('keyboard', false)} disabled={microphoneBusy && !recording}>
      {listening ? <Square size={15} /> : realtime ? <AudioLines size={18} /> : <Mic size={17} />}</button>
      {realtime && (voiceActive || starting) && <button className="endVoiceButton" title="End voice" aria-label="End voice" onClick={() => void endVoice()}><Square size={13} /><span className="srOnly">End voice</span></button>}
    </div>} />
    </div>
    </div>
    {showDiff && <AgentDiff diff={viewedDiff ?? diff} focusedFile={focusedFile} onClose={() => setShowDiff(false)} />}
  </section></>;
}
