import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { summaryKinds, type MeetingRun, type MeetingState, type SummaryKind } from '../lib/meetings';
import type { Agent } from '../lib/features-ai';
import { MeetingBrowserSettings } from './MeetingBrowserSettings';
import { LanguageSelect, MeetingLanguages } from './MeetingLanguages';

function Setting({ title, children, control }: { title: string; children: ReactNode; control: ReactNode }) {
  return <div className="meetingSetting"><div><strong>{title}</strong><p>{children}</p></div>{control}</div>;
}
function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return <input className="meetingSwitch" type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />;
}
/** A longer text that is saved when the field is left, not at every key. */
function Text({ label, value, placeholder, disabled, onSave }: { label: string; value: string; placeholder: string; disabled: boolean; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <textarea className="meetingText" aria-label={label} rows={3} maxLength={2000} value={draft} placeholder={placeholder} disabled={disabled} onChange={event => setDraft(event.target.value)} onBlur={() => { if (draft.trim() !== value.trim()) onSave(draft); }} />;
}
export function MeetingSettings({ state, busy, run }: { state: MeetingState; busy: boolean; run: MeetingRun }) {
  const quiet = Object.entries(state.settings.declined || {}).filter(([, times]) => times >= 2).map(([name]) => name);
  const { settings } = state, set = (value: object) => void run('configure', value);
  const [agents, setAgents] = useState<Agent[] | null>(null), [agentError, setAgentError] = useState('');
  useEffect(() => { void window.localflow.notesCall('agentList').then(setAgents).catch(failure => { setAgents([]); setAgentError(failure instanceof Error ? failure.message : String(failure)); }); }, []);
  const kind = settings.summaryKind || 'auto', chosen = agents?.find(agent => agent.id === settings.afterAgent);
  return <div className="meetingSettings">
    <h2>Language</h2>
    <Setting title="Spoken in your meetings" control={<MeetingLanguages value={settings.languages || []} disabled={busy} onChange={languages => set({ languages })} />}>Choose every language you use, also when they are mixed in one meeting. LocalFlow then never mistakes them for a similar one.</Setting>
    <Setting title="Summary" control={<LanguageSelect label="Summary language" empty="Same as the meeting" value={settings.summaryLanguage === 'auto' ? '' : settings.summaryLanguage} disabled={busy} onChange={language => set({ summaryLanguage: language || 'auto' })} />}>The language of the summary and action items.</Setting>
    <Setting title="Translate every transcript" control={<LanguageSelect label="Translate every transcript" empty="Do not translate" value={settings.translateTo || ''} disabled={busy} onChange={language => set({ translateTo: language || null })} />}>The original always stays next to it. You can also translate a single meeting from its note.</Setting>
    <h2>Summary</h2>
    <Setting title="Kind of summary" control={<select className="meetingSelect" aria-label="Kind of summary" value={kind} disabled={busy} onChange={event => set({ summaryKind: event.target.value as SummaryKind })}>{summaryKinds.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>}>
      {summaryKinds.find(item => item.id === kind)?.hint} Every meeting can be written again in another kind from its note. What you type into the note during the meeting is read too.</Setting>
    <div className="meetingSetting meetingSettingText"><div><strong>Own instructions</strong><p>Used for the kind “Own instructions”, for example: “Start with the decisions. List risks separately. Keep it under ten points.”</p></div>
      <Text label="Own instructions" value={settings.summaryInstructions || ''} placeholder="How the summary should be written" disabled={busy} onSave={summaryInstructions => set({ summaryInstructions, ...(summaryInstructions.trim() && kind === 'auto' ? { summaryKind: 'own' } : {}) })} /></div>
    <h2>Recording</h2>
    <Setting title="Ask when a call starts" control={<Switch label="Ask when a call starts" checked={settings.automaticOffers} disabled={busy} onChange={automaticOffers => set({ automaticOffers })} />}>{navigator.platform.startsWith('Mac') ? 'The notch asks when an app uses your microphone and plays sound at the same time.' : 'The notch asks when Zoom, Teams, Webex or a meeting in the open browser tab uses your microphone and plays sound. To know the meeting, LocalFlow reads the address of that tab on this computer.'} Nothing is recorded before you agree.</Setting>
    {!!quiet.length && <Setting title="Not asked for" control={<div className="meetingLanguages">{quiet.map(name => <span className="meetingChip" key={name}>{name}<button aria-label={`Ask for ${name} again`} disabled={busy} onClick={() => set({ askAgain: name })}><X size={12} /></button></span>)}</div>}>You answered Not now twice for these apps. Remove one to be asked again.</Setting>}
    <Setting title="Say the notice when a recording starts" control={<Switch label="Say the notice when a recording starts" checked={settings.sayNotice === true} disabled={busy} onChange={sayNotice => set({ sayNotice })} />}>Plays through your speakers so the call microphone can pick it up. With headphones, paste the notice in chat instead.</Setting>
    <div className="meetingSetting meetingSettingText"><div><strong>Notice for the others</strong><p>Copy notice, on the Meetings page and in a meeting block, puts this text on the clipboard to paste into the chat of the call. Leave it empty for the standard text.</p></div>
      <Text label="Notice for the others" value={settings.consentText || ''} placeholder={state.consent || ''} disabled={busy} onSave={consentText => set({ consentText })} /></div>
    <Setting title="Separate speakers" control={<Switch label="Separate speakers" checked={settings.separateSpeakers !== false} disabled={busy} onChange={separateSpeakers => set({ separateSpeakers })} />}>Group voices on this computer after recording or uploading. Select a speaker in the transcript to name or merge them.</Setting>
    <Setting title="Keep the audio" control={<Switch label="Keep the audio" checked={settings.retainAudio} disabled={busy} onChange={retainAudio => set({ retainAudio })} />}>Lets you transcribe a meeting again in another language and save it as one audio file. The audio stays on this computer.</Setting>
    <h2>Notes</h2>
    <Setting title="File new meetings in" control={settings.databaseId
      ? <select className="meetingSelect" aria-label="File new meetings in" value={settings.fileIn || 'folder'} disabled={busy} onChange={event => set({ fileIn: event.target.value })}><option value="folder">The Meetings folder</option><option value="database">The meetings database</option></select>
      : <button className="meetingButton" disabled={busy} onClick={() => void run('database-setup')}>Make a meetings database</button>}>
      {settings.databaseId ? 'In the database every meeting is a row with its date, attendees from the calendar and the series of a repeating event. Earlier meetings stay where they are; move one with Filed in on its note.' : 'A database in the Meetings folder with date, attendees and series of every meeting, with views by series and in a calendar.'}</Setting>
    <Setting title="After a meeting" control={<select className="meetingSelect" aria-label="Agent after a meeting" value={settings.afterAgent || ''} disabled={busy || !agents} onChange={event => set({ afterAgent: event.target.value || null })}>
      <option value="">Start nothing</option>
      {settings.afterAgent && agents && !chosen && <option value={settings.afterAgent}>An agent that was deleted</option>}
      {agents?.map(agent => <option key={agent.id} value={agent.id}>{agent.name}{agent.paused ? ' (paused)' : ''}</option>)}
    </select>}>
      {agentError ? `Agents could not be read: ${agentError}` : agents && !agents.length ? 'Make an agent under Ask AI → Agents; it can then start here with the meeting note when the summary is written.' : 'Starts one of your agents with the meeting note when its summary is written, for example to file the action items or to write a follow-up mail.'}</Setting>
    <MeetingBrowserSettings status={state.browser} />
    <p className="meetingFootnote">Speech recognition runs on this computer. Summaries, translations and questions about a meeting send the text, never the audio, to Codex with your account.</p>
  </div>;
}
