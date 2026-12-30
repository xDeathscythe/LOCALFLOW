import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioLines, Check, Clipboard, FileAudio, FolderOpen, History, NotebookPen, Pencil, Play, RotateCcw, Search, Square, Trash2, Upload, Mic } from 'lucide-react';
import { fileManager, formatDuration, formatSize, type HistoryItem, type HistorySettings, type HistoryStorage } from '../lib/history';
import '../styles/history.css';

const kinds: Record<HistoryItem['kind'], string> = { recording: 'Recording', dictation: 'Dictation', import: 'Imported file', notes: 'Note', niwa: 'Stormy' };
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);
const day = (time: number) => {
  const date = new Date(time), today = new Date(), start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return time >= start ? 'Today' : time >= start - 86_400_000 ? 'Yesterday' : date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};

export function useHistory({ search = '', audioOnly = false, limit = 50 } = {}) {
  const [items, setItems] = useState<HistoryItem[]>([]), [more, setMore] = useState(false), [total, setTotal] = useState(0), [ready, setReady] = useState(false), [error, setError] = useState('');
  const version = useRef(0), shown = useRef(limit);
  const load = useCallback(async () => {
    const request = ++version.current;
    try { const page = await window.localflow.historyCall('list', { search, audioOnly, limit: shown.current }); if (request !== version.current) return; setItems(page.items); setMore(page.more); setTotal(page.total); setReady(true); setError(''); }
    catch (failure) { if (request === version.current) { setError(messageOf(failure)); setReady(true); } }
  }, [search, audioOnly]);
  useEffect(() => { shown.current = limit; const timer = setTimeout(() => void load(), search ? 150 : 0); const stop = window.localflow.onHistoryChanged(() => void load()); return () => { clearTimeout(timer); stop(); }; }, [load, limit]);
  const loadMore = async () => { const last = items.at(-1); if (!last) return; if (shown.current < 200) { shown.current = Math.min(200, shown.current + limit); return load(); } const page = await window.localflow.historyCall('list', { search, audioOnly, before: last.createdAt, limit: 200 }); setItems(current => [...current, ...page.items]); setMore(page.more); };
  return { items, more, total, ready, error, load, loadMore, setError };
}

// One player: starting a recording stops the one before.
function usePlayer(onError: (message: string) => void) {
  const [playing, setPlaying] = useState(''), audio = useRef<HTMLAudioElement | null>(null), url = useRef('');
  const stop = useCallback(() => { audio.current?.pause(); audio.current = null; if (url.current) URL.revokeObjectURL(url.current); url.current = ''; setPlaying(''); }, []);
  useEffect(() => stop, [stop]);
  const toggle = async (id: string) => {
    if (playing === id) return stop();
    stop(); setPlaying(id);
    try {
      const value = await window.localflow.historyCall('audio', { id });
      url.current = URL.createObjectURL(new Blob([Uint8Array.from(atob(value.data), char => char.charCodeAt(0))], { type: value.mime }));
      const player = audio.current = new Audio(url.current); player.onended = stop; player.onerror = () => { stop(); onError('This audio format cannot be played here. Open its folder instead.'); };
      await player.play();
    } catch (error) { stop(); onError(messageOf(error)); }
  };
  return { playing, toggle };
}

export function HistoryPage({ disabled, onOpen, onNote, onStatus }: { disabled: boolean; onOpen: (id: string) => void; onNote: (text: string) => void; onStatus: (message: string) => void }) {
  const [search, setSearch] = useState(''), { items, more, total, ready, error, loadMore, setError } = useHistory({ search });
  const [settings, setSettings] = useState<HistorySettings | null>(null), [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null), [confirming, setConfirming] = useState(''), [copied, setCopied] = useState('');
  const player = usePlayer(setError);
  useEffect(() => { void window.localflow.historyCall('settings').then(setSettings).catch(failure => setError(messageOf(failure))); }, []);
  const act = async (work: () => Promise<unknown>) => { try { setError(''); await work(); } catch (failure) { setError(messageOf(failure)); } };
  const textOf = async (id: string) => { const { result } = await window.localflow.historyCall('read', { id }); return result.polishedText || result.rawText; };
  const configure = (patch: Partial<HistorySettings>) => act(async () => setSettings(await window.localflow.historyCall('configure', patch)));
  return <section className="utilityPanel historyPage">
    <header><History size={24} /><div><h2>History</h2><p>Your transcripts, stored only on this computer.</p></div></header>
    <div className="historyTools">
      <label className="historySearch"><Search size={14} /><input type="search" aria-label="Search transcripts" placeholder="Search transcripts" value={search} onChange={event => setSearch(event.target.value)} /></label>
      {settings && <label className="historySwitch"><input type="checkbox" checked={settings.enabled} onChange={event => void configure({ enabled: event.target.checked })} />Save transcripts</label>}
      {settings?.enabled && <label className="historySelect">Keep recordings<select aria-label="Keep recordings" value={settings.audioDays} onChange={event => void configure({ audioDays: Number(event.target.value) as HistorySettings['audioDays'] })}><option value={0}>Never</option><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option><option value={-1}>Always</option></select></label>}
      {total > 0 && (confirming === 'all' ? <span className="historyConfirm" role="group" aria-label="Delete all history"><button autoFocus className="danger" onClick={() => void act(async () => { await window.localflow.historyCall('clear'); setConfirming(''); })}>Delete all {total}</button><button onClick={() => setConfirming('')}>Cancel</button></span> : <button className="historyClear" onClick={() => setConfirming('all')}><Trash2 size={14} />Clear all</button>)}
    </div>
    {settings && !settings.enabled && <p className="historyNote" role="status">New transcripts are not saved. {total ? 'What you saved before stays here until you delete it.' : ''}</p>}
    {error && <div className="errorBox" role="alert">{error}</div>}
    <div className="historyEntries">
      {items.map((item, index) => <div key={item.id}>
        {(index === 0 || day(items[index - 1].createdAt) !== day(item.createdAt)) && <h3>{day(item.createdAt)}</h3>}
        <article aria-label={item.name}>
          <button className="historyPlay" disabled={!item.available} title={item.available ? undefined : 'The audio is no longer kept'} aria-label={`${player.playing === item.id ? 'Stop' : 'Play'} ${item.name}`} onClick={() => void player.toggle(item.id)}>{player.playing === item.id ? <Square size={13} fill="currentColor" /> : item.available ? <Play size={14} /> : <AudioLines size={15} />}</button>
          <div className="historyText">
            {renaming?.id === item.id
              ? <form onSubmit={event => { event.preventDefault(); void act(async () => { await window.localflow.historyCall('rename', renaming); setRenaming(null); }); }}><input autoFocus aria-label="Transcript name" maxLength={300} value={renaming.name} onChange={event => setRenaming({ ...renaming, name: event.target.value })} onKeyDown={event => { if (event.key === 'Escape') setRenaming(null); }} /><button aria-label="Save name"><Check size={14} /></button></form>
              : <button className="historyOpen" disabled={disabled} onClick={() => onOpen(item.id)}><strong>{item.name}</strong><p dir="auto">{item.text || 'No speech was recognized.'}</p></button>}
            <small>{[new Date(item.createdAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }), formatDuration(item.duration), kinds[item.kind]].join(' · ')}</small>
          </div>
          <div className="historyActions">{confirming === item.id ? <span className="historyConfirm" role="group" aria-label={`Delete ${item.name}?`}><button autoFocus className="danger" onClick={() => void act(async () => { await window.localflow.historyCall('remove', { id: item.id }); setConfirming(''); })}>Delete</button><button onClick={() => setConfirming('')}>Cancel</button></span> : <>
            <button aria-label={`Copy ${item.name}`} title="Copy text" onClick={() => void act(async () => { await window.localflow.copyText(await textOf(item.id)); setCopied(item.id); setTimeout(() => setCopied(''), 1500); })}>{copied === item.id ? <Check size={14} /> : <Clipboard size={14} />}</button>
            <button aria-label={`Send ${item.name} to a note`} title="Send to a note" onClick={() => void act(async () => { onNote(await textOf(item.id)); onStatus('Transcript sent to Notes'); })}><NotebookPen size={14} /></button>
            <button aria-label={`Rename ${item.name}`} title="Rename" onClick={() => setRenaming({ id: item.id, name: item.name })}><Pencil size={14} /></button>
            <button aria-label={`Delete ${item.name}`} title="Delete" onClick={() => setConfirming(item.id)}><Trash2 size={14} /></button></>}</div>
        </article>
      </div>)}
      {ready && !items.length && <div className="historyEmpty"><History size={26} /><strong>{search ? 'No transcript matches.' : 'No transcripts yet.'}</strong><span>{search ? 'Try fewer or other words.' : settings?.enabled === false ? 'Turn on “Save transcripts” to keep them here.' : 'Dictate, record or import audio. The text appears here.'}</span></div>}
      {more && <button className="historyMore" onClick={() => void act(loadMore)}>Show more</button>}
    </div>
  </section>;
}

export function FilesPage({ disabled, exportedPath, onImport, onRecorder, onTranscribe }: { disabled: boolean; exportedPath: string; onImport: () => void; onRecorder: () => void; onTranscribe: (item: HistoryItem) => void }) {
  const { items, more, ready, error, loadMore, setError } = useHistory({ audioOnly: true });
  const [storage, setStorage] = useState<HistoryStorage | null>(null), [confirming, setConfirming] = useState('');
  const player = usePlayer(setError);
  const act = async (work: () => Promise<unknown>) => { try { setError(''); await work(); } catch (failure) { setError(messageOf(failure)); } };
  useEffect(() => { void window.localflow.historyCall('storage').then(setStorage).catch(failure => setError(messageOf(failure))); }, [items]);
  return <section className="utilityPanel historyPage">
    <header><FolderOpen size={24} /><div><h2>Files</h2><p>Audio you recorded or imported on this computer.</p></div></header>
    <div className="historyTools">
      <button onClick={onImport} disabled={disabled}><Upload size={14} />Import audio</button>
      <button onClick={onRecorder}><Mic size={14} />Open recorder</button>
      <button onClick={() => void act(() => window.localflow.historyCall('openFolder'))}><FolderOpen size={14} />Show in {fileManager}</button>
      {storage && <span className="historyUsage">{storage.recordings} {storage.recordings === 1 ? 'recording' : 'recordings'} · {formatSize(storage.bytes)}</span>}
    </div>
    {error && <div className="errorBox" role="alert">{error}</div>}
    {Boolean(storage?.leftovers) && <p className="historyNote">Earlier versions left {storage!.leftovers} temporary {storage!.leftovers === 1 ? 'recording' : 'recordings'} ({formatSize(storage!.leftoverBytes)}) on this computer. {confirming === 'leftovers' ? <><button className="danger" onClick={() => void act(async () => { setStorage(await window.localflow.historyCall('removeLeftovers')); setConfirming(''); })}>Delete them</button><button onClick={() => setConfirming('')}>Cancel</button></> : <button onClick={() => setConfirming('leftovers')}>Delete…</button>}</p>}
    {exportedPath && <p className="historyNote">Last export: <span dir="auto">{exportedPath}</span></p>}
    <div className="historyEntries">
      {items.map(item => <article key={item.id} aria-label={item.name} data-missing={!item.available || undefined}>
        <button className="historyPlay" disabled={!item.available} aria-label={`${player.playing === item.id ? 'Stop' : 'Play'} ${item.name}`} onClick={() => void player.toggle(item.id)}>{player.playing === item.id ? <Square size={13} fill="currentColor" /> : item.available ? <Play size={14} /> : <FileAudio size={15} />}</button>
        <div className="historyText"><strong>{item.name}</strong><small title={item.path}>{item.available ? [new Date(item.createdAt).toLocaleDateString(), formatDuration(item.duration), formatSize(item.size), item.recording ? 'Recorded here' : item.path].join(' · ') : `The file was moved or deleted: ${item.path}`}</small></div>
        <div className="historyActions">{confirming === item.id ? <span className="historyConfirm" role="group" aria-label={`Delete the audio of ${item.name}?`}><button autoFocus className="danger" onClick={() => void act(async () => { await window.localflow.historyCall('removeAudio', { id: item.id }); setConfirming(''); })}>Delete audio</button><button onClick={() => setConfirming('')}>Cancel</button></span> : <>
          <button disabled={!item.available || disabled} aria-label={`Transcribe ${item.name} again`} title="Transcribe again" onClick={() => onTranscribe(item)}><RotateCcw size={14} /></button>
          <button disabled={!item.available} aria-label={`Show ${item.name} in ${fileManager}`} title={`Show in ${fileManager}`} onClick={() => void act(() => window.localflow.historyCall('reveal', { id: item.id }))}><FolderOpen size={14} /></button>
          {item.recording && <button aria-label={`Delete the audio of ${item.name}`} title="Delete the audio, keep the transcript" onClick={() => setConfirming(item.id)}><Trash2 size={14} /></button>}</>}</div>
      </article>)}
      {ready && !items.length && <div className="historyEmpty"><FileAudio size={26} /><strong>No audio files yet.</strong><span>Recordings and imported files are listed here.</span></div>}
      {more && <button className="historyMore" onClick={() => void act(loadMore)}>Show more</button>}
    </div>
  </section>;
}
