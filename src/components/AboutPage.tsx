import { useEffect, useState } from 'react';
import { Check, Clipboard, ExternalLink, Info } from 'lucide-react';
import { homepage } from '../../package.json';

const repository = homepage.replace(/#.*$/, '');
export function AboutPage({ version, onOpen }: { version: string; onOpen: (url: string) => void }) {
  const [info, setInfo] = useState<{ data: string; models: string; system: string } | null>(null), [copied, setCopied] = useState(false);
  useEffect(() => { void window.localflow.appInfo().then(setInfo).catch(() => {}); }, []);
  const copy = async () => { await window.localflow.copyText(`LocalFlow ${version}\n${info?.system || ''}`); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return <section className="utilityPanel">
    <header><Info size={24} /><div><h2>About</h2><p>Dictation, meetings, notes and the Stormy assistant on your own computer.</p></div></header>
    <div className="infoGrid">
      <div><small>Version</small><strong>{version}</strong></div>
      <div><small>System</small><strong>{info?.system || '…'}</strong></div>
      <div><small>Your data</small><strong>{info?.data || '…'}</strong></div>
      <div><small>Speech models</small><strong>{info?.models || '…'}</strong></div>
      <div className="wide"><small>Privacy</small><strong>Dictation, notes and history stay on this computer. Text cleanup, Stormy and AI for notes send the text you use them on to your connected account.</strong></div>
    </div>
    <div className="settingsActions"><button onClick={() => void copy()}>{copied ? <Check size={14} /> : <Clipboard size={14} />}Copy version details</button><button onClick={() => onOpen(`${repository}/releases`)}><ExternalLink size={14} />Releases</button><button onClick={() => onOpen(`${repository}/issues`)}><ExternalLink size={14} />Report a problem</button></div>
  </section>;
}
