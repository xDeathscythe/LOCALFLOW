// Options of the website export: addresses, own links, link previews. The site is only written into a folder.
import { useState } from 'react';
import { ImageIcon, Plus, X } from 'lucide-react';
import type { NoteNode } from '../../../lib/workspace';
import type { ExportOptions } from '../../../lib/features-workspace';
import { errorText } from './data';
import './site-options.css';

/** The same rule as host/notes/export/site-extras.mjs. */
export const webSlug = (text: string) => text.normalize('NFKD').replace(/([a-z])\p{M}+/giu, '$1').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '').replace(/^(con|prn|aux|nul|com\d|lpt\d)$/, '$1-page') || 'page';

export type SiteExtras = { image?: { path: string; name: string }; addresses: Record<string, string> };
export function SiteOptions({ options, set, node, extras, setExtras, setError }: { options: ExportOptions; set: (patch: Partial<ExportOptions>) => void; node?: NoteNode; extras: SiteExtras; setExtras: (next: SiteExtras) => void; setError: (text: string) => void }) {
  const links = options.links || [], [open, setOpen] = useState(false), pages = node ? [node, ...(options.subpages === false ? [] : node.children || [])].filter(item => !item.presentation?.template).slice(0, 40) : [];
  const change = (at: number, patch: Partial<{ label: string; url: string }>) => set({ links: links.map((link, index) => index === at ? { ...link, ...patch } : link) });
  const pick = () => void window.localflow.notesCall('exportPickPicture').then(file => { if (file) setExtras({ ...extras, image: file }); }, failure => setError(errorText(failure)));
  return <div className="wsSiteOptions">
    <label>Page addresses<select aria-label="Page addresses" value={options.slugs || 'web'} onChange={event => set({ slugs: event.target.value as ExportOptions['slugs'] })}><option value="web">Short: my-page.html</option><option value="title">Titles: My Page.html</option></select></label>
    <label>Address of the website<input type="url" aria-label="Address of the website" placeholder="https://example.com/notes/ (optional)" value={options.siteUrl || ''} onChange={event => set({ siteUrl: event.target.value.trim() || undefined })}/></label>
    <div className="wsSitePicture"><span>Picture for link previews<small>The cover of a page is used for that page.</small></span>{extras.image ? <span className="wsSiteFile"><ImageIcon size={13}/><span dir="auto">{extras.image.name}</span><button type="button" aria-label="Remove the picture" onClick={() => setExtras({ ...extras, image: undefined })}><X size={12}/></button></span> : <button type="button" onClick={pick}>Choose a picture…</button>}</div>
    <fieldset className="wsSiteLinks"><legend>Links at the top of every page</legend>{links.map((link, at) => <div key={at}><input aria-label={`Name of link ${at + 1}`} placeholder="Name" maxLength={60} value={link.label} onChange={event => change(at, { label: event.target.value })}/><input aria-label={`Address of link ${at + 1}`} placeholder="https://… or a copied page link" value={link.url} onChange={event => change(at, { url: event.target.value })}/><button type="button" aria-label={`Remove link ${at + 1}`} onClick={() => set({ links: links.filter((_, index) => index !== at) })}><X size={13}/></button></div>)}{links.length < 12 && <button type="button" className="wsSiteAdd" onClick={() => set({ links: [...links, { label: '', url: '' }] })}><Plus size={13}/>Add a link</button>}</fieldset>
    {pages.length > 0 && <details className="wsSiteAddresses" open={open} onToggle={event => setOpen(event.currentTarget.open)}><summary>Own addresses for pages</summary>{pages.map((page, at) => <label key={page.id}><span dir="auto">{page.label || 'Untitled'}</span><span className="wsSiteSlug">{at ? 'pages/…/' : 'pages/'}<input aria-label={`Address of ${page.label || 'Untitled'}`} placeholder={options.slugs === 'title' ? page.label : webSlug(page.label)} value={extras.addresses[page.id] || ''} onChange={event => setExtras({ ...extras, addresses: { ...extras.addresses, [page.id]: event.target.value } })}/>.html</span></label>)}<small>The first page you export is also the start page index.html.</small></details>}
  </div>;
}
