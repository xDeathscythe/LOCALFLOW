// Library tabs that list things other than pages: the user's agents and saved skills. Both open in the Ask AI panel.
import { useEffect, useState } from 'react';
import { Bot, Pause, Play, Sparkles, Star } from 'lucide-react';
import type { Agent, AiPrompt } from '../../../lib/features-ai';
import { foldText } from '../blocks/pages';
import { ago, errorText } from './data';
import './library-more.css';

const ask = (detail: { view?: 'agents' | 'skills' | 'chat'; skillId?: string }) => window.dispatchEvent(new CustomEvent('localflow-ask', { detail }));
const triggers: Record<Agent['trigger']['type'], string> = { manual: 'When started', schedule: 'On a schedule', page_added: 'A page is added', page_removed: 'A page is removed', page_changed: 'A page changes', property_changed: 'A property changes', comment_added: 'A comment is added', task: 'A task of a board', meeting_finished: 'Meeting notes are finished' };

function useList<T>(read: () => Promise<T[]>): [T[] | null, string, () => void] {
  const [list, setList] = useState<T[] | null>(null), [error, setError] = useState(''), load = () => void read().then(value => { setList(value); setError(''); }, failure => { setList([]); setError(errorText(failure)); });
  useEffect(() => { load(); return window.localflow.onNotesAi(event => { if (['agent', 'agent-removed', 'agent-run', 'prompt'].includes(event.type)) load(); }); }, []);
  return [list, error, load];
}

export function AgentsTable({ query }: { query: string }) {
  const [list, error, load] = useList<Agent>(() => window.localflow.notesCall('agentList')), needle = foldText(query.trim()), shown = (list || []).filter(agent => !needle || foldText(`${agent.name} ${agent.instructions}`).includes(needle));
  const act = (work: Promise<unknown>) => void work.then(load, load);
  return <>{error && <p role="alert" className="wsError">{error}</p>}<div className="wsTableScroll"><table className="wsTable"><thead><tr><th>Agent</th><th>Starts</th><th>Last run</th><th>State</th><th/></tr></thead><tbody>{shown.map(agent => <tr key={agent.id}>
    <td><button type="button" onClick={() => ask({ view: 'agents' })}>{agent.icon ? <span className="wsLibraryEmoji" aria-hidden="true">{agent.icon}</span> : <Bot size={15}/>}<span dir="auto">{agent.name}</span></button></td>
    <td className="wsDim">{triggers[agent.trigger.type]}</td><td className="wsDim">{agent.lastRunAt ? <span title={new Date(agent.lastRunAt).toLocaleString()}>{ago(agent.lastRunAt)}</span> : 'Never'}</td>
    <td className="wsDim">{agent.error ? <span className="wsLibraryError" title={agent.error}>Failed</span> : agent.running ? 'Running' : agent.paused ? 'Paused' : 'Ready'}</td>
    <td><span className="wsLibraryTools"><button type="button" aria-label={`Run ${agent.name}`} title="Run now" disabled={agent.running || agent.paused} onClick={() => act(window.localflow.notesCall('agentRun', { id: agent.id }))}><Play size={13}/></button><button type="button" aria-label={agent.paused ? `Resume ${agent.name}` : `Pause ${agent.name}`} title={agent.paused ? 'Resume' : 'Pause'} onClick={() => act(window.localflow.notesCall('agentPause', { id: agent.id, paused: !agent.paused }))}>{agent.paused ? <Play size={13}/> : <Pause size={13}/>}</button></span></td></tr>)}</tbody></table></div>
    {!list && <p className="wsEmpty">Loading agents…</p>}{list && !shown.length && <p className="wsEmpty">{list.length ? 'No agent matches.' : 'No agents yet.'} <button type="button" className="wsLinkButton" onClick={() => ask({ view: 'agents' })}>Make one in Ask AI</button></p>}</>;
}

export function SkillsTable({ query }: { query: string }) {
  const [list, error, load] = useList<AiPrompt>(() => window.localflow.notesCall('aiPrompts')), needle = foldText(query.trim()), shown = (list || []).filter(skill => !needle || foldText(`${skill.name} ${skill.prompt}`).includes(needle)).sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || b.updatedAt - a.updatedAt);
  return <>{error && <p role="alert" className="wsError">{error}</p>}<div className="wsTableScroll"><table className="wsTable"><thead><tr><th>Skill</th><th>Instruction</th><th>Edited</th><th/></tr></thead><tbody>{shown.map(skill => <tr key={skill.id}>
    <td><button type="button" onClick={() => ask({ view: 'chat', skillId: skill.id })} title="Use in Ask AI">{skill.icon ? <span className="wsLibraryEmoji" aria-hidden="true">{skill.icon}</span> : <Sparkles size={15}/>}<span dir="auto">{skill.name}</span></button></td>
    <td className="wsDim wsLibraryText" dir="auto">{skill.prompt || (skill.pageId ? 'Instructions on a page' : '')}</td><td className="wsDim"><span title={new Date(skill.updatedAt).toLocaleString()}>{ago(skill.updatedAt)}</span></td>
    <td><button type="button" aria-label={skill.favorite ? `Remove ${skill.name} from Favorites` : `Add ${skill.name} to Favorites`} aria-pressed={Boolean(skill.favorite)} onClick={() => void window.localflow.notesCall('aiPromptSave', { id: skill.id, name: skill.name, prompt: skill.prompt, pageId: skill.pageId, icon: skill.icon, favorite: !skill.favorite }).then(load, load)}><Star size={13} fill={skill.favorite ? 'currentColor' : 'none'}/></button></td></tr>)}</tbody></table></div>
    {!list && <p className="wsEmpty">Loading skills…</p>}{list && !shown.length && <p className="wsEmpty">{list.length ? 'No skill matches.' : 'No saved skills yet.'} <button type="button" className="wsLinkButton" onClick={() => ask({ view: 'skills' })}>Save one in Ask AI</button></p>}</>;
}
