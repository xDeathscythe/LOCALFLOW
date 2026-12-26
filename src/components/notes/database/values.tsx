// How values look: in cells, on cards, in lists and on the row page.
import { memo } from 'react';
import type { ReactNode } from 'react';
import { AlignLeft, AtSign, CodeXml, BadgeCheck, Calendar, CalendarDays, ChartColumn, CircleChevronDown, CircleDashed, Clock, File as FileIcon, FileText, FormInput, Hash, Images, Kanban, LayoutDashboard, Link, List, ListChecks, MapPin, MousePointerClick, Newspaper, Paperclip, Phone, Rows3, ScanBarcode, Sigma, SquareCheck, SquareSigma, Table2, Type, User, UserRound, ChartGantt, ArrowUpRight } from 'lucide-react';
import type { DatabaseRow, NotesDatabase, Property, PropertyType, ViewType } from '../../../lib/database';
import { assetUrl } from '../../../lib/asset-url';
import { PageIcon } from '../PageIcon';
import { formatDate, formatNumber, isPage, isRich, list, optionOf, people, placeOf, plainText, relatedTitle, statusGroups, titleOf, uniqueIdText, valueText, verificationOf, type RichPart } from './model';
import { MentionChip } from './Mentions';
import { LiveState } from '../blocks/live-link';
import { pictureOf } from '../workspace/data';

const typeIcons: Record<PropertyType, typeof Type> = { title: Type, text: AlignLeft, number: Hash, select: CircleChevronDown, multi_select: ListChecks, status: CircleDashed, date: Calendar, checkbox: SquareCheck, url: Link, email: AtSign, phone: Phone, person: User, files: Paperclip, relation: ArrowUpRight, formula: Sigma, rollup: SquareSigma, button: MousePointerClick, created_time: Clock, created_by: UserRound, last_edited_time: Clock, last_edited_by: UserRound, unique_id: ScanBarcode, place: MapPin, verification: BadgeCheck };
const viewIcons: Record<ViewType, typeof Type> = { table: Table2, board: Kanban, list: List, gallery: Images, calendar: CalendarDays, timeline: ChartGantt, form: FormInput, chart: ChartColumn, feed: Newspaper, map: MapPin, dashboard: LayoutDashboard, custom: CodeXml };
export const TypeIcon = ({ type, size = 14 }: { type: PropertyType; size?: number }) => { const Icon = typeIcons[type]; return <Icon size={size} aria-hidden/>; };
export const ViewIcon = ({ type, icon, size = 14 }: { type: ViewType; icon?: string; size?: number }) => { const Icon = viewIcons[type] || Rows3; return icon ? <CustomIcon icon={icon} size={size}/> : <Icon size={size} aria-hidden/>; };
/** An emoji or a picture chosen with the icon picker. */
export const CustomIcon = ({ icon, size = 14 }: { icon: string; size?: number }) => <PageIcon size={size} value={/^(localflow-asset:|https?:|data:image)/.test(icon) ? { icon } : { iconText: icon }}/>;
export const PropertyIcon = ({ property, size = 14 }: { property: Pick<Property, 'type' | 'icon'>; size?: number }) => property.icon ? <CustomIcon icon={property.icon} size={size}/> : <TypeIcon type={property.type} size={size}/>;
export const RowIcon = ({ row, size = 14, fallback }: { row: DatabaseRow; size?: number; fallback?: boolean }) => { return row.page?.iconText || row.page?.icon ? <PageIcon value={row.page} size={size}/> : fallback ? <FileText size={size} aria-hidden/> : null; };

export const Tag = ({ name, color = 'default', dot, children }: { name: string; color?: string; dot?: boolean; children?: ReactNode }) => <span className="dbTag" data-color={color.startsWith('#') ? undefined : color} style={color.startsWith('#') ? { '--tag': color } as React.CSSProperties : undefined}>{dot && <i aria-hidden/>}<span>{name}</span>{children}</span>;
export const Avatar = ({ name, size = 18 }: { name: string; size?: number }) => { const picture = pictureOf(name); if (picture) return <img className="dbAvatar" src={picture} alt="" style={{ width: size, height: size, objectFit: 'cover' }}/>; const hue = [...name].reduce((sum, char) => (sum * 31 + char.codePointAt(0)!) % 360, 7); return <i className="dbAvatar" aria-hidden style={{ width: size, height: size, fontSize: size * .52, background: `hsl(${hue} 32% 42%)` }}>{[...name.trim()][0]?.toUpperCase() || '?'}</i>; };
export const Person = ({ name }: { name: string }) => <span className="dbPerson"><Avatar name={name}/><span>{name}</span></span>;

const styleClass = (styles: string[] = []) => styles.map(style => `dbText-${style}`).join(' ');
export const RichParts = ({ parts, openLink }: { parts: RichPart[]; openLink?: (url: string) => void }) => <>{parts.map((part, index) => part.mention ? <MentionChip key={index} part={part} open={Boolean(openLink)}/> : part.href ? <a key={index} className={styleClass(part.styles)} href={part.href} onClick={event => { event.preventDefault(); event.stopPropagation(); openLink?.(part.href!); }}>{part.text}</a> : part.styles?.length ? <span key={index} className={styleClass(part.styles)}>{part.text}</span> : part.text)}</>;
const address = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)])/g;
/** Plain text with clickable web addresses. */
export const LinkedText = ({ text, openLink }: { text: string; openLink?: (url: string) => void }) => !openLink || !text.includes('://') ? <>{text}</> : <>{text.split(address).map((part, index) => index % 2 ? <a key={index} href={part} onClick={event => { event.preventDefault(); event.stopPropagation(); openLink(part); }}>{part}</a> : part)}</>;

export function NumberValue({ value, property, format }: { value: number; property: Pick<Property, 'display' | 'numberFormat' | 'decimals'>; format?: string }) {
  const { display } = property, text = formatNumber(value, property.numberFormat || format, property.decimals); if (!display || display.style === 'number') return <>{text}</>;
  const share = Math.max(0, Math.min(1, value / (display.divideBy || (property.numberFormat === 'percent' || format === 'percent' ? 1 : 100)))), size = 16, radius = 6.5, length = 2 * Math.PI * radius;
  return <span className="dbMeter" data-color={display.color || 'green'} title={text}>{display.style === 'bar' ? <span className="dbBar"><i style={{ width: `${share * 100}%` }}/></span> : <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden><circle cx="8" cy="8" r={radius}/><circle cx="8" cy="8" r={radius} strokeDasharray={`${share * length} ${length}`} transform="rotate(-90 8 8)"/></svg>}{display.showNumber !== false && <span>{text}</span>}</span>;
}
export type FileValue = { name: string; url?: string; mime?: string; size?: number };
export const filesOf = (value: unknown): FileValue[] => (Array.isArray(value) ? value : []).map(file => typeof file === 'object' && file ? file as FileValue : { name: String(file), url: /^(https?|localflow-asset):/.test(String(file)) ? String(file) : undefined });
export const isImage = (file: FileValue) => /^image\//.test(file.mime || '') || /\.(png|jpe?g|gif|webp|avif|svg|bmp)(\?|$)/i.test(file.url || file.name);

export type ValueProps = { property: Property; value: unknown; related?: NotesDatabase[]; openLink?: (url: string) => void; openPage?: (id: string) => void; short?: boolean };
export const ValueView = memo(function ValueView({ property, value, related = [], openLink, openPage, short = true }: ValueProps): ReactNode {
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return null;
  switch (property.type) {
    case 'text': return isRich(value) ? <RichParts parts={value.rich} openLink={openLink}/> : <LinkedText text={plainText(value)} openLink={openLink}/>;
    case 'number': return typeof value === 'number' ? <NumberValue value={value} property={property}/> : plainText(value);
    case 'select': { const option = optionOf(property, value); return <Tag name={option.name} color={option.color}/>; }
    case 'status': { const option = optionOf(property, value); if (property.statusDisplay === 'checkbox') return <span className="dbStatusCheck" data-done={option.group === 'complete' || undefined}><input type="checkbox" readOnly tabIndex={-1} aria-label={option.name} checked={option.group === 'complete'}/>{option.name}</span>; return <Tag name={option.name} color={option.color || statusGroups.find(group => group.id === option.group)?.color} dot/>; }
    case 'multi_select': return <span className="dbTags">{list(value).map(name => { const option = optionOf(property, name); return <Tag key={name} name={option.name} color={option.color}/>; })}</span>;
    case 'date': case 'created_time': case 'last_edited_time': { const date = value as { reminder?: unknown }; return <span className="dbDate">{formatDate(value, property)}{date.reminder ? <Clock size={12} aria-label="Has a reminder"/> : null}</span>; }
    case 'checkbox': return <input type="checkbox" readOnly tabIndex={-1} checked={Boolean(value)} aria-label={property.name}/>;
    case 'url': { const text = plainText(value), link = <a className="dbUrl" href={text} title={text} onClick={event => { event.preventDefault(); if (openLink) { event.stopPropagation(); openLink(text); } }}>{short && !property.fullUrl ? text.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').replace(/^([^/]+\/).{28,}$/, '$1…') : text}</a>; return property.liveState === false ? link : <><LiveState url={text}/>{link}</>; }
    case 'email': case 'phone': { const text = plainText(value), scheme = property.type === 'email' ? 'mailto:' : 'tel:'; return <a className="dbUrl" href={scheme + text} onClick={event => { event.preventDefault(); if (openLink) { event.stopPropagation(); openLink(scheme + (property.type === 'phone' ? text.replace(/[^\d+]/g, '') : text)); } }}>{text}</a>; }
    case 'person': case 'created_by': case 'last_edited_by': return <span className="dbTags">{people(value).map(person => <Person key={person.id || person.name} name={person.name}/>)}</span>;
    case 'files': return <span className="dbFiles">{filesOf(value).map((file, index) => file.url && isImage(file) ? <img key={index} alt={file.name} title={file.name} src={assetUrl(file.url)} loading="lazy"/> : <span key={index} className="dbFile" title={file.name}><FileIcon size={12}/>{file.name || file.url}</span>)}</span>;
    case 'relation': return <RelationView property={property} ids={list(value)} related={related} openPage={openPage}/>;
    case 'unique_id': return <span className="dbId">{uniqueIdText(property, value)}</span>;
    case 'place': { const place = placeOf(value); return <span className="dbPlace"><MapPin size={12} aria-hidden/>{place.name || place.address || (place.lat !== undefined ? `${place.lat}, ${place.lon}` : '')}</span>; }
    case 'verification': { const state = verificationOf(value); return state.state === 'verified' || state.expired ? <span className="dbVerified" data-expired={state.expired || undefined}><BadgeCheck size={14} aria-hidden/>{state.expired ? 'Expired' : 'Verified'}{state.until && !state.expired ? ` until ${formatDate(state.until)}` : ''}</span> : null; }
    case 'formula': case 'rollup': return <ComputedView property={property} value={value} related={related} openLink={openLink} openPage={openPage}/>;
    default: return plainText(value);
  }
});
/** Formula and rollup results: numbers, dates, styled text, people, pages and lists of them. */
function ComputedView({ property, value, related = [], openLink, openPage }: ValueProps): ReactNode {
  if (typeof value === 'number') return <NumberValue value={value} property={property} format={String(property.aggregation).startsWith('percent') ? 'percent' : undefined}/>;
  if (typeof value === 'boolean') return <input type="checkbox" readOnly tabIndex={-1} checked={value} aria-label={property.name}/>;
  if (isRich(value)) return <RichParts parts={value.rich} openLink={openLink}/>;
  if (isPage(value)) return <PageChip id={value.page} name={value.name} openPage={openPage}/>;
  if (Array.isArray(value)) return <span className="dbTags dbComputedList">{value.map((item, index) => <span key={index}><ComputedView property={shownAs(property, item, related)} value={item} related={related} openLink={openLink} openPage={openPage}/></span>)}</span>;
  if (value && typeof value === 'object') { if ('start' in value) return formatDate(value, property); if ('url' in value) return <ValueView property={{ ...property, type: 'files' }} value={[value]}/>; if ('name' in value) return <Person name={String((value as { name: string }).name)}/>; }
  const shown = shownAs(property, value, related); if (shown.type !== 'formula' && shown.type !== 'rollup' && value != null) return <ValueView property={shown} value={['multi_select', 'relation'].includes(shown.type) ? [value] : value} related={related} openLink={openLink} openPage={openPage}/>;
  return <LinkedText text={plainText(value)} openLink={openLink}/>;
}
/** A rollup shows the options of its target property in their colours. */
function shownAs(property: Property, value: unknown, related: NotesDatabase[]): Property {
  if (property.type !== 'rollup' || typeof value !== 'string') return property; const target = related.find(database => database.properties.some(item => item.id === property.targetProperty))?.properties.find(item => item.id === property.targetProperty);
  return target && ['select', 'status', 'multi_select', 'url', 'email', 'phone', 'relation', 'date'].includes(target.type) ? target : property;
}
const PageChip = ({ id, name, icon, openPage, children }: { id: string; name: string; icon?: string; openPage?: (id: string) => void; children?: ReactNode }) => openPage ? <button type="button" className="dbPageChip" tabIndex={-1} title={`Open ${name || 'Untitled'}`} onClick={event => { event.stopPropagation(); openPage(id); }}>{icon ? <CustomIcon icon={icon} size={13}/> : <FileText size={13} aria-hidden/>}<span>{name || 'Untitled'}</span>{children}</button> : <span className="dbPageChip">{icon ? <CustomIcon icon={icon} size={13}/> : <FileText size={13} aria-hidden/>}<span>{name || 'Untitled'}</span>{children}</span>;
function RelationView({ property, ids, related, openPage }: { property: Property; ids: string[]; related: NotesDatabase[]; openPage?: (id: string) => void }) {
  const target = related.find(database => database.id === property.target);
  return <span className="dbTags">{ids.map(id => { const row = target?.rows.find(row => row.id === id || row.pageId === id), extra = row && target ? (property.shownProperties || []).filter(key => key !== titleOf(target)?.id).map(key => target.properties.find(item => item.id === key)).filter((item): item is Property => Boolean(item) && row.values[item!.id] != null && row.values[item!.id] !== '') : [];
    return <PageChip key={id} id={row?.pageId || id} name={relatedTitle(property.target, id, related)} icon={row?.page?.iconText || row?.page?.icon} openPage={openPage}>{extra.map(item => <small key={item.id} title={item.name}>{valueText(item, row!.values[item.id], related)}</small>)}</PageChip>; })}</span>;
}
