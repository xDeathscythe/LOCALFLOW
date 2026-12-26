import { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { errorText } from '../lib/meetings';

/** Copies the notice that tells the others the call is transcribed. Its text is set in Meeting settings. */
export function MeetingConsent({ text, label = 'Copy notice' }: { text?: string; label?: string }) {
  const [state, setState] = useState('');
  if (!text) return null;
  const copy = async () => {
    try { await window.localflow.copyText(text); setState('Copied'); } catch (failure) { setState(errorText(failure)); }
    setTimeout(() => setState(''), 1800);
  };
  return <button type="button" className="meetingButton" title={`Paste this into the chat of the call: “${text}”`} onClick={() => void copy()}><MessageSquareText size={15} /><span aria-live="polite">{state || label}</span></button>;
}
