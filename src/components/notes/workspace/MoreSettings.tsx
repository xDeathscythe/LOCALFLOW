import { useEffect, useState, type ReactNode } from 'react';
import { Trash2, Upload } from 'lucide-react';
import type { WorkspaceSettings } from '../../../lib/features-workspace';
import { PageIcon, iconColors } from '../PageIcon';
import { setCustomEmoji, useCustomEmoji } from '../blocks/custom-emoji';
import { setSkinTone } from '../blocks/emoji';
import { errorText, saveWorkspace } from './data';
import { Switch } from './parts';
import { isMac } from '../blocks/platform';
import '../blocks/pickers.css';
import '../tabs.css';

type Patch = NonNullable<Parameters<typeof saveWorkspace>[0]['settings']>;
const tones = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'], toneNames = ['No skin tone', 'Light', 'Medium light', 'Medium', 'Medium dark', 'Dark'];
const store = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Only a copy for the pickers. */ } };

/** The pickers read the default skin tone and icon colour from local storage; the workspace keeps the setting. */
export function useSettingMirrors(settings: WorkspaceSettings) {
  useEffect(() => { if (typeof settings.skinTone === 'number') setSkinTone(settings.skinTone); }, [settings.skinTone]);
  useEffect(() => { if (settings.iconColor) store('localflow.notes.icon-color', settings.iconColor); }, [settings.iconColor]);
}

function EmojiLibrary() {
  const list = useCustomEmoji(), [name, setName] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const add = async (pick: () => Promise<{ url: string; mime: string }[]>) => {
    setError(''); const wanted = name.trim(); if (!wanted) { setError('Name the emoji first, for example party_parrot.'); return; } setBusy(true);
    try { const image = (await pick()).find(asset => asset.mime.startsWith('image/')); if (!image) return; setCustomEmoji(await window.localflow.notesCall('emojiSave', { name: wanted, icon: image.url })); setName(''); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); }
  };
  const files = async (chosen: File[]) => { const images = chosen.filter(file => file.type.startsWith('image/')).slice(0, 1); if (!images.length) throw new Error('Choose an image.'); return window.localflow.notesUploadAssets(await Promise.all(images.map(async file => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })))); };
  return <div className="wsEmojiLibrary" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void add(() => files([...event.dataTransfer.files])); }}>
    <p>Your own emoji work in the icon picker, after “:” in a page and as <code>:name:</code>. Pictures stay on this computer.</p>
    <form className="wsEmojiAdd" onSubmit={event => { event.preventDefault(); void add(() => window.localflow.notesPickAssets()); }}><input aria-label="Emoji name" placeholder="Name, e.g. party_parrot" maxLength={40} value={name} onChange={event => setName(event.target.value.replace(/\s+/g, '_'))}/><button type="submit" disabled={busy}><Upload size={13}/>{busy ? 'Adding…' : 'Choose picture…'}</button><small>or drop a picture here</small></form>
    {error && <p role="alert" className="wsError">{error}</p>}
    {list.length > 0 ? <ul className="wsEmojiList" aria-label="Your emoji">{list.map(emoji => <li key={emoji.name}><PageIcon value={{ icon: emoji.icon }} size={20}/><code>:{emoji.name}:</code><button type="button" aria-label={`Delete :${emoji.name}:`} title="Delete" onClick={() => void window.localflow.notesCall('emojiRemove', { name: emoji.name }).then(setCustomEmoji).catch(failure => setError(errorText(failure)))}><Trash2 size={13}/></button></li>)}</ul> : <p className="wsEmpty">No own emoji yet.</p>}
  </div>;
}

/** Sections of Notes settings for tabs, previews, emoji and typing. */
export function moreSettings(settings: WorkspaceSettings, set: (patch: Patch) => void): [string, string, ReactNode][] {
  const tone = settings.skinTone ?? 0, color = settings.iconColor || 'gray';
  return [
    ['Tabs and previews', 'hover preview peek tab group split delay', <><Switch label="Show a preview when the pointer rests on a page" note="Tabs, the sidebar, the path, page links and mentions" checked={settings.hoverPreview !== false} change={hoverPreview => set({ hoverPreview })}/>
      <div className="wsForm"><label>Wait before the preview<select value={settings.previewDelay ?? 500} disabled={settings.hoverPreview === false} onChange={event => set({ previewDelay: Number(event.target.value) })}><option value={250}>Short</option><option value={500}>Normal</option><option value={900}>Long</option><option value={1500}>Very long</option></select></label></div>
      <p>Tab groups: right-click a tab and choose “Add tab to new group”. Shift-click or {isMac ? '⌘' : 'Ctrl'}-click tabs to choose several. Drag a tab to the right side of the page to see two pages side by side.</p></>],
    ['Emoji and typing', 'smart quotes apostrophe skin tone emoji library custom upload icon color colour', <>
      <Switch label="Smart quotes" note="Turns straight quotes and apostrophes into curly ones while typing. Backspace right after undoes it." checked={settings.smartQuotes === true} change={smartQuotes => set({ smartQuotes })}/>
      <div className="wsForm"><label>Default skin tone<span className="wsToneChoice" role="radiogroup" aria-label="Default skin tone">{tones.map((hand, at) => <button key={hand} type="button" role="radio" aria-checked={tone === at} aria-label={toneNames[at]} title={toneNames[at]} onClick={() => { setSkinTone(at); set({ skinTone: at }); }}>{hand}</button>)}</span></label>
        <label>Default icon colour<span className="wsColorChoice" role="radiogroup" aria-label="Default icon colour">{iconColors.map(name => <button key={name} type="button" role="radio" aria-checked={color === name} aria-label={name} data-icon-color={name} onClick={() => { store('localflow.notes.icon-color', name); set({ iconColor: name }); }}/>)}</span></label></div>
      <h4>Emoji library</h4><EmojiLibrary/></>],
    ['Places and maps', 'place address location map openstreetmap nominatim geocoding', <><Switch label="Look up addresses" note="Place properties find addresses, and the address of your current location, through OpenStreetMap's Nominatim service. Only the text you search for and the chosen position are sent, at most once a second. Maps stay on this computer." checked={settings.placeSearch === true} change={placeSearch => set({ placeSearch })}/>
      <p>“Current location” asks the system for your position; macOS and Windows ask you once whether LocalFlow may use it.</p></>],
  ];
}
