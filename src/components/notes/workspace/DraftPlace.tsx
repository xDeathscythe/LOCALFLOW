import { useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { NoteNode } from '../../../lib/workspace';
import { PageIcon } from '../PageIcon';
import { below, moveFocus, Popover, type Anchor } from '../blocks/Popover';
import { findNode, lookOf, parentOf, useWorkspace } from './data';
import { PagePicker } from './parts';
import { sectionNames } from './SectionPane';
import { sectionsOf, sidebarTab } from './workspaces';

/** A new page is written at once; where it belongs can be chosen while it is open. */
export function DraftPlace({ id, items, move, close }: { id: string; items: NoteNode[]; move: (parentId?: string, section?: string) => void; close: () => void }) {
  const workspace = useWorkspace(), [menu, setMenu] = useState<Anchor | null>(null), [picking, setPicking] = useState(false), parent = parentOf(items, id), sections = sectionsOf(workspace, sidebarTab(workspace).id), groups = sections.filter(section => section.kind === 'group'), home = groups.find(section => section.ids?.includes(id)), first = sections.find(section => section.kind === 'private');
  const recent = workspace.recents.map(entry => findNode(items, entry.id)).filter((node): node is NoteNode => Boolean(node && node.id !== id && node.id !== parent?.id)).slice(0, 5), pick = (parentId?: string, section?: string) => { setMenu(null); setPicking(false); move(parentId, section); };
  return <div className="wsDraft"><span>New page in</span><button type="button" aria-haspopup="menu" aria-label="Place of the new page" onClick={event => setMenu(below(event.currentTarget))}>{parent ? <PageIcon value={lookOf(parent)} kind={parent.kind} size={14}/> : null}<strong dir="auto">{parent?.label || home?.name || first?.name || sectionNames.private}</strong><ChevronDown size={12}/></button><button type="button" aria-label="Leave it here" title="Leave it here" onClick={close}><X size={13}/></button>
    {menu && <Popover anchor={menu} close={() => setMenu(null)} label="Place of the new page" role="menu" className="wsMenu"><div onKeyDown={moveFocus}><button type="button" role="menuitem" onClick={() => pick()}><span>{first?.name || sectionNames.private}</span>{!parent && !home && <Check size={14}/>}</button>{groups.map(section => <button key={section.id} type="button" role="menuitem" onClick={() => pick(undefined, section.id)}><PageIcon value={section} size={14}/><span dir="auto">{section.name || sectionNames.group}</span>{home === section && !parent && <Check size={14}/>}</button>)}
      {recent.length > 0 && <hr/>}{recent.map(node => <button key={node.id} type="button" role="menuitem" onClick={() => pick(node.id)}><PageIcon value={lookOf(node)} kind={node.kind} size={14}/><span dir="auto">{node.label}</span></button>)}<hr/><button type="button" role="menuitem" onClick={() => { setMenu(null); setPicking(true); }}><Search size={14}/><span>Another page or database…</span></button></div></Popover>}
    {picking && <PagePicker items={items} label="Place of the new page" root="Top level" blocked={[id]} close={() => setPicking(false)} choose={target => pick(target)}/>}</div>;
}
