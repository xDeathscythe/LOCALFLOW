import { useEffect, useMemo, useRef, useState } from 'react';
import { Shuffle, Upload, X } from 'lucide-react';
import { AppIcon, PageIcon, appIcon, iconColors, loadIconSet, type IconValue } from './PageIcon';
import { emojiGroups, loadEmoji, recentEmoji, rememberEmoji, searchEmoji, setSkinTone, skinTone, withTone, type Emoji } from './blocks/emoji';
import { message } from './blocks/platform';
import { searchCustom, useCustomEmoji } from './blocks/custom-emoji';
import type { CustomEmoji } from '../../lib/features-tabs';
import { moveFocus } from './blocks/Popover';
import './blocks/pickers.css';

const tones = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'];
/** Notes settings > Emoji and typing writes it here. */
export const defaultIconColor = () => { try { return localStorage.getItem('localflow.notes.icon-color') || 'gray'; } catch { return 'gray'; } };
const recentPictures = () => { try { return JSON.parse(localStorage.getItem('localflow.notes.icon-pictures') || '[]') as string[]; } catch { return []; } };
const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
/** A panel with emoji, app icons in ten colours and own pictures. The caller places it, for example in <Popover>. */
export function IconPicker({ value, onChange, close, only }: { value?: IconValue; onChange: (value: IconValue) => void; close: () => void; /** 'emoji' for text and reactions */ only?: 'emoji' }) {
  const current = appIcon(value?.iconText);
  const [tab, setTab] = useState<'emoji' | 'icons' | 'upload'>(only ? 'emoji' : current ? 'icons' : value?.icon ? 'upload' : 'emoji');
  const [query, setQuery] = useState(''), [emojis, setEmojis] = useState<Emoji[]>([]), [names, setNames] = useState<string[]>([]), [tone, setTone] = useState(skinTone()), [color, setColor] = useState(current?.color || defaultIconColor());
  const [shown, setShown] = useState(240), [error, setError] = useState(''), [busy, setBusy] = useState(false), [link, setLink] = useState(''), [pictures, setPictures] = useState(recentPictures), search = useRef<HTMLInputElement>(null);
  useEffect(() => { let live = true; void loadEmoji().then(list => { if (live) setEmojis(list); }); return () => { live = false; }; }, []);
  useEffect(() => { let live = true; if (tab === 'icons' && !names.length) void loadIconSet().then(icons => { if (live) setNames(Object.keys(icons)); }); search.current?.focus({ preventScroll: true }); return () => { live = false; }; }, [tab]);
  const found = useMemo(() => query ? searchEmoji(emojis, query, 200) : [], [emojis, query]);
  const icons = useMemo(() => { const parts = query.toLowerCase().split(/[\s-]+/).filter(Boolean); return names.filter(name => { const text = words(name); return parts.every(part => text.includes(part)); }); }, [names, query]);
  const choose = (next: IconValue) => { onChange(next); close(); };
  const chooseEmoji = (char: string) => { rememberEmoji(char); choose({ iconText: char, icon: '' }); };
  // Enter takes the first result. Pressed before the list is loaded, it counts as soon as the list is there.
  const early = useRef(false), first = () => { early.current = false; if (tab === 'emoji' && found[0]) chooseEmoji(withTone(found[0], tone)); if (tab === 'icons' && icons[0]) choose({ iconText: `i:${icons[0]}:${color}`, icon: '' }); };
  useEffect(() => { if (early.current && (tab === 'emoji' ? emojis.length : names.length)) first(); }, [emojis, names]);
  const picture = (url: string) => { const next = [url, ...pictures.filter(entry => entry !== url)].slice(0, 24); try { localStorage.setItem('localflow.notes.icon-pictures', JSON.stringify(next)); } catch { /* Only a convenience. */ } setPictures(next); choose({ icon: url, iconText: '' }); };
  const upload = async (load: () => Promise<{ url: string; mime: string }[]>) => { setBusy(true); setError(''); try { const image = (await load()).find(asset => asset.mime.startsWith('image/')); if (image) picture(image.url); } catch (failure) { setError(message(failure)); } finally { setBusy(false); } };
  const files = async (list: File[]) => { const images = list.filter(file => file.type.startsWith('image/')).slice(0, 1); if (!images.length) throw new Error('Choose an image.'); return window.localflow.notesUploadAssets(await Promise.all(images.map(async file => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })))); };
  const random = () => { if (tab === 'icons' && names.length) onChange({ iconText: `i:${names[Math.floor(Math.random() * names.length)]}:${color}`, icon: '' }); else if (emojis.length) { const list = emojis.filter(emoji => emoji.group !== 9 && emoji.group !== 8); onChange({ iconText: withTone(list[Math.floor(Math.random() * list.length)], tone), icon: '' }); } };
  const emojiButton = (emoji: Emoji) => { const char = withTone(emoji, tone); return <button key={emoji.char} type="button" title={emoji.name} aria-label={emoji.name} onClick={() => chooseEmoji(char)}>{char}</button>; };
  const recent = recentEmoji(), own = useCustomEmoji(), ownShown = only ? [] : query ? searchCustom(own, query, 40) : own;
  const ownButton = (emoji: CustomEmoji) => <button key={`own-${emoji.name}`} type="button" title={`:${emoji.name}:`} aria-label={`:${emoji.name}:`} onClick={() => choose({ icon: emoji.icon, iconText: '' })}><PageIcon value={{ icon: emoji.icon }} size={22}/></button>;
  return <div className="noteIconPicker" role={only ? undefined : 'group'} aria-label="Icon picker" onPaste={event => { const list = [...event.clipboardData.files]; if (list.length && !only) { event.preventDefault(); void upload(() => files(list)); } }}>
    {!only && <header><div role="tablist" aria-label="Icon type">{(['emoji', 'icons', 'upload'] as const).map(name => <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => { early.current = false; setTab(name); setQuery(''); setShown(240); }}>{name[0].toUpperCase() + name.slice(1)}</button>)}</div>
      {(value?.icon || value?.iconText) && <button type="button" onClick={() => choose({ icon: '', iconText: '' })}>Remove</button>}</header>}
    {tab !== 'upload' && <div className="noteIconSearch"><input ref={search} autoFocus aria-label={tab === 'emoji' ? 'Search emoji' : 'Search icons'} placeholder={tab === 'emoji' ? 'Search emoji…' : 'Search icons…'} value={query} onChange={event => { early.current = false; setQuery(event.target.value); setShown(240); }}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (tab === 'emoji' ? emojis.length : names.length) first(); else early.current = Boolean(query.trim()); } if (event.key === 'ArrowDown') { event.preventDefault(); event.currentTarget.closest('.noteIconPicker')?.querySelector<HTMLElement>('.noteIconGrid button')?.focus(); } }}/>
      {!only && <button type="button" aria-label="Random icon" title="Random" onClick={random}><Shuffle size={15}/></button>}
      {tab === 'emoji' && <button type="button" aria-label="Skin tone" title="Skin tone" onClick={() => { const next = (tone + 1) % tones.length; setTone(next); setSkinTone(next); }}>{tones[tone]}</button>}</div>}
    {tab === 'emoji' && <div className="noteIconScroll" onKeyDown={event => moveFocus(event, '.noteIconGrid button', 9)} onScroll={event => { const element = event.currentTarget; if (element.scrollTop + element.clientHeight > element.scrollHeight - 200 && shown < emojis.length) setShown(count => count + 300); }}>
      {query ? <div className="noteIconGrid">{ownShown.map(ownButton)}{found.map(emojiButton)}</div> : <>
        {ownShown.length > 0 && <section><small>Your emoji</small><div className="noteIconGrid">{ownShown.map(ownButton)}</div></section>}
        {recent.length > 0 && <section><small>Recent</small><div className="noteIconGrid">{recent.map(char => <button key={char} type="button" aria-label={`Recent ${char}`} onClick={() => chooseEmoji(char)}>{char}</button>)}</div></section>}
        {emojiGroups.map((group, index) => { const list = emojis.slice(0, shown).filter(emoji => emoji.group === index); return list.length ? <section key={group}><small>{group}</small><div className="noteIconGrid">{list.map(emojiButton)}</div></section> : null; })}</>}
      {query && !found.length && !ownShown.length && emojis.length > 0 && <p>No emoji found</p>}</div>}
    {tab === 'icons' && <><div className="noteIconColors" role="radiogroup" aria-label="Icon color">{iconColors.map(name => <button key={name} type="button" role="radio" aria-checked={color === name} aria-label={name} data-icon-color={name} onClick={() => { setColor(name); if (current) onChange({ iconText: `i:${current.name}:${name}`, icon: '' }); }}/>)}</div>
      <div className="noteIconScroll" onKeyDown={event => moveFocus(event, '.noteIconGrid button', 9)} onScroll={event => { const element = event.currentTarget; if (element.scrollTop + element.clientHeight > element.scrollHeight - 200 && shown < icons.length) setShown(count => count + 240); }}><div className="noteIconGrid">{icons.slice(0, shown).map(name => <button key={name} type="button" title={words(name)} aria-label={words(name)} onClick={() => choose({ iconText: `i:${name}:${color}`, icon: '' })}><AppIcon name={name} color={color} size={19}/></button>)}</div>{names.length > 0 && !icons.length && <p>No icons found</p>}</div></>}
    {tab === 'upload' && <div className="noteIconUpload" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void upload(() => files([...event.dataTransfer.files])); }}>
      <button type="button" className="noteUploadDrop" disabled={busy} onClick={() => void upload(() => window.localflow.notesPickAssets())}><Upload size={16}/>{busy ? 'Adding…' : 'Choose a picture, drop or paste it here'}</button>
      <form onSubmit={event => { event.preventDefault(); event.stopPropagation(); if (/^https?:\/\/\S+$/.test(link)) picture(link); else setError('Enter an address that starts with https.'); }}><input aria-label="Picture address" placeholder="https://…" value={link} onChange={event => setLink(event.target.value)}/><button disabled={!link.trim()}>Use link</button></form>
      {pictures.length > 0 && <section><small>Recent pictures</small><div className="noteIconGrid">{pictures.map((url, index) => <button key={url} type="button" aria-label={`Recent picture ${index + 1}`} onClick={() => picture(url)}><PageIcon value={{ icon: url }} size={24}/></button>)}</div></section>}
    </div>}
    {error && <p role="alert">{error}<button type="button" aria-label="Dismiss" onClick={() => setError('')}><X size={12}/></button></p>}
  </div>;
}
