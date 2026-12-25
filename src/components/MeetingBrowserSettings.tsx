import { useEffect, useState } from 'react';
import { Copy, FolderOpen } from 'lucide-react';
import { errorText, type MeetingState } from '../lib/meetings';

type Browser = MeetingState['browser'];
export function MeetingBrowserSettings({ status }: { status: Browser }) {
  const [browser, setBrowser] = useState(status), [pair, setPair] = useState<{ code: string; expiresAt: number } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(false);
  useEffect(() => { setBrowser(status); }, [status]);
  useEffect(() => {
    if (!pair) return;
    const timer = setInterval(() => {
      if (pair.expiresAt <= Date.now()) { setPair(null); return; }
      void window.localflow.meetingCall<Browser>('browser-status').then(next => { setBrowser(next); if (next?.paired) setPair(null); }).catch(failure => setError(errorText(failure)));
    }, 3000);
    return () => clearInterval(timer);
  }, [pair]);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await action(); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); }
  };
  return <div className="meetingSetting meetingBrowser">
    <div><strong>Browser calls</strong><p>{browser?.paired ? 'The extension is connected. LocalFlow knows the title of a call in your browser and when it ends.' : 'Calls in a browser are noticed without this. The extension adds the title of the call and its exact end.'}</p></div>
    {browser?.paired ? <button className="meetingButton" disabled={busy} onClick={() => void run(async () => { await window.localflow.meetingCall('browser-disconnect'); setPair(null); setBrowser(await window.localflow.meetingCall<Browser>('browser-status')); })}>Disconnect</button>
      : <button className="meetingButton" disabled={busy || !browser?.listening || Boolean(pair)} onClick={() => void run(async () => { setPair(await window.localflow.meetingCall('browser-pair')); setCopied(false); })}>Set up</button>}
    {pair && <ol className="meetingPair">
      <li>In Chrome or Edge open the extensions page, turn on Developer mode and load this folder.<button className="meetingButton" disabled={busy} onClick={() => void run(() => window.localflow.meetingCall('browser-folder'))}><FolderOpen size={15} />Show folder</button></li>
      <li>Paste this code into the extension. It works until {new Date(pair.expiresAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}.<span><input readOnly aria-label="Connection code" value={pair.code} onFocus={event => event.target.select()} /><button className="meetingButton" disabled={busy} onClick={() => void run(async () => { await window.localflow.copyText(pair.code); setCopied(true); })}><Copy size={15} />{copied ? 'Copied' : 'Copy'}</button></span></li>
      <li>Reload the tabs with your meetings.</li>
    </ol>}
    {(error || browser?.error) && <p className="meetingProblem" role="alert">{error || browser?.error}</p>}
  </div>;
}
