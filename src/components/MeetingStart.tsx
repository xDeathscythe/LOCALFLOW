import { useEffect, useState } from 'react';
import { AudioLines, ChevronDown, Mic, ShieldAlert, Upload } from 'lucide-react';
import { errorText, type MeetingRun, type MeetingSources, type MeetingState } from '../lib/meetings';
import { MeetingConsent } from './MeetingConsent';
import { MeetingIcon } from './MeetingIcon';
import { MeetingLanguages } from './MeetingLanguages';

// macOS asks once for each kind of audio; without the answer a recording would be silent.
export function MeetingPermissions({ sources, refresh }: { sources: MeetingSources; refresh: () => Promise<void> }) {
  const [error, setError] = useState('');
  const missing = ([['microphone', 'microphone', 'Your microphone', 'So your side of the call is in the note.'], ['systemAudio', 'system-audio', 'Call audio', 'So the note has what the others say. LocalFlow never records the screen.']] as const)
    .filter(([key]) => ['denied', 'undetermined'].includes(sources.permissions?.[key] || 'unknown'));
  if (!missing.length) return null;
  const act = async (method: string, kind: string) => { setError(''); try { await window.localflow.meetingCall(method, { kind }); await refresh(); } catch (failure) { setError(errorText(failure)); } };
  return <div className="meetingPermissions" role="group" aria-label="Permissions">
    {missing.map(([key, kind, title, reason]) => { const denied = sources.permissions?.[key] === 'denied'; return <div key={key}><ShieldAlert size={18} /><p><strong>{title}</strong>{denied ? 'Turned off for LocalFlow in System Settings.' : reason}</p><button className="meetingButton" onClick={() => void act(denied ? 'open-privacy-settings' : 'request-permission', kind)}>{denied ? 'Open System Settings' : 'Allow'}</button></div>; })}
    {error && <p className="meetingProblem" role="alert">{error}</p>}
  </div>;
}

export function MeetingStart({ state, busy, run }: { state: MeetingState | null; busy: boolean; run: MeetingRun }) {
  const [sources, setSources] = useState<MeetingSources | null>(null);
  const [error, setError] = useState('');
  const [title, setTitle] = useState(''), [processId, setProcessId] = useState(''), [microphone, setMicrophone] = useState('');
  const offer = state?.offer;
  const refresh = async () => {
    try {
      const next = await window.localflow.meetingCall<MeetingSources>('sources');
      setSources(next); setError('');
      // The app that is in a call right now is the likely one; otherwise the whole computer always works.
      setProcessId(current => current || (next.candidates.length === 1 ? String(next.candidates[0].processId) : 'system'));
    } catch (failure) { setError(errorText(failure)); }
  };
  useEffect(() => {
    void refresh();
    const back = () => void refresh();
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, []);
  useEffect(() => {
    if (offer?.processId) setProcessId(String(offer.processId));
    if (offer?.microphoneDeviceId) setMicrophone(offer.microphoneDeviceId);
  }, [offer?.id]);
  const applications = [...new Map([...(sources?.sessions || []), ...(offer?.processId ? [{ processId: offer.processId, application: offer.application || 'Call' }] : [])].map(session => [session.processId, session.application])).entries()];
  const source = processId || 'system';
  const missingSource = source !== 'system' && !applications.some(([id]) => String(id) === source);
  const application = applications.find(([id]) => String(id) === source)?.[1];
  const start = () => !missingSource && run(offer ? 'accept' : 'start', { processId: source === 'system' ? 0 : Number(source), loopbackMode: source === 'system' ? 'system' : 'process', microphoneDeviceId: microphone || undefined, application, ...(title.trim() ? { title: title.trim() } : {}) });
  return <section className="meetingStart" data-offer={Boolean(offer)} aria-label="New meeting">
    {sources && <MeetingPermissions sources={sources} refresh={refresh} />}
    <form onSubmit={event => { event.preventDefault(); void start(); }}>
      {offer && <p className="meetingStartOffer">{offer.kind === 'calendar' ? 'Scheduled now' : offer.application ? `${offer.application} is in a call` : 'Ready to record'}<button type="button" disabled={busy} onClick={() => void run('decline')}>Not now</button></p>}
      <div className="meetingStartHeading"><h2>New meeting</h2><button type="button" className="meetingButton" title="Make a meeting with transcript and summary from a recording: WAV, MP3, M4A, AAC, OGG, WebM or FLAC" disabled={busy || !state} onClick={() => void run('import', title.trim() ? { title: title.trim() } : {}).then(made => { if (made) setTitle(''); })}><Upload size={15} />Upload a recording</button></div>
      <label className="meetingTitleLabel">Title <small>(optional)</small>
        <input className="meetingStartTitle" value={title} onChange={event => setTitle(event.target.value)} placeholder={offer?.title || 'What is this meeting about?'} aria-label="Meeting title" maxLength={160} />
      </label>
      <div className="meetingStartRow">
        <label className="meetingPick"><b>Call audio</b><AudioLines size={16} /><span>{missingSource ? 'Choose another app' : application || 'All computer audio'}</span><ChevronDown size={13} />
          <select value={source} aria-label="Call audio" onFocus={() => void refresh()} onChange={event => setProcessId(event.target.value)}><option value="system">All computer audio</option>{missingSource && <option value={source} disabled>App unavailable</option>}{sources?.processLoopback !== false && applications.map(([id, name]) => <option key={id} value={id}>{name || `Application ${id}`}</option>)}</select></label>
        <label className="meetingPick"><b>Microphone</b><Mic size={16} /><span>{sources?.devices.find(device => device.id === microphone)?.label || 'Default microphone'}</span><ChevronDown size={13} />
          <select value={microphone} aria-label="Microphone" onChange={event => setMicrophone(event.target.value)}><option value="">Default microphone</option>{sources?.devices.filter(device => device.source === 'microphone').map(device => <option key={device.id} value={device.id}>{device.label}</option>)}</select></label>
        <div className="meetingStartLanguages"><b>Spoken languages</b><MeetingLanguages value={state?.settings.languages || []} disabled={busy || !state} onChange={languages => void run('configure', { languages })} /></div>
      </div>
      <div className="meetingStartActions">
        {state?.consent && <div className="meetingStartMore">
          <p>Tell everyone before you start. If you use headphones, paste the notice in chat.</p>
          <MeetingConsent meeting={state} />
        </div>}
        <button type="submit" className="meetingPrimary" disabled={busy || missingSource || !sources || sources.supported === false}><MeetingIcon size={16} />Start transcription</button>
      </div>
    </form>
    {[...(sources?.supported === false && !sources.warnings?.length ? ['Recording is unavailable. You can still upload a recording.'] : []), ...(sources?.warnings || []), ...(error ? [error] : [])].map((message, index) => <p className="meetingProblem" key={index}>{message}</p>)}
  </section>;
}
