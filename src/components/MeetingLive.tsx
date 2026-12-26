import { useEffect, useState } from 'react';
import { Mic, MicOff, Pause, Play } from 'lucide-react';
import { speakerOf, useMeetingClock, type MeetingDetail, type MeetingRun, type MeetingSegment, type MeetingState, type MeetingSession } from '../lib/meetings';
import { MeetingConsent } from './MeetingConsent';
import { MeetingMeter } from './MeetingMeter';

export function MeetingLive({ session, busy, run, meeting }: { session: MeetingSession; busy: boolean; run: MeetingRun; meeting: MeetingState | null }) {
  const clock = useMeetingClock(session);
  const [tail, setTail] = useState<MeetingSegment[]>([]);
  useEffect(() => {
    let live = true;
    void window.localflow.meetingCall<MeetingDetail>('read', { id: session.id }).then(detail => { if (live) setTail(detail.transcript.slice(-4)); }).catch(() => {});
    return () => { live = false; };
  }, [session.id, session.processedChunks]);
  const paused = session.state === 'paused', running = session.state === 'recording', ready = paused || running;
  const source = (name: 'microphone' | 'remote') => session.sources?.find(item => item.source === name);
  const problems = (['microphone', 'remote'] as const).flatMap(name => { const item = source(name); return item && !item.available ? [`${name === 'microphone' ? 'The microphone' : 'Call audio'} is not recorded. ${item.error || 'Reconnecting…'}`] : []; });
  return <section className="meetingLive" data-state={session.state} aria-label="Current meeting">
    <header><div><p>{paused ? 'Paused, nothing is recorded' : session.state === 'stopping' ? 'Saving the recording' : session.callEnded ? 'The call has ended' : 'Recording'}</p><h2 dir="auto">{session.title}</h2></div><time>{clock}</time></header>
    <div className="meetingLiveSources">
      <span data-muted={session.muted}><MeetingMeter source="microphone" active={running && !session.muted} />{session.muted ? 'You are muted' : 'You'}</span>
      <span><MeetingMeter source="remote" active={running} />{session.loopbackMode === 'system' ? 'All computer audio' : session.application || 'Call'}</span>
    </div>
    {problems.map(message => <p className="meetingProblem" role="alert" key={message}>{message}</p>)}
    {!!tail.length && <div className="meetingLiveTail" aria-live="polite">{tail.map(segment => <p key={segment.id} dir="auto"><b>{speakerOf(session, segment.source)}</b>{segment.text}</p>)}</div>}
    <footer>
      {ready ? <>
        {paused ? <button className="meetingPrimary" disabled={busy} onClick={() => void run('resume')}><Play size={15} />Resume</button> : <button className="meetingPrimary" disabled={busy} onClick={() => void run('stop')}>Finish</button>}
        {paused ? <button className="meetingButton" disabled={busy} onClick={() => void run('stop')}>Finish</button> : <button className="meetingButton" disabled={busy} onClick={() => void run('pause')}><Pause size={15} />Pause</button>}
        <button className="meetingButton" aria-pressed={session.muted} disabled={busy} onClick={() => void run('mute', { muted: !session.muted })}>{session.muted ? <><Mic size={15} />Unmute</> : <><MicOff size={15} />Mute me</>}</button>
      </> : session.state === 'error' && <button className="meetingPrimary" disabled={busy} onClick={() => void run('stop')}>Stop recording</button>}
      {ready && <MeetingConsent meeting={meeting} />}
      {session.noteId && <button className="meetingButton meetingQuiet" disabled={busy} onClick={() => void run('open-note', { id: session.id })}>Open note</button>}
    </footer>
    <p className="meetingNoticeHint">Use speakers and unmute your call microphone. With headphones, others won’t hear the notice. Paste it in chat instead.</p>
  </section>;
}
