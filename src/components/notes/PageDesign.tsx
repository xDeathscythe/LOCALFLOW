import { useEffect, useRef, useState } from 'react';
import { ImagePlus, MessageSquare, MoveVertical, SlidersHorizontal, Smile } from 'lucide-react';
import type { PagePresentation } from '../../lib/workspace';
import { coverGallery, coverImage, coverStyle } from './blocks/covers';
import { loadEmoji } from './blocks/emoji';
import { message } from './blocks/platform';
import { below, moveFocus, Popover, type Anchor } from './blocks/Popover';
import { IconPicker } from './IconPicker';
import { PageIcon } from './PageIcon';
import './blocks/page.css';

/** The cover of a page, a row or a card: a picture or one of the drawn covers. */
export function PageCover({ value, className = 'notePageCover', children, ...rest }: { value: PagePresentation; className?: string; children?: React.ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, 'value'>) {
  const drawn = coverStyle(value.cover), image = coverImage(value.cover);
  return drawn || image ? <div className={className} style={drawn || undefined} {...rest}>{image && <img src={image} style={{ objectPosition: `center ${value.coverPosition ?? 50}%` }} alt="" draggable={false}/>}{children}</div> : null;
}

function CoverPicker({ value, change, close }: { value: PagePresentation; change: (patch: PagePresentation) => void; close: () => void }) {
  const [tab, setTab] = useState<'gallery' | 'upload' | 'link'>('gallery'), [error, setError] = useState(''), [busy, setBusy] = useState(false), [link, setLink] = useState('');
  const use = (cover: string) => { change({ cover, coverPosition: 50 }); close(); };
  const add = async (load: () => Promise<{ url: string; mime: string }[]>) => { setBusy(true); setError(''); try { const assets = await load(); if (!assets.length) return; const image = assets.find(asset => asset.mime.startsWith('image/')); if (!image) throw new Error('Choose an image.'); use(image.url); } catch (failure) { setError(message(failure)); } finally { setBusy(false); } };
  return <div className="noteCoverPicker" onPaste={event => { const files = [...event.clipboardData.files]; if (files.length) { event.preventDefault(); void add(async () => window.localflow.notesUploadAssets(await Promise.all(files.slice(0, 1).map(async file => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }))))); } }}>
    <header><div role="tablist" aria-label="Cover source">{(['gallery', 'upload', 'link'] as const).map(name => <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>{name[0].toUpperCase() + name.slice(1)}</button>)}</div>{value.cover && <button type="button" aria-label="Remove cover" onClick={() => { change({ cover: '' }); close(); }}>Remove</button>}</header>
    {tab === 'gallery' && Object.entries(coverGallery).map(([group, covers]) => <section key={group}><small>{group}</small><div className="noteCoverGrid" onKeyDown={event => moveFocus(event, 'button', 4)}>{covers.map(cover => <button key={cover} type="button" aria-label={cover.replace(':', ' ')} aria-pressed={value.cover === cover} style={coverStyle(cover)!} onClick={() => use(cover)}/>)}</div></section>)}
    {tab === 'upload' && <button type="button" className="noteUploadDrop" disabled={busy} onClick={() => void add(() => window.localflow.notesPickAssets())}><ImagePlus size={16}/>{busy ? 'Adding…' : 'Choose a picture or paste it here'}</button>}
    {tab === 'link' && <form onSubmit={event => { event.preventDefault(); if (/^https?:\/\/\S+$/.test(link)) use(link); else setError('Enter an address that starts with https.'); }}><input autoFocus aria-label="Cover address" placeholder="https://…" value={link} onChange={event => setLink(event.target.value)}/><button disabled={!link.trim()}>Use link</button></form>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function PageSettings({ value, patch }: { value: PagePresentation; patch: (next: PagePresentation) => void }) {
  const toggle = (label: string, on: boolean, next: PagePresentation) => <button type="button" role="switch" aria-checked={on} onClick={() => patch(next)}>{label}<span className="noteSwitch"/></button>;
  return <div className="notePageSettings">
    <div className="noteFontOptions" role="radiogroup" aria-label="Page font">{(['default', 'serif', 'mono'] as const).map(font => <button key={font} type="button" role="radio" aria-checked={(value.font || 'default') === font} data-font={font} onClick={() => patch({ font })}>Ag<small>{font[0].toUpperCase() + font.slice(1)}</small></button>)}</div>
    {toggle('Small text', Boolean(value.small), { small: !value.small })}{toggle('Full width', Boolean(value.wide), { wide: !value.wide })}{toggle('Outline at the right', value.outline !== false, { outline: value.outline === false })}
    <label>Backlinks<select aria-label="Backlinks" value={value.backlinks || 'popover'} onChange={event => patch({ backlinks: event.target.value as PagePresentation['backlinks'] })}><option value="expanded">Always shown</option><option value="popover">On click</option><option value="off">Off</option></select></label>
    <label>Comments<select aria-label="Comments" value={value.comments || 'default'} onChange={event => patch({ comments: event.target.value as PagePresentation['comments'] })}><option value="default">Shown</option><option value="minimal">Only markers</option><option value="off">Off</option></select></label>
  </div>;
}

/** Cover, icon and the quiet buttons above the title. `value` is note.presentation, `change` receives the whole next one. */
export function PageDesign({ value = {}, change, editable = true, onComment }: { value?: PagePresentation; change: (value: PagePresentation) => void; editable?: boolean; onComment?: () => void }) {
  const [picker, setPicker] = useState<{ kind: 'icon' | 'cover' | 'settings'; anchor: Anchor } | null>(null), [moving, setMoving] = useState<number | null>(null), drag = useRef<{ y: number; from: number; height: number } | null>(null), root = useRef<HTMLDivElement>(null);
  const latest = useRef(value); latest.current = value;
  const patch = (next: PagePresentation) => change({ ...latest.current, ...next });
  useEffect(() => { if (moving === null) return; const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setMoving(null); } if (event.key === 'Enter') { patch({ coverPosition: moving }); setMoving(null); } if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); setMoving(Math.max(0, Math.min(100, moving + (event.key === 'ArrowUp' ? 2 : -2)))); } }; document.addEventListener('keydown', key, true); return () => document.removeEventListener('keydown', key, true); }, [moving]);
  const icon = Boolean(value.icon || value.iconText), picture = Boolean(coverImage(value.cover));
  const addIcon = async () => { const emojis = (await loadEmoji()).filter(emoji => ![1, 8, 9].includes(emoji.group)); patch({ iconText: emojis[Math.floor(Math.random() * emojis.length)].char, icon: '' }); requestAnimationFrame(() => { const button = root.current?.querySelector('.notePageIconButton'); if (button) setPicker({ kind: 'icon', anchor: below(button) }); }); };
  return <div className="notePageLook notePageDesign" ref={root} data-cover={Boolean(value.cover)} data-icon={icon}>
    {value.cover && <PageCover value={moving === null ? value : { ...value, coverPosition: moving }} data-moving={moving !== null}
      onPointerDown={event => { if (moving === null) return; event.currentTarget.setPointerCapture(event.pointerId); drag.current = { y: event.clientY, from: moving, height: event.currentTarget.clientHeight }; }}
      onPointerMove={event => { if (drag.current) setMoving(Math.max(0, Math.min(100, drag.current.from - (event.clientY - drag.current.y) / drag.current.height * 100))); }} onPointerUp={() => { drag.current = null; }}>
      {editable && <div className="noteCoverTools">{moving === null ? <><button type="button" onClick={event => setPicker({ kind: 'cover', anchor: below(event.currentTarget) })}>Change cover</button>{picture && <button type="button" aria-label="Reposition cover" onClick={() => setMoving(value.coverPosition ?? 50)}><MoveVertical size={13}/>Reposition</button>}</> : <><span>Drag the picture</span><button type="button" onClick={() => { patch({ coverPosition: Math.round(moving) }); setMoving(null); }}>Save position</button><button type="button" onClick={() => setMoving(null)}>Cancel</button></>}</div>}
    </PageCover>}
    <div className="notePageLookRow">
      {icon && <button type="button" className="notePageIcon notePageIconButton" aria-label="Change page icon" disabled={!editable} onClick={event => setPicker({ kind: 'icon', anchor: below(event.currentTarget) })}><PageIcon value={value} size={72}/></button>}
      {editable && <div className="notePageLookTools">
        {!icon && <button type="button" onClick={() => void addIcon()}><Smile size={14}/>Add icon</button>}
        {!value.cover && <button type="button" onClick={event => setPicker({ kind: 'cover', anchor: below(event.currentTarget) })}><ImagePlus size={14}/>Add cover</button>}
        {onComment && <button type="button" onClick={onComment}><MessageSquare size={14}/>Add comment</button>}
        {/* The page menu opens these settings as well. */}
        <button type="button" aria-label="Page design" title="Customize page" onClick={event => setPicker({ kind: 'settings', anchor: below(event.currentTarget) })}><SlidersHorizontal size={14}/>Customize</button>
      </div>}
    </div>
    {picker && <Popover anchor={picker.anchor} label={picker.kind === 'icon' ? 'Page icon' : picker.kind === 'cover' ? 'Page cover' : 'Customize page'} close={() => setPicker(null)}>{picker.kind === 'settings' ? <PageSettings value={value} patch={patch}/> : null}{picker.kind === 'icon' ? <IconPicker value={value} onChange={patch} close={() => setPicker(null)}/> : picker.kind === 'cover' ? <CoverPicker value={value} change={patch} close={() => setPicker(null)}/> : null}</Popover>}
  </div>;
}
