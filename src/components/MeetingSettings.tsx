import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import type { MeetingRun, MeetingState } from '../lib/meetings';
import { MeetingBrowserSettings } from './MeetingBrowserSettings';
import { LanguageSelect, MeetingLanguages } from './MeetingLanguages';

function Setting({ title, children, control }: { title: string; children: ReactNode; control: ReactNode }) {
  return <div className="meetingSetting"><div><strong>{title}</strong><p>{children}</p></div>{control}</div>;
}
function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return <input className="meetingSwitch" type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />;
}
export function MeetingSettings({ state, busy, run }: { state: MeetingState; busy: boolean; run: MeetingRun }) {
  const quiet = Object.entries(state.settings.declined || {}).filter(([, times]) => times >= 2).map(([name]) => name);
  const { settings } = state, set = (value: object) => void run('configure', value);
  return <div className="meetingSettings">
    <h2>Language</h2>
    <Setting title="Spoken in your meetings" control={<MeetingLanguages value={settings.languages || []} disabled={busy} onChange={languages => set({ languages })} />}>Choose every language you use, also when they are mixed in one meeting. LocalFlow then never mistakes them for a similar one.</Setting>
    <Setting title="Summary" control={<LanguageSelect label="Summary language" empty="Same as the meeting" value={settings.summaryLanguage === 'auto' ? '' : settings.summaryLanguage} disabled={busy} onChange={language => set({ summaryLanguage: language || 'auto' })} />}>The language of the summary and action items.</Setting>
    <Setting title="Translate every transcript" control={<LanguageSelect label="Translate every transcript" empty="Do not translate" value={settings.translateTo || ''} disabled={busy} onChange={language => set({ translateTo: language || null })} />}>The original always stays next to it. You can also translate a single meeting from its note.</Setting>
    <h2>Recording</h2>
    <Setting title="Ask when a call starts" control={<Switch label="Ask when a call starts" checked={settings.automaticOffers} disabled={busy} onChange={automaticOffers => set({ automaticOffers })} />}>{navigator.platform.startsWith('Mac') ? 'The notch asks when an app uses your microphone and plays sound at the same time.' : 'The notch asks when Zoom, Teams, Webex or a meeting in the open browser tab uses your microphone and plays sound. To know the meeting, LocalFlow reads the address of that tab on this computer.'} Nothing is recorded before you agree.</Setting>
    {!!quiet.length && <Setting title="Not asked for" control={<div className="meetingLanguages">{quiet.map(name => <span className="meetingChip" key={name}>{name}<button aria-label={`Ask for ${name} again`} disabled={busy} onClick={() => set({ askAgain: name })}><X size={12} /></button></span>)}</div>}>You answered Not now twice for these apps. Remove one to be asked again.</Setting>}
    <Setting title="Keep the audio" control={<Switch label="Keep the audio" checked={settings.retainAudio} disabled={busy} onChange={retainAudio => set({ retainAudio })} />}>Lets you transcribe a meeting again in another language. The audio stays on this computer.</Setting>
    <MeetingBrowserSettings status={state.browser} />
    <p className="meetingFootnote">Speech recognition runs on this computer. Summaries and translations send the text, never the audio, to Codex with your account.</p>
  </div>;
}
