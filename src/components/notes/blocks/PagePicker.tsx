import { useEffect, useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { PageIcon } from '../PageIcon';
import { allPages, findPages, type PageInfo } from './pages';
import { moveFocus } from './Popover';

/** Search one page, folder or database. Place it in a <Popover>. */
export function PagePicker({ kinds, exclude, placeholder = 'Search pages…', label = 'Pages', create, choose }: { kinds?: PageInfo['kind'][]; exclude?: string[]; placeholder?: string; label?: string; create?: (title: string) => void; choose: (page: PageInfo) => void }) {
  const [pages, setPages] = useState<PageInfo[]>([]), [query, setQuery] = useState('');
  useEffect(() => { void allPages().then(list => setPages(list.filter(page => (!kinds || kinds.includes(page.kind)) && !exclude?.includes(page.id)))); }, []);
  const found = findPages(pages, query, 40), title = query.trim();
  return <div className="notePagePicker" onKeyDown={event => moveFocus(event, 'input,button')}><input autoFocus aria-label={placeholder.replace('…', '')} placeholder={placeholder} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (found[0]) choose(found[0]); else if (title) create?.(title); } }}/>
    <div role="listbox" aria-label={label}>{found.map(page => <button key={page.id} type="button" role="option" aria-selected={false} onClick={() => choose(page)}><PageIcon value={page.presentation} kind={page.kind} size={16}/><span>{page.label}{page.path.length > 0 && <em>{page.path.map(step => step.label).join(' / ')}</em>}</span></button>)}{!found.length && <p>Nothing found</p>}</div>
    {create && <button type="button" onClick={() => create(title || 'Untitled')}><FilePlus2 size={15}/><span>{title ? `New “${title}”` : 'New page'}</span></button>}</div>;
}
