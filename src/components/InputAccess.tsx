import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { InputAccess } from '../types';

const mac = navigator.platform.startsWith('Mac');
const capabilities: (keyof InputAccess)[] = mac ? ['post', 'listen'] : ['post', 'listen', 'mouse'];
const names = { post: 'Automatic paste', listen: 'Keyboard shortcuts', mouse: 'Mouse shortcuts' };
const pane = { post: 'Accessibility', listen: 'Input Monitoring' };

function guidance(key: keyof InputAccess, state: InputAccess[keyof InputAccess]) {
  if (state === 'offline') return 'Restart LocalFlow to reconnect the keyboard helper.';
  if (mac && key !== 'mouse') {
    const action = state === 'refused' ? 'switch LocalFlow off and on or remove and add it again'
      : 'enable LocalFlow or, if already enabled, switch it off and on';
    return `For ${names[key].toLowerCase()}, ${action} in ${pane[key]}.`;
  }
  return key === 'post' ? 'Try pasting in a window running without administrator privileges.'
    : `${names[key]} are unavailable — restart LocalFlow to reconnect them.`;
}

export function useInputAccess() {
  const [access, setAccess] = useState<InputAccess>({});
  useEffect(() => {
    let revision = 0;
    const stop = window.localflow.onInputAccess(value => { revision++; setAccess(value); });
    const refresh = () => {
      const current = ++revision;
      void window.localflow.getInputAccess().then(value => {
        if (current === revision && Object.keys(value).length) setAccess(value);
      }).catch(() => {});
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { revision++; stop(); window.removeEventListener('focus', refresh); };
  }, []);
  return access;
}

function OpenPane({ name }: { name: keyof InputAccess }) {
  const [failed, setFailed] = useState(false);
  if (!mac || name === 'mouse') return null;
  return <button className="appNoticeAction" onClick={() => void window.localflow.openInputSettings(name).catch(() => setFailed(true))}>
    {failed ? 'Open manually in Privacy & Security' : `Open ${pane[name]}`}
  </button>;
}

export function InputSettings({ access }: { access: InputAccess }) {
  return <>{capabilities.map(key => {
    const state = access[key];
    const status = state === 'ready' ? (!mac && key === 'post' ? 'Last paste succeeded' : 'Ready')
      : !state || state === 'unknown' ? 'Not checked yet' : guidance(key, state);
    return <div className="settingsGroup settingsLink" key={key}>
      <div className="settingsGroupHeading"><strong>{names[key]}{mac && key !== 'mouse' && ` · ${pane[key]}`}</strong><span>{status}</span></div>
      {state && state !== 'ready' && state !== 'offline' && <OpenPane name={key} />}
    </div>;
  })}</>;
}

export function InputNotice({ access, failure, clear, hidden }: {
  access: InputAccess; failure: string; clear: () => void; hidden: boolean;
}) {
  const [dismissed, setDismissed] = useState<InputAccess>({});
  useEffect(() => {
    setDismissed(previous => Object.fromEntries(Object.entries(previous).filter(([key, value]) => access[key as keyof InputAccess] === value)));
  }, [access]);
  const denied = (key: keyof InputAccess) => ['blocked', 'refused', 'offline'].includes(access[key] || '');
  const key = failure ? (denied('post') ? 'post' : undefined)
    : capabilities.find(name => denied(name) && dismissed[name] !== access[name]);
  if (hidden || (!failure && !key)) return null;
  const message = failure && key && failure.includes('on the clipboard') ? 'Your transcript is on the clipboard.' : failure;
  return <div className="appNotice inputNotice" role="alert">
    <p>{message} {key && guidance(key, access[key])}</p>
    {key && access[key] !== 'offline' && <OpenPane name={key} />}
    <button aria-label="Dismiss message" onClick={() => {
      if (key) setDismissed(previous => ({ ...previous, [key]: access[key] }));
      clear();
    }}><X size={14} /></button>
  </div>;
}
