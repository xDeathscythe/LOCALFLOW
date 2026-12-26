import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Bot, Send } from 'lucide-react';
import { callNotes, keyLabel, message } from './platform';
import { Popover, type Anchor } from './Popover';

// Agents of the AI area in the page: @ mentions one and gives it work with the text around the mention.
export type AgentInfo = { id: string; name: string; icon?: string; paused?: boolean; running?: boolean };
let cache: Promise<AgentInfo[]> | null = null;
/** The agents of this computer; none when AI is off or the AI area is missing. */
export const loadAgents = (fresh = false) => (!fresh && cache) || (cache = callNotes<AgentInfo[]>('agentList').then(list => list.filter(agent => !agent.paused)).catch(() => []));
export function useAgents(active: boolean) {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  useEffect(() => { if (!active) return; let live = true; void loadAgents(true).then(list => { if (live) setAgents(list); }); return () => { live = false; }; }, [active]);
  return agents;
}
/** The words of the line around the caret, without the mention itself. */
export function lineText(editor: Editor) { const { $from } = editor.state.selection; return $from.parent.isTextblock ? $from.parent.textBetween(0, $from.parent.content.size, ' ', leaf => leaf.type.name === 'mention' && leaf.attrs.kind === 'agent' ? '' : leaf.textContent).replace(/\s+/g, ' ').trim() : ''; }

const refocus = (editor: Editor) => { if (!editor.isDestroyed) editor.commands.focus(); };
/** What the mentioned agent should do; it gets the page and the text and works in the background. */
export function AgentWork({ editor, agent, pageId, anchor, close }: { editor: Editor; agent: AgentInfo; pageId?: string; anchor: Anchor; close: () => void }) {
  const [text, setText] = useState(() => lineText(editor)), [state, setState] = useState<'' | 'sending' | 'sent'>(''), [error, setError] = useState('');
  const send = async () => {
    if (!text.trim() || state) return; setState('sending'); setError('');
    try { await callNotes('agentRun', { id: agent.id, text: `You were mentioned on a page${pageId ? ` (localflow-note://${pageId})` : ''}. Your work: ${text.trim()}`, pageIds: pageId ? [pageId] : undefined }); setState('sent'); setTimeout(() => { close(); refocus(editor); }, 900); }
    catch (failure) { setState(''); setError(message(failure)); }
  };
  return <Popover anchor={anchor} label={`Work for ${agent.name}`} className="noteAgentWork" close={() => { close(); refocus(editor); }}>
    <header><span className="noteAgentIcon">{agent.icon || <Bot size={15}/>}</span><strong>{agent.name}</strong></header>
    <textarea autoFocus rows={3} aria-label="Work for the agent" placeholder="What should the agent do with this page?" value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void send(); } }}/>
    {error && <p role="alert">{error}</p>}{state === 'sent' && <p role="status">{agent.name} is working on it. Its steps are under Ask AI › Agents.</p>}
    <footer><button type="button" onClick={() => { close(); refocus(editor); }}>Only mention</button><button type="button" className="primary" disabled={!text.trim() || Boolean(state)} onClick={() => void send()}><Send size={13}/>{state === 'sending' ? 'Sending…' : 'Give work'} <kbd>{keyLabel('Mod+Enter')}</kbd></button></footer>
  </Popover>;
}
/** /agent: choose one, mention it here and give it work. */
export function AgentChooser({ anchor, close, choose }: { anchor: Anchor; close: () => void; choose: (agent: AgentInfo) => void }) {
  const agents = useAgents(true);
  return <Popover anchor={anchor} label="Choose an agent" role="menu" className="noteSmallMenu" close={close}>{agents.length ? agents.map(agent => <button key={agent.id} type="button" role="menuitem" onClick={() => choose(agent)}><span className="noteAgentIcon">{agent.icon || <Bot size={14}/>}</span><span>{agent.name}</span></button>) : <p className="noteNoBlocks">No agents yet. Make one under Ask AI › Agents.</p>}</Popover>;
}
