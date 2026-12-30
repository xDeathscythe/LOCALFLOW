import { useState } from 'react';
import { ArrowLeft, Settings2 } from 'lucide-react';
import { useMeetings } from '../lib/meetings';
import { MeetingCalendar } from './MeetingCalendar';
import { MeetingHistory } from './MeetingHistory';
import { MeetingLive } from './MeetingLive';
import { MeetingSettings } from './MeetingSettings';
import { MeetingStart } from './MeetingStart';
import '../styles/meetings.css';

export function MeetingsPage({ onAccount }: { onAccount: () => void }) {
  const { state, error, busy, run } = useMeetings();
  const [settings, setSettings] = useState(false);
  const active = state?.active;
  return <section className="meetingsPage"><div className="meetingsColumn">
    <header className="meetingsHeading">
      {settings && <button className="meetingIconButton" aria-label="Back to meetings" onClick={() => setSettings(false)}><ArrowLeft size={18} /></button>}
      <h1>{settings ? 'Meeting settings' : 'Meetings'}</h1>
      {!settings && <button className="meetingIconButton" aria-label="Meeting settings" title="Meeting settings" disabled={!state} onClick={() => setSettings(true)}><Settings2 size={18} /></button>}
    </header>
    {[...(error ? [error] : []), ...(state?.errors.map(item => item.message) || [])].map((message, index) => <p className="meetingProblem" role="alert" key={index}>{message}</p>)}
    {settings && state ? <MeetingSettings state={state} busy={busy} run={run} /> : <>
      {active ? <MeetingLive session={active} busy={busy} run={run} meeting={state} /> : <MeetingStart state={state} busy={busy} run={run} />}
      <MeetingCalendar onAccount={onAccount} run={run} busy={busy} />
      {state && <><h2 className="meetingHistoryTitle">Previous meetings</h2><MeetingHistory sessions={state.sessions.filter(session => session.id !== active?.id)} busy={busy} run={run} /></>}
    </>}
  </div></section>;
}
