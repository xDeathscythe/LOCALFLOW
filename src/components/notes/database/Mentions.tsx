// Mentions of pages, people and dates inside the text of a cell: typing @ in a text field opens this menu.
import { useEffect, useState } from 'react';
import { AtSign, CalendarDays, FileText } from 'lucide-react';
import type { NoteNode } from '../../../lib/workspace';
import { openPage } from './api';
import { addDays, dateKey, formatDate, readDate, type Person, type RichPart } from './model';
import { Avatar } from './values';
import '../../../styles/database-parity.css';

export type Mention = NonNullable<RichPart['mention']>;
export type MentionChoice = { key: string; label: string; section: string; mention: Mention; text: string };

/** Titles of all pages, read once and again after a change of the tree. */
let pages: { id: string; label: string; kind: string }[] | null = null, loading: Promise<void> | null = null; const listeners = new Set<() => void>();
const flatten = (items: NoteNode[], out: { id: string; label: string; kind: string }[] = []) => { for (const item of items) { if (item.kind !== 'folder' && !item.presentation?.template) out.push({ id: item.id, label: item.label || 'Untitled', kind: item.kind }); if (item.children) flatten(item.children, out); } return out; };
export function loadPages(fresh = false) { if (!fresh && (pages || loading)) return loading || Promise.resolve(); loading = window.localflow.notesList().then(index => { pages = flatten(index.items); loading = null; listeners.forEach(listener => listener()); }, () => { loading = null; }); return loading; }
if (typeof window !== 'undefined' && window.localflow?.onNiwaEvent) window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && event.tree !== false && pages) void loadPages(true); });
export function usePages() { const [, tick] = useState(0); useEffect(() => { const listener = () => tick(value => value + 1); listeners.add(listener); void loadPages(); return () => { listeners.delete(listener); }; }, []); return pages || []; }
export const pageTitle = (id: string) => pages?.find(page => page.id === id)?.label;

/** What the menu offers for the text typed after @. */
export function mentionChoices(query: string, persons: Person[], list: { id: string; label: string }[]): MentionChoice[] {
  const needle = query.trim().toLocaleLowerCase(), match = (text: string) => !needle || text.toLocaleLowerCase().includes(needle);
  const dates: MentionChoice[] = [], typed = needle ? readDate(query.trim()) : undefined;
  for (const [name, offset] of [['Today', 0], ['Tomorrow', 1], ['Yesterday', -1]] as const) if (match(name)) { const day = dateKey(addDays(new Date(), offset)); if (!dates.some(item => item.mention.date === day)) dates.push({ key: `date:${day}`, label: `${name}, ${formatDate({ start: day })}`, section: 'Date', mention: { date: day }, text: `@${formatDate({ start: day })}` }); }
  if (typed?.start && !dates.some(item => item.mention.date === typed.start)) dates.unshift({ key: `date:${typed.start}`, label: formatDate(typed), section: 'Date', mention: { date: typed.start }, text: `@${formatDate(typed)}` });
  const people = persons.filter(person => match(person.name)).slice(0, 5).map(person => ({ key: `person:${person.id || person.name}`, label: person.name, section: 'People', mention: { person: person.name, ...(person.id ? { personId: person.id } : {}) }, text: `@${person.name}` }));
  const found = list.filter(page => match(page.label)).slice(0, 8).map(page => ({ key: `page:${page.id}`, label: page.label, section: 'Pages', mention: { page: page.id }, text: page.label }));
  return [...found, ...people, ...dates];
}

export function MentionMenu({ choices, at, choose, hover }: { choices: MentionChoice[]; at: number; choose: (choice: MentionChoice) => void; hover: (index: number) => void }) {
  if (!choices.length) return <div className="dbMentionMenu" role="listbox" aria-label="Mention"><p className="dbHint">Nothing to mention</p></div>;
  return <div className="dbMentionMenu" role="listbox" aria-label="Mention" onMouseDown={event => event.preventDefault()}>{choices.map((choice, index) => <div key={choice.key}>{choice.section !== choices[index - 1]?.section && <small>{choice.section}</small>}
    <div role="option" aria-selected={index === at} aria-label={choice.label} className="dbMentionOption" onMouseEnter={() => hover(index)} onClick={() => choose(choice)}>{choice.mention.page ? <FileText size={14} aria-hidden/> : choice.mention.person ? <Avatar name={choice.label}/> : <CalendarDays size={14} aria-hidden/>}<span>{choice.label}</span></div></div>)}</div>;
}

/** A mention as shown in a cell, a card or a row page. */
export function MentionChip({ part, open = true }: { part: RichPart; open?: boolean }) {
  usePages(); const mention = part.mention!;
  if (mention.page) { const title = pageTitle(mention.page) || part.text.replace(/^@/, ''); return <a className="dbMention" data-kind="page" href={`localflow-note://${mention.page}`} onClick={event => { event.preventDefault(); event.stopPropagation(); if (open) openPage(mention.page!, event.metaKey || event.ctrlKey ? 'tab' : 'side'); }}><FileText size={12} aria-hidden/>{title}</a>; }
  if (mention.person) return <span className="dbMention" data-kind="person"><AtSign size={11} aria-hidden/>{mention.person}</span>;
  return <span className="dbMention" data-kind="date"><CalendarDays size={11} aria-hidden/>{mention.date ? formatDate({ start: mention.date }) : part.text}</span>;
}
