// One row as a card, and the picture on it. Boards, galleries, calendars and lists build on it.
import { memo, useMemo } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { MoreHorizontal } from 'lucide-react';
import type { DatabaseRow, Property } from '../../../lib/database';
import { assetUrl } from '../../../lib/asset-url';
import { coverImage, coverStyle } from '../blocks/covers';
import { openPage } from './api';
import { EditableValue } from './EditableValue';
import { colorOf, contextOf } from './engine';
import { useMenus } from './menus';
import { CommentMark, commentable } from './RowComments';
import { plainText, titleOf, valueText } from './model';
import { tint } from './TableView';
import { anchorAt, anchorOf } from './ui';
import { filesOf, isImage, PropertyIcon, RowIcon } from './values';
import { useDb } from './useDatabase';

/** A value of a row with its editor, saved to the database. */
export function RowValue({ row, property, placeholder }: { row: DatabaseRow; property: Property; placeholder?: string }) {
  const db = useDb();
  return <><EditableValue cell={{ id: db.database.id, rowId: row.id }} property={property} value={row.values[property.id]} related={db.related} persons={db.people} error={row.errors?.[property.id]} placeholder={placeholder} run={() => db.runButton(row, property)} openPage={id => openPage(id, 'side')} save={value => void db.edit([{ rowId: row.id, values: { [property.id]: value } }], `Edit ${property.name}`)} saveOptions={db.locked ? undefined : (options, renamed) => void db.saveOptions(property.id, options, renamed)}/>{row.pageId && commentable(property) && <CommentMark pageId={row.pageId} property={property}/>}</>;
}
export function useRowColor() { const db = useDb(), context = useMemo(() => contextOf(db.database, db.pageId, db.me), [db.database.properties, db.pageId]); return (row: DatabaseRow) => colorOf(row, db.view, context); }
export function CardPicture({ row, cover, fit }: { row: DatabaseRow; cover: string; fit?: boolean }) {
  if (cover === 'none') return null;
  if (cover === 'page_cover') { const image = coverImage(row.page?.cover), drawn = coverStyle(row.page?.cover); return image ? <div className="dbCardPicture" data-fit={fit || undefined}><img alt="" loading="lazy" draggable={false} src={image} style={{ objectPosition: `center ${row.page?.coverPosition ?? 50}%` }}/></div> : <div className="dbCardPicture" data-empty={!drawn || undefined} style={drawn || undefined}/>; }
  if (cover === 'content') return <div className="dbCardPicture dbCardText">{row.page?.preview || ''}</div>;
  const picture = filesOf(row.values[cover]).find(file => file.url && isImage(file)); return picture ? <div className="dbCardPicture" data-fit={fit || undefined}><img alt="" loading="lazy" draggable={false} src={assetUrl(picture.url)}/></div> : <div className="dbCardPicture" data-empty/>;
}
/** On a board the arrows go up and down a column and across to the card at the same height in the next column. */
function boardNeighbour(card: HTMLElement, across: boolean, by: number): HTMLElement | undefined {
  const column = card.closest<HTMLElement>('.dbColumn'); if (!column) return undefined; const cards = (element: Element) => [...element.querySelectorAll<HTMLElement>('.databaseCard')], at = cards(column).indexOf(card);
  if (!across) return cards(column)[at + by];
  const columns = [...(column.parentElement?.querySelectorAll<HTMLElement>(':scope > .dbColumn') || [])], next = columns[columns.indexOf(column) + by], list = next ? cards(next) : []; return list[Math.min(at, list.length - 1)];
}
export const Card = memo(function Card({ row, cardKey, drag, move, drop, compact, picture = true, color }: { row: DatabaseRow; cardKey: string; drag?: (event: ReactPointerEvent, row: DatabaseRow, cardKey: string) => void; /** board: Alt + left or right arrow moves the card to the next column */ move?: (row: DatabaseRow, cardKey: string, by: -1 | 1) => void; drop?: string; /** calendar items: the name and few values */ compact?: boolean; picture?: boolean; color?: string }) {
  const db = useDb(), menus = useMenus(), { view } = db, title = titleOf(db.database), card = view.card || {}, name = plainText(row.values[title.id]) || 'Untitled', shown = db.properties.filter(property => property.id !== title.id), values = shown.filter(property => property.type === 'button' || property.type === 'checkbox' || valueText(property, row.values[property.id], db.related) || row.errors?.[property.id]), checked = db.checked.includes(row.id), cover = card.cover || (view.type === 'gallery' ? 'page_cover' : 'none');
  return <article className="databaseCard" data-card={cardKey} data-row={row.id} data-drop={drop} data-checked={checked || undefined} data-layout={card.layout || 'list'} {...tint(color)} tabIndex={0} aria-label={name} onContextMenu={event => { event.preventDefault(); menus.row(row, anchorAt(event.clientX, event.clientY)); }} onPointerDown={event => { if (!(event.target as Element).closest('button,input,a,[role=button],textarea')) drag?.(event, row, cardKey); }}
    onClick={event => { if (event.shiftKey || event.metaKey || event.ctrlKey) { event.preventDefault(); db.setChecked(checked ? db.checked.filter(id => id !== row.id) : [...db.checked, row.id]); } else db.openRow(row); }} onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === 'Enter') { event.preventDefault(); db.openRow(row); } else if (event.key === ' ') { event.preventDefault(); db.setChecked(checked ? db.checked.filter(id => id !== row.id) : [...db.checked, row.id]); } else if (event.key === 'Backspace' || event.key === 'Delete') { event.preventDefault(); void db.removeRows(checked ? db.checked : [row.id]); } else if (event.key.startsWith('Arrow')) { event.preventDefault(); const across = event.key === 'ArrowLeft' || event.key === 'ArrowRight', by = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1; if (across && event.altKey && move) move(row, cardKey, by); else (boardNeighbour(event.currentTarget, across, by) || (() => { const cards = [...document.querySelectorAll<HTMLElement>('.databaseCard')]; return cards[cards.indexOf(event.currentTarget) + by]; })())?.focus(); } }}>
    {picture && !compact && <CardPicture row={row} cover={cover} fit={card.fit}/>}
    <button type="button" className="databaseCardMenu" aria-label="Row actions" onClick={event => { event.stopPropagation(); menus.row(row, anchorOf(event)); }}><MoreHorizontal size={14}/></button>
    <div className="dbCardBody">{!(view.type === 'gallery' && view.hideTitle) && <div className="databaseRowTitle" data-wrap={view.wrap || undefined}>{view.showIcon !== false && <RowIcon row={row}/>}<span>{name}</span><CommentMark pageId={row.pageId} label={name}/>{db.database.subitems && view.subitems?.display !== 'flat' && row.children ? <small className="dbSubCount" title="Sub-items">{row.children}</small> : null}</div>}
      {(compact ? values.slice(0, 3) : values).map(property => <div key={property.id} className="dbCardValue" data-inline={card.layout === 'compact' || card.inline?.includes(property.id) || undefined} title={property.name}>{['checkbox', 'number', 'button'].includes(property.type) && property.type !== 'button' && <small><PropertyIcon property={property} size={11}/>{property.name}</small>}<RowValue row={row} property={property}/></div>)}</div>
  </article>;
});
