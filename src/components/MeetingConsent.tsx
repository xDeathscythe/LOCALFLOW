import { useState } from 'react';
import { MessageSquareText, Volume2, Square } from 'lucide-react';
import { errorText, type MeetingState } from '../lib/meetings';

/** Copies the notice that tells the others the call is transcribed. Its text is set in Meeting settings. */
export function MeetingConsent({ meeting, label = 'Copy notice' }: { meeting?: MeetingState | null; label?: string }) {
  const [state, setState] = useState('');
  const text = meeting?.consent, speaking = meeting?.speakingNotice;
  if (!text) return null;
  const copy = async () => {
    try { await window.localflow.copyText(text); setState('Copied'); } catch (failure) { setState(errorText(failure)); }
    setTimeout(() => setState(''), 1800);
  };
  const speak = async () => {
    try { await window.localflow.meetingCall(speaking ? 'stop-notice' : 'say-notice'); }
    catch (failure) { setState(errorText(failure)); }
  };
  return <><button type="button" className="meetingButton" title={`Paste this into the chat of the call: “${text}”`} onClick={() => void copy()}><MessageSquareText size={15} /><span aria-live="polite">{state || label}</span></button>
    <button type="button" className="meetingButton" title={speaking ? 'Stop speaking' : 'Play through your speakers. With headphones, paste the notice in chat.'} onClick={() => void speak()}>
      {speaking ? <><Square size={14} />Stop notice</> : <><Volume2 size={15} />Say it</>}
    </button>
    {meeting?.noticeError && <span className="meetingProblem" role="alert">{meeting.noticeError}</span>}
  </>;
}
