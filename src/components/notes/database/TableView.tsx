// The table: a grid that works like a spreadsheet, with groups, nested rows, calculations and only the visible rows in the page.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { ChevronDown, ChevronRight, GripVertical, MoreHorizontal, PanelRight, Plus } from 'lucide-react';
import type { DatabaseRow, NotesDatabase, Property } from '../../../lib/database';
import { aggregationLabels, aggregationsFor, aggregationShort, computedTypes, dateValue, editable, isMac, kindOf, list, modKey, htmlTable, parseTable, parseText, plainText, titleOf, valueText, writeHtmlTable, writeTable } from './model';
import { openLink, openPage, toast } from './api';
import { addressOf, useFieldDraft } from './fieldDraft';
import { onFlush } from '../../../lib/pending-edits';
import { CommentMark } from './RowComments';
import { calculationText, colorOf, contextOf, groupValue } from './engine';
import { side, startDrag, reorder } from './drag';
import { fromInput, inputText, ValueEditor, type Move } from './editors';
import { anchorAt, anchorOf, Menu, type Anchor } from './ui';
import { PropertyIcon, RowIcon, Tag, ValueView } from './values';
import { useDb, type LoadedApi, type RowGroup } from './useDatabase';
import { useVirtual } from './useVirtual';
import { useMenus } from './menus';

type Item = { key: string } & ({ kind: 'row'; row: DatabaseRow; group?: string; subgroup?: string; level: number; branch: boolean } | { kind: 'group'; group: RowGroup; parent?: string; level: number } | { kind: 'new'; group?: string; subgroup?: string; parentRow?: string; level: number } | { kind: 'more'; group?: string; left: number } | { kind: 'calc'; group: RowGroup });
type RowItem = Extract<Item, { kind: 'row' }>;
type Cell = { key: string; property: string };
/** number: the column holds numbers, also those a formula or rollup gives; they line up on the right. */
type Column = { property: Property; width: number; frozen?: number; number?: boolean };
/** Rich values of the last copy, so that a paste inside LocalFlow keeps options, dates and links. */
let copied: { text: string; cells: { property: Property; value: unknown }[][] } | null = null;
/** Keys typed while a new row is still being made: its name, then maybe Enter, Tab or Escape and what follows. */
type Carry = { text: string; /** The row is there and only waits to be drawn. */ arrived?: boolean; then?: { key: 'Enter' | 'Tab' | 'Escape'; rest: Carry } };
const GUTTER = 58, heights = { small: 30, medium: 34, large: 56 };

export function TableView({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const db = useDb(), { view, database, groups, properties, rows, nested, expanded } = db, menus = useMenus();
  const grid = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);
  const [resizing, setResizing] = useState<Record<string, number>>({}), [anchorCell, setAnchorCell] = useState<Cell | null>(null), [active, setActive] = useState<Cell | null>(null), [typing, setTyping] = useState<string | null>(null), [editor, setEditor] = useState<{ cell: Cell; anchor: Anchor; initial?: string } | null>(null);
  const [drop, setDrop] = useState<{ key: string; place: 'before' | 'after' | 'inside' } | null>(null), [columnDrop, setColumnDrop] = useState<{ id: string; after: boolean } | null>(null), [fill, setFill] = useState<string | null>(null), [calc, setCalc] = useState<{ property: Property; anchor: Anchor } | null>(null);
  const width = (property: Property) => resizing[property.id] ?? view.widths?.[property.id] ?? (property.type === 'title' ? 280 : property.type === 'checkbox' ? 100 : 180);
  // Which columns hold numbers, as a key that stays the same between loads, so that rows are not drawn again for nothing.
  const numberColumns = properties.filter(property => property.type !== 'unique_id' && kindOf(property, db.results) === 'number').map(property => property.id).join(' ');
  const columns = useMemo<Column[]>(() => { const until = view.frozen ? properties.findIndex(property => property.id === view.frozen) : -1; let left = GUTTER; return properties.map((property, index) => { const column = { property, width: width(property), ...(index <= until ? { frozen: left } : {}), ...(numberColumns.split(' ').includes(property.id) ? { number: true } : {}) }; left += column.width; return column; }); }, [properties, view.widths, view.frozen, resizing, numberColumns]);
  const total = GUTTER + columns.reduce((sum, column) => sum + column.width, 0) + 40, display = database.subitems ? view.subitems?.display || 'nested' : 'flat', arrowAt = view.subitems?.column && properties.some(property => property.id === view.subitems!.column) ? view.subitems.column : titleOf(database).id;
  const collapsed = view.group?.collapsed || [];

  const items = useMemo<Item[]>(() => {
    const result: Item[] = [];
    const branch = (row: DatabaseRow, level: number, group?: string, subgroup?: string) => { const open = display !== 'flat' && expanded.includes(row.id) && level < 12; result.push({ kind: 'row', key: `${group ?? ''}|${subgroup ?? ''}|${row.id}${level ? `|${level}` : ''}`, row, group, subgroup, level, branch: display !== 'flat' }); if (open) { for (const child of nested[row.id] || []) branch(child, level + 1, group, subgroup); result.push({ kind: 'new', key: `new|${group ?? ''}|${subgroup ?? ''}|${row.id}`, group, subgroup, parentRow: row.id, level: level + 1 }); } };
    if (!groups) { for (const row of rows) branch(row, 0); if (rows.length < db.total) result.push({ kind: 'more', key: 'more', left: db.total - rows.length }); result.push({ kind: 'new', key: 'new', level: 0 }); return result; }
    for (const group of groups) {
      if (group.hidden) continue; result.push({ kind: 'group', key: `group|${group.key}`, group, level: 0 }); if (collapsed.includes(group.key)) continue;
      if (group.subgroups?.length) for (const sub of group.subgroups) { if (sub.hidden) continue; const key = `${group.key}\u0000${sub.key}`; result.push({ kind: 'group', key: `group|${key}`, group: sub, parent: group.key, level: 1 }); if (collapsed.includes(key)) continue; for (const row of sub.rows) branch(row, 0, group.key, sub.key); result.push({ kind: 'new', key: `new|${key}`, group: group.key, subgroup: sub.key, level: 0 }); }
      else { for (const row of group.rows) branch(row, 0, group.key); }
      const count = group.rows.length; if (count < group.count) result.push({ kind: 'more', key: `more|${group.key}`, group: group.key, left: group.count - count });
      if (!group.subgroups?.length) result.push({ kind: 'new', key: `new|${group.key}`, group: group.key, level: 0 });
      if (Object.values(view.calculations || {}).some(value => value !== 'none')) result.push({ kind: 'calc', key: `calc|${group.key}`, group });
    }
    return result;
  }, [groups, rows, nested, expanded, collapsed.join('\u0001'), display, db.total, view.calculations]);
  const rowItems = useMemo(() => items.filter((item): item is RowItem => item.kind === 'row'), [items]), position = useMemo(() => new Map(rowItems.map((item, index) => [item.key, index])), [rowItems]), itemAt = useMemo(() => new Map(items.map((item, index) => [item.key, index])), [items]);
  const keys = useMemo(() => items.map(item => item.key), [items]), rowHeight = heights[view.rowHeight || 'medium'], estimate = useCallback((index: number) => items[index].kind === 'group' ? 38 : items[index].kind === 'row' ? rowHeight : 32, [items, rowHeight]);
  const virtual = useVirtual({ keys, estimate, scroller, list: body });
  useEffect(() => { db.setOrder(rowItems.map(item => item.row)); }, [rowItems]);

  const columnIndex = (id?: string) => columns.findIndex(column => column.property.id === id), range = useMemo(() => {
    if (!active) return null; const start = anchorCell || active, r = [position.get(start.key) ?? -1, position.get(active.key) ?? -1], c = [columnIndex(start.property), columnIndex(active.property)]; if (r[1] < 0 || c[1] < 0) return null; if (r[0] < 0) r[0] = r[1]; if (c[0] < 0) c[0] = c[1];
    return { top: Math.min(...r), bottom: Math.max(...r), left: Math.min(...c), right: Math.max(...c) };
  }, [active, anchorCell, position, columns]);
  const cellElement = (cell: Cell | null) => cell && grid.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(cell.key)}"] [data-property="${CSS.escape(cell.property)}"]`);
  const ours = useRef(false), focusInput = () => { ours.current = true; input.current?.focus({ preventScroll: true }); ours.current = false; };
  const show = (cell: Cell) => { const index = itemAt.get(cell.key); if (index !== undefined) virtual.scrollTo(index, 36, 40); const column = columns[columnIndex(cell.property)], area = scroller.current; if (!area || !column) return; const frozen = columns.filter(value => value.frozen !== undefined).reduce((sum, value) => sum + value.width, GUTTER); if (column.frozen !== undefined) return; const left = GUTTER + columns.slice(0, columnIndex(cell.property)).reduce((sum, value) => sum + value.width, 0); if (left - frozen < area.scrollLeft) area.scrollLeft = left - frozen; else if (left + column.width > area.scrollLeft + area.clientWidth - 30) area.scrollLeft = left + column.width - area.clientWidth + 30; };
  const select = (cell: Cell | null, extend = false) => { setActive(cell); if (!extend) setAnchorCell(cell); if (cell) { show(cell); focusInput(); } };
  const itemOf = (cell: Cell | null) => cell ? rowItems[position.get(cell.key) ?? -1] : undefined, propertyOf = (cell: Cell | null) => columns[columnIndex(cell?.property)]?.property;
  // The hidden field sits over the active cell: typing, copying and input methods work as in any text field.
  useLayoutEffect(() => { const field = input.current, element = cellElement(active); if (!field || !element || !grid.current) return; const box = element.getBoundingClientRect(), base = grid.current.getBoundingClientRect(); field.style.left = `${box.left - base.left}px`; field.style.top = `${box.top - base.top}px`; field.style.width = `${box.width}px`; field.style.minHeight = `${box.height}px`; if (typing !== null) { field.style.height = 'auto'; field.style.height = `${Math.max(box.height, field.scrollHeight)}px`; } else field.style.height = `${box.height}px`; });

  const journal = useFieldDraft(), pendingName = useFieldDraft();
  const typeIn = (cell: Cell, text: string) => {
    const item = itemOf(cell), property = propertyOf(cell);
    if (!item || !property) return;
    const next = fromInput(property, text), invalid = property.type === 'number' && next === null && text.trim();
    journal.keep(property.name, item.row.values[property.id], invalid ? text : next,
      invalid ? undefined : addressOf({ id: database.id, rowId: item.row.id }, property));
    setTyping(text);
  };
  const inline = (property: Property) => ['title', 'number', 'url', 'email', 'phone'].includes(property.type);
  const openEditor = (cell: Cell, initial?: string) => {
    const item = itemOf(cell), property = propertyOf(cell), element = cellElement(cell); if (!item || !property) return;
    if (property.type === 'button') { db.runButton(item.row, property); return; } if (property.type === 'checkbox') { toggle(item.row, property); return; } if (!editable(property)) { if (computedTypes.includes(property.type) && initial === undefined) menus.explain(property); return; }
    if (inline(property)) { if (initial !== undefined) typeIn(cell, initial); else setTyping(inputText(property, item.row.values[property.id])); setTimeout(() => { const field = input.current; if (field) { focusInput(); if (initial === undefined) field.setSelectionRange(field.value.length, field.value.length); } }, 0); return; }
    if (element) setEditor({ cell, anchor: anchorOf(element), initial });
  };
  const change = (row: DatabaseRow, property: Property, value: unknown) => void db.edit([{ rowId: row.id, values: { [property.id]: value } }], `Edit ${property.name}`);
  const toggle = (row: DatabaseRow, property: Property) => change(row, property, !row.values[property.id]);
  const commit = () => { const item = itemOf(active), property = propertyOf(active); if (typing === null || !item || !property) return true; const next = fromInput(property, typing), before = item.row.values[property.id]; if (property.type === 'number' && next === null && typing.trim()) { toast('That is not a number.', true); return false; } if (JSON.stringify(next) !== JSON.stringify(before ?? (property.type === 'number' ? null : '')) && !(property.type === 'title' && !next && before === 'Untitled')) change(item.row, property, next); journal.saved(); setTyping(null); return true; };
  const step = (rowStep: number, columnStep: number, extend = false, jump = false) => {
    if (!active) { if (rowItems[0] && columns[0]) select({ key: rowItems[0].key, property: columns[0].property.id }); return; }
    let r = position.get(active.key) ?? 0, c = columnIndex(active.property); r = Math.max(0, Math.min(rowItems.length - 1, jump && rowStep ? rowStep > 0 ? rowItems.length - 1 : 0 : r + rowStep)); c = Math.max(0, Math.min(columns.length - 1, jump && columnStep ? columnStep > 0 ? columns.length - 1 : 0 : c + columnStep));
    if (rowItems[r] && columns[c]) select({ key: rowItems[r].key, property: columns[c].property.id }, extend);
  };
  const tab = (back: boolean) => { if (!active) return; const c = columnIndex(active.property); if (!back && c === columns.length - 1) { const next = rowItems[(position.get(active.key) ?? 0) + 1]; if (next) select({ key: next.key, property: columns[0].property.id }); } else if (back && !c) { const next = rowItems[(position.get(active.key) ?? 0) - 1]; if (next) select({ key: next.key, property: columns.at(-1)!.property.id }); } else step(0, back ? -1 : 1); };
  const finish = (move: Move) => { setEditor(null); if (move === 'down') step(1, 0); else if (move === 'left' || move === 'right') tab(move === 'left'); focusInput(); };
  const selection = () => { if (!range) return null; return { rows: rowItems.slice(range.top, range.bottom + 1), columns: columns.slice(range.left, range.right + 1) }; };
  const clear = () => { const picked = selection(); if (!picked) return; const targets = picked.columns.filter(column => editable(column.property)); if (!targets.length) return; const values = Object.fromEntries(targets.map(({ property }) => [property.id, property.type === 'checkbox' ? false : ['multi_select', 'relation', 'person', 'files'].includes(property.type) ? [] : ['title', 'text', 'url', 'email', 'phone'].includes(property.type) ? '' : null])); void db.edit(unique(picked.rows).map(row => ({ rowId: row.id, values })), 'Clear cells'); };
  const copy = () => { const picked = selection(); if (!picked) return ''; const cells = picked.rows.map(item => picked.columns.map(({ property }) => ({ property, value: item.row.values[property.id] }))), text = writeTable(cells.map(line => line.map(cell => copyText(cell.property, cell.value, db.related)))); copied = { text, cells }; return text; };
  const put = (data: DataTransfer) => { const text = copy(); data.setData('text/plain', text); if (text) data.setData('text/html', writeHtmlTable(parseTable(text))); };
  const paste = async (text: string) => {
    const picked = selection(); if (!picked || !range) return; const rich = copied?.text === text.replace(/\r\n/g, '\n') ? copied.cells : null, table = rich ? rich.map(line => line.map(cell => copyText(cell.property, cell.value, db.related))) : parseTable(text), single = table.length === 1 && table[0].length === 1;
    const down = single || table.length === 1 ? Math.max(table.length, picked.rows.length) : table.length, across = single ? picked.columns.length : table[0].length, targets = columns.slice(range.left, range.left + across), changes = new Map<string, Record<string, unknown>>(), wanted = new Map<string, Set<string>>(), extra: Record<string, unknown>[] = []; let skipped = 0;
    for (let r = 0; r < down; r++) { const item = rowItems[range.top + r], values: Record<string, unknown> = {}; for (let c = 0; c < targets.length; c++) { const { property } = targets[c]; if (!editable(property)) continue; const source = rich?.[r % table.length]?.[single ? 0 : c], raw = table[r % table.length][single ? 0 : c] ?? ''; const value = source && source.property.type === property.type && (property.type !== 'relation' || source.property.target === property.target) ? source.value ?? null : parseText(property, raw, db.related); if (value === undefined) { skipped++; continue; } values[property.id] = value; if (['select', 'status', 'multi_select'].includes(property.type)) for (const name of list(value)) if (!property.options?.some(option => option.name === name)) (wanted.get(property.id) || wanted.set(property.id, new Set()).get(property.id)!).add(name); } if (item) changes.set(item.row.id, values); else extra.push(values); }
    // What goes into rows and the rows added below are one step to undo.
    await db.paste(async parts => { if (wanted.size) await parts.addOptions(wanted); if (changes.size) void parts.edit([...changes].map(([rowId, values]) => ({ rowId, values })), 'Paste'); if (extra.length) await parts.addRows(extra, { group: rowItems.at(-1)?.group }); });
    if (skipped) toast(`${skipped} ${skipped === 1 ? 'value does' : 'values do'} not fit their column and ${skipped === 1 ? 'was' : 'were'} skipped.`);
  };
  /** Copies the first row or column of the selection over the rest of it. */
  const fillRange = (direction: 'down' | 'right', bottom = range?.bottom) => {
    const picked = selection(); if (!picked || !range) return; const changes = new Map<string, Record<string, unknown>>(), one = range.top === (bottom ?? range.bottom) && direction === 'down' ? Math.max(0, range.top - 1) : range.top;
    if (direction === 'down') { const lines = picked.rows.length > 1 && bottom !== range.bottom ? picked.rows : [rowItems[one]]; for (let r = (bottom !== range.bottom ? range.bottom : one) + 1; r <= (bottom ?? range.bottom); r++) { const from = lines[(r - range.bottom - 1 + lines.length * 1000) % lines.length].row; changes.set(rowItems[r].row.id, Object.fromEntries(picked.columns.filter(column => editable(column.property)).map(({ property }) => [property.id, from.values[property.id] ?? null]))); } }
    else { const first = range.left === range.right ? columns[range.left - 1] : columns[range.left]; if (!first) return; for (const item of picked.rows) { const values: Record<string, unknown> = {}; for (const { property } of range.left === range.right ? picked.columns : picked.columns.slice(1)) if (editable(property)) { const value = property.type === first.property.type ? item.row.values[first.property.id] ?? null : parseText(property, valueText(first.property, item.row.values[first.property.id], db.related), db.related); if (value !== undefined) values[property.id] = value; } if (Object.keys(values).length) changes.set(item.row.id, values); } }
    if (changes.size) void db.edit([...changes].map(([rowId, values]) => ({ rowId, values })), 'Fill cells');
  };

  // A new row starts with its name being written.
  useEffect(() => {
    if (!db.fresh) return; const item = rowItems.find(item => item.row.id === db.fresh); if (!item) return; const title = titleOf(database), cell = { key: item.key, property: title.id }, pending = carry.current, name = valueOfRow(item.row, properties) + (pending?.text ?? '');
    carry.current = null; db.setFresh(null); select(cell); setTimeout(focusInput, 0);
    // Enter, Tab or Escape pressed before the row was there are carried out now, in the order they came.
    if (pending?.then) { freshRow.current = null; const { key, rest } = pending.then; if (name.trim()) change(item.row, title, fromInput(title, name));
      pendingName.saved();
      if (key === 'Escape') { if (!name.trim() && !valueOfRow(item.row, properties)) void db.removeRows([item.row.id], true); return; }
       if (key === 'Enter' && name.trim()) addFresh({ group: item.group, subgroup: item.subgroup, afterId: item.row.id, parentRow: item.level ? list(item.row.values[database.subitems?.parent || ''])[0] : undefined }, rest); else if (key === 'Enter') step(1, 0); else afterTab(item, rest); return; }
    if (pending?.text) { typeIn(cell, name); pendingName.cancel(); } else setTyping(name); freshRow.current = item.row.id;
  }, [db.fresh, rowItems]);
  const freshRow = useRef<string | null>(null);
  /** Keys typed after Tab while the new row was still being made are carried out as they would have been: more Tabs move on,
   *  text fills the cell, and Enter or Tab after it keep it; a cell with a picker opens with the text. */
  const afterTab = (item: RowItem, rest: Carry) => {
    let column = Math.min(1, columns.length - 1), next: Carry = rest;
    while (!next.text && next.then?.key === 'Tab') { column = Math.min(column + 1, columns.length - 1); next = next.then.rest; }
    const cell = { key: item.key, property: columns[column].property.id }, property = columns[column].property; select(cell);
    let text = next.text, then = next.then; if (!text && then?.key === 'Enter') { text = then.rest.text; then = then.rest.then; if (!text) { setTimeout(() => openEditorRef.current(cell), 0); return; } }
    if (!text) return;
    if (inline(property) && editable(property) && (then?.key === 'Enter' || then?.key === 'Tab')) { const value = fromInput(property, text); if (property.type !== 'number' || value !== null) change(item.row, property, value); if (then.key === 'Tab') select({ key: item.key, property: columns[Math.min(column + 1, columns.length - 1)].property.id }); return; }
    setTimeout(() => openEditorRef.current(cell, text), 0);
  };
  // A cell still being typed is kept when the window closes or the app quits.
  const commitRef = useRef(commit); commitRef.current = commit; useEffect(() => onFlush(() => { commitRef.current(); }), []);
  /** What is typed after Enter while the next row is still being made: it becomes the start of its name. */
  const carry = useRef<Carry | null>(null), carryTail = () => { let tail = carry.current!; while (tail.then) tail = tail.then.rest; return tail; };
  const keepCarry = () => {
    const fields = [];
    for (let part = carry.current; part; part = part.then?.rest || null) fields.push(part.text);
    pendingName.keep('New row', '', fields.join('\t'));
  };
  const addFresh = (options: Parameters<typeof db.addRow>[0], start: Carry = { text: '' }) => {
    const waiting = carry.current = start; freshRow.current = null;
    focusInput();
    if (start.text) keepCarry();
    const cancelled = () => waiting.then?.key === 'Escape' && !waiting.text.trim();
    void db.addRow({ ...options, edit: false, cancelled }).then(made => {
      if (carry.current !== waiting) return;
      if (made?.rowId) { waiting.arrived = true; db.setFresh(made.rowId); }
      else {
        carry.current = null;
        if (cancelled()) pendingName.cancel();
      }
    });
  };
  const freshRef = useRef(addFresh); freshRef.current = addFresh;
  useEffect(() => { const element = grid.current; if (!element) return; const asked = (event: Event) => { event.preventDefault(); freshRef.current({}); }; element.addEventListener('localflow-table-new-row', asked); return () => element.removeEventListener('localflow-table-new-row', asked); }, []);
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return; const mod = modKey(event), key = event.key, handled = () => { event.preventDefault(); event.stopPropagation(); };
    if (typing !== null) {
      event.stopPropagation(); const item = itemOf(active);
      if (key === 'Escape') {
        // Escape gives up a change to a cell, but the name typed into a new row is kept: only an empty new row goes.
        handled(); const fresh = item && freshRow.current === item.row.id; freshRow.current = null;
        if (fresh && typing.trim()) { commit(); return; } journal.cancel(); setTyping(null); if (fresh && item && !valueOfRow(item.row, properties)) void db.removeRows([item.row.id], true);
      }
      else if (key === 'Enter' && !event.shiftKey) { handled(); const fresh = item && freshRow.current === item.row.id; if (!commit()) return; if (fresh && item && typing.trim()) addFresh({ group: item.group, subgroup: item.subgroup, afterId: item.row.id, parentRow: item.level ? list(item.row.values[database.subitems?.parent || ''])[0] : undefined }); else { freshRow.current = null; step(1, 0); } }
      else if (key === 'Tab') { handled(); freshRow.current = null; if (commit()) tab(event.shiftKey); }
      return;
    }
    if (carry.current !== null) {
      const tail = carryTail();
      if (key === 'Backspace') { handled(); tail.text = tail.text.slice(0, -1); keepCarry(); }
      else if ((key === 'Enter' || key === 'Tab' || key === 'Escape') && !mod) {
        handled(); tail.then = { key, rest: { text: '' } };
        // The request still owns this buffer, but the cancelled row no longer
        // owns the keyboard while we wait for the host to remove it.
        if (key === 'Escape' && tail === carry.current && !tail.text.trim() && !tail.arrived && !view.defaultTemplate && !database.defaultTemplate) {
          carry.current = null;
          pendingName.cancel();
        }
      } else if (key.length > 1 || mod) handled();
      return;
    }
    if (mod && key.toLowerCase() === 'z') { handled(); void (event.shiftKey ? db.redo() : db.undo()); return; } if (mod && !isMac && key.toLowerCase() === 'y') { handled(); void db.redo(); return; }
    if (key === 'Escape' && freshRow.current) {
      // The new row has just been drawn and its name is about to be typed: Escape still takes it back while it is empty.
      const item = rowItems.find(item => item.row.id === freshRow.current); freshRow.current = null;
      if (item && !valueOfRow(item.row, properties)) { handled(); setTyping(null); void db.removeRows([item.row.id], true); return; }
    }
    if (!active) { if (key.startsWith('Arrow') || key === 'Tab' || key === 'Home') { handled(); step(0, 0); } return; } const item = itemOf(active), property = propertyOf(active);
    if (key.startsWith('Arrow')) { handled(); if (event.altKey && item && (key === 'ArrowUp' || key === 'ArrowDown')) { const other = rowItems[(position.get(active.key) ?? 0) + (key === 'ArrowUp' ? -1 : 1)]; if (other) placeRow(item, other, key === 'ArrowUp' ? 'before' : 'after'); return; } step(key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0, key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0, event.shiftKey, mod); }
    else if (key === 'Home' || key === 'End') { handled(); step(mod ? key === 'Home' ? -1 : 1 : 0, key === 'Home' ? -1 : 1, event.shiftKey, true); }
    else if (key === 'PageDown' || key === 'PageUp') { handled(); step(key === 'PageDown' ? 15 : -15, 0, event.shiftKey); }
    else if (key === 'Tab') { handled(); tab(event.shiftKey); }
    else if (key === 'Enter') { handled(); if (mod && item) db.openRow(item.row); else if (event.shiftKey && item) void db.addRow({ group: item.group, subgroup: item.subgroup, afterId: item.row.id }); else openEditor(active); }
    else if (key === 'F2') { handled(); openEditor(active); }
    else if (key === 'Escape') { handled(); if (range && (range.top !== range.bottom || range.left !== range.right)) setAnchorCell(active); else { select(null); db.setChecked([]); } }
    else if (key === 'Backspace' || key === 'Delete') { handled(); clear(); }
    else if (key === ' ' && item && property) { handled(); if (property.type === 'checkbox') toggle(item.row, property); else db.openRow(item.row); }
    else if (mod && key.toLowerCase() === 'c') { handled(); void window.localflow.copyText(copy()); }
    else if (mod && key.toLowerCase() === 'x') { handled(); void window.localflow.copyText(copy()); clear(); }
    else if (mod && key.toLowerCase() === 'd') { handled(); fillRange('down'); } else if (mod && key.toLowerCase() === 'r') { handled(); fillRange('right'); }
    else if (mod && key.toLowerCase() === 'a') { handled(); if (rowItems.length) { setAnchorCell({ key: rowItems[0].key, property: columns[0].property.id }); setActive({ key: rowItems.at(-1)!.key, property: columns.at(-1)!.property.id }); } }
    else if (mod && event.altKey && event.code === 'KeyT') { handled(); db.toggleGroups(); }
    else if (!mod && !event.altKey && key.length === 1 && property && !inline(property)) { handled(); openEditor(active, key); }
  };
  const outside = (event: ReactPointerEvent) => { if (event.target === grid.current) select(null); };
  const down = (event: ReactPointerEvent, item: RowItem, property: Property) => {
    if (event.button !== 0) return; const target = event.target as Element; if (target.closest('button,a')) return; if (target.closest('input[type=checkbox]') && !event.shiftKey) { setActive({ key: item.key, property: property.id }); setAnchorCell({ key: item.key, property: property.id }); return; }
    event.preventDefault(); if (typing !== null && !commit()) return; const cell = { key: item.key, property: property.id }, extend = event.shiftKey && active; let moved = false; if (extend) { select(cell, true); return; } select(cell);
    startDrag(event, { cursor: 'cell', scroll: scroller.current, move: point => { const over = point.over?.closest<HTMLElement>('[data-property]'), row = over?.closest<HTMLElement>('[data-key]'); if (!over || !row || !grid.current?.contains(over) || !position.has(row.dataset.key!)) return; moved = true; setActive({ key: row.dataset.key!, property: over.dataset.property! }); }, end: () => { focusInput(); if (!moved) openEditorRef.current(cell); } });
  };
  const openEditorRef = useRef(openEditor); openEditorRef.current = openEditor;
  const startFill = (event: ReactPointerEvent) => { event.preventDefault(); event.stopPropagation(); if (!range) return; let bottom = range.bottom; startDrag(event, { cursor: 'crosshair', scroll: scroller.current, move: point => { const key = point.over?.closest<HTMLElement>('[data-key]')?.dataset.key, at = key ? position.get(key) : undefined; if (at !== undefined && at >= range.bottom) { bottom = at; setFill(rowItems[at].key); } }, end: () => setFill(null), drop: () => { if (bottom > range.bottom) { fillRange('down', bottom); setActive({ key: rowItems[bottom].key, property: active!.property }); } focusInput(); } }); };

  /** Moves a row by hand: another place, another group, or below another row. */
  const placeRow = (item: RowItem, target: RowItem, place: 'before' | 'after' | 'inside') => {
    if (item.row.id === target.row.id) return; const values: Record<string, unknown> = {}, grouping = db.grouping, property = grouping && database.properties.find(value => value.id === grouping.property), sub = view.subgroup && database.properties.find(value => value.id === view.subgroup!.property);
    if (property && target.group !== undefined && target.group !== item.group) { const value = groupValue(property, grouping!, target.group, item.group, item.row.values[property.id]); if (value === undefined) { toast(`Rows cannot be moved between groups of ${property.name}.`); return; } values[property.id] = value; }
    if (sub && target.subgroup !== undefined && target.subgroup !== item.subgroup) { const value = groupValue(sub, view.subgroup!, target.subgroup, item.subgroup, item.row.values[sub.id]); if (value !== undefined) values[sub.id] = value; }
    const parent = database.subitems?.parent; if (parent && display === 'nested') { const next = place === 'inside' ? [target.row.pageId || target.row.id] : list(target.row.values[parent]); if (JSON.stringify(next) !== JSON.stringify(list(item.row.values[parent]))) { if (inFamily(item.row, target.row, parent, rowItems)) { toast('A row cannot go below its own sub-item.'); return; } values[parent] = next; } if (place === 'inside') db.setExpanded([...new Set([...expanded, target.row.id])]); }
    const sorted = Boolean(view.sorts?.length); if (sorted && !Object.keys(values).length) { toast('This view is sorted. Remove the sort to order rows by hand.', false, { label: 'Remove sort', run: () => db.setDraft({ sorts: [] }) }); return; }
    db.placeRow(item.row.id, sorted || place === 'inside' ? null : place === 'before' ? { beforeId: target.row.id } : { afterId: target.row.id }, values);
  };
  const dragRow = (event: ReactPointerEvent, item: RowItem) => {
    const target = (point: { x: number; y: number; over: Element | null }) => { const element = point.over?.closest<HTMLElement>('[data-key]'), at = element && grid.current?.contains(element) ? position.get(element.dataset.key!) : undefined; if (at === undefined) return null; const box = element!.getBoundingClientRect(), share = (point.y - box.top) / box.height, nest = Boolean(database.subitems) && display === 'nested'; return { key: element!.dataset.key!, place: nest && share > .28 && share < .72 ? 'inside' as const : share > .5 ? 'after' as const : 'before' as const }; };
    startDrag(event, { ghost: () => plainText(item.row.values[titleOf(database).id]) || 'Untitled', scroll: scroller.current, move: point => setDrop(target(point)), end: () => setDrop(null), drop: point => { const to = target(point); if (to) { const other = rowItems[position.get(to.key)!]; placeRow(item, other, to.place); } } });
  };
  const dragColumn = (event: ReactPointerEvent, property: Property) => { const target = (point: { x: number; y: number; over: Element | null }) => { const head = point.over?.closest<HTMLElement>('[data-column]'); return head && grid.current?.contains(head) ? { id: head.dataset.column!, after: side(head, point, 'x') } : null; };
    startDrag(event, { ghost: () => property.name, scroll: scroller.current, move: point => setColumnDrop(target(point)), end: () => setColumnDrop(null), drop: point => { const to = target(point); if (to) { const order = db.all.map(value => value.id); void db.saveView({ order: reorder(order, order.indexOf(property.id), order.indexOf(to.id), to.after) }, undefined, 'Move column'); } } }); };
  const resize = (event: ReactPointerEvent, property: Property) => { event.preventDefault(); event.stopPropagation(); const start = width(property); let next = start; startDrag(event, { threshold: 1, cursor: 'col-resize', move: point => { next = Math.round(Math.max(80, Math.min(800, start + point.dx))); setResizing({ [property.id]: next }); }, end: () => setTimeout(() => setResizing({}), 0), drop: () => void db.saveView(view => ({ widths: { ...view.widths, [property.id]: next } })) }); };
  const fit = (property: Property) => { const canvas = document.createElement('canvas').getContext('2d')!; canvas.font = getComputedStyle(grid.current!).font; const widest = Math.max(canvas.measureText(property.name).width + 46, ...rowItems.slice(0, 2000).map(({ row }) => { const text = valueText(property, row.values[property.id], db.related); return canvas.measureText(text.length > 200 ? text.slice(0, 200) : text).width + (property.type === 'title' ? 70 : ['select', 'status', 'multi_select', 'relation', 'person'].includes(property.type) ? 24 + 22 * Math.max(1, list(row.values[property.id]).length) : 24); })); void db.saveView(view => ({ widths: { ...view.widths, [property.id]: Math.round(Math.max(80, Math.min(800, widest))) } })); };

  const context = useMemo(() => contextOf(database, db.pageId, db.me), [database.properties, db.pageId]);
  const handlers = useRef<Handlers>(null as never); handlers.current = { down, toggle, dragRow, startFill, menu: (row, x, y) => menus.row(row, anchorAt(x, y)), open: (row, event) => db.openRow(row, event.metaKey || event.ctrlKey ? 'tab' : undefined), expand: row => db.setExpanded(expanded.includes(row.id) ? expanded.filter(id => id !== row.id) : [...expanded, row.id]), check: (row, extend) => { const ids = rowItems.map(item => item.row.id), last = db.checked.at(-1), from = last ? ids.indexOf(last) : -1, to = ids.indexOf(row.id); if (extend && from >= 0) db.setChecked([...new Set([...db.checked, ...ids.slice(Math.min(from, to), Math.max(from, to) + 1)])]); else db.setChecked(db.checked.includes(row.id) ? db.checked.filter(id => id !== row.id) : [...db.checked, row.id]); }, run: (row, property) => db.runButton(row, property) };
  const fillEnd = fill ? position.get(fill) ?? -1 : -1, shown = items.slice(virtual.start, virtual.end), template = `${GUTTER}px ${columns.map(column => `${column.width}px`).join(' ')} 40px`, wraps = view.wrap || Object.values(view.wrapped || {}).some(Boolean);
  const numbers = useMemo(() => view.rowNumbers ? new Map(rowItems.map((item, index) => [item.key, index + 1])) : null, [rowItems, view.rowNumbers]);
  return <div ref={grid} className="notesDatabaseTable dbGrid" role="grid" aria-label={`${view.name} table`} aria-rowcount={db.total + 1} aria-colcount={columns.length} aria-multiselectable data-lines={view.verticalLines === false ? undefined : ''} data-wrap={wraps || undefined} data-height={view.rowHeight || 'medium'} style={{ width: total, '--dbColumns': template } as CSSProperties} onPointerDown={outside}>
    <div className="dbGridHead" role="row"><div className="dbGutter" role="presentation"><input type="checkbox" aria-label="Select all rows" checked={db.checked.length > 0 && db.checked.length >= rows.length} ref={element => { if (element) element.indeterminate = db.checked.length > 0 && db.checked.length < rows.length; }} onChange={event => db.setChecked(event.target.checked ? [...new Set(rowItems.map(item => item.row.id))] : [])}/></div>
      {columns.map(({ property, frozen }, index) => <div key={property.id} role="columnheader" aria-sort={view.sorts?.[0]?.property === property.id ? view.sorts[0].direction === 'asc' ? 'ascending' : 'descending' : undefined} data-column={property.id} data-drop={columnDrop?.id === property.id ? columnDrop.after ? 'after' : 'before' : undefined} className={frozen !== undefined ? 'dbFrozen' : undefined} data-last={frozen !== undefined && columns[index + 1]?.frozen === undefined || undefined} style={frozen !== undefined ? { left: frozen } : undefined} onContextMenu={event => { event.preventDefault(); menus.property(property, anchorAt(event.clientX, event.clientY)); }}>
        <button type="button" aria-label={`Property menu: ${property.name}`} title={property.description || property.name} onPointerDown={event => { if (!db.locked) dragColumn(event, property); }} onClick={event => menus.property(property, anchorOf(event))}><PropertyIcon property={property}/><span>{property.name}</span></button>
        {!db.locked && <span className="dbResize" role="separator" aria-label={`Resize ${property.name}`} aria-orientation="vertical" aria-valuenow={width(property)} aria-valuemin={80} aria-valuemax={800} tabIndex={0} title="Drag to resize, double-click to fit" onPointerDown={event => resize(event, property)} onDoubleClick={() => fit(property)} onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); void db.saveView(view => ({ widths: { ...view.widths, [property.id]: Math.max(80, Math.min(800, width(property) + (event.key === 'ArrowRight' ? 20 : -20))) } })); } else if (event.key === 'Enter') fit(property); }}/>}
      </div>)}
      <div role="presentation">{!db.locked && <button type="button" aria-label="Add property" title="Add property" onClick={event => menus.addProperty(anchorOf(event))}><Plus size={15}/></button>}</div></div>
    <div ref={body} className="dbGridBody" role="presentation"><div style={{ height: virtual.top }}/>
      {shown.map(item => { switch (item.kind) {
        case 'row': { const index = position.get(item.key)!, inRange = range && index >= range.top && index <= range.bottom, cover = !inRange && fillEnd >= 0 && range && index > range.bottom && index <= fillEnd; return <GridRow key={item.key} item={item} columns={columns} measure={virtual.measure} open={expanded.includes(item.row.id)} arrowAt={arrowAt} arrow={item.branch && display === 'nested'} count={display === 'parents'} from={inRange || cover ? range!.left : -1} to={inRange || cover ? range!.right : -1} filling={Boolean(cover)} first={index === range?.top} last={index === range?.bottom} active={active?.key === item.key ? active.property : undefined} checked={db.checked.includes(item.row.id)} drop={drop?.key === item.key ? drop.place : undefined} number={numbers?.get(item.key)} color={colorOf(item.row, view, context)} view={view} context={context} related={db.related} icon={view.showIcon !== false} database={database} handlers={handlers} single={Boolean(range && range.top === range.bottom && range.left === range.right)}/>; }
        case 'group': return <GroupRow key={item.key} item={item} measure={virtual.measure} closed={collapsed.includes(item.key.slice(6))}/>;
        case 'new': return <div key={item.key} role="row" data-virtual={item.key} ref={virtual.measure} className="dbNewRow"><button type="button" style={{ marginLeft: item.level * 22 }} aria-label={item.parentRow ? 'New sub-item' : 'New row'} onClick={() => addFresh({ group: item.group, subgroup: item.subgroup, parentRow: item.parentRow })}><Plus size={14}/>{item.parentRow ? 'New sub-item' : 'New row'}</button></div>;
        case 'more': return <div key={item.key} role="row" data-virtual={item.key} ref={virtual.measure} className="dbNewRow"><button type="button" aria-label="Load more" onClick={() => db.loadMore(item.group)}><ChevronDown size={14}/>Load more <small>{item.left} left</small></button>{!db.embedded && <LoadWhenSeen load={() => db.loadMore(item.group)} loaded={db.data.rows.length}/>}</div>;
        case 'calc': return <div key={item.key} role="row" data-virtual={item.key} ref={virtual.measure} className="dbGridFoot dbGroupFoot"><div className="dbGutter"/>{columns.map(({ property, frozen }) => { const kind = view.calculations?.[property.id], value = item.group.calculations?.[property.id]; return <div key={property.id} className={frozen !== undefined ? 'dbFrozen' : undefined} style={frozen !== undefined ? { left: frozen } : undefined}>{kind && kind !== 'none' && <span className="dbCalc"><small>{aggregationShort[kind] || aggregationLabels[kind]}</small>{calculationText(kind, value, property)}</span>}</div>; })}<div/></div>;
      } })}
      <div style={{ height: virtual.bottom }}/></div>
    <div className="dbGridFoot" role="row"><div className="dbGutter"/>{columns.map(({ property, frozen }) => { const kind = view.calculations?.[property.id], value = db.data.calculations?.[property.id]; return <div key={property.id} className={frozen !== undefined ? 'dbFrozen' : undefined} style={frozen !== undefined ? { left: frozen } : undefined}><button type="button" className="dbCalc" data-empty={!kind || kind === 'none' || undefined} disabled={db.locked && (!kind || kind === 'none')} aria-label={`Calculate ${property.name}`} onClick={event => { if (!db.locked) setCalc({ property, anchor: anchorOf(event) }); }}>{kind && kind !== 'none' ? <><small>{aggregationShort[kind] || aggregationLabels[kind]}</small>{calculationText(kind, value, property)}</> : <>Calculate<ChevronDown size={12}/></>}</button></div>; })}<div/></div>
    <textarea ref={input} className="dbGridInput" data-typing={typing !== null || undefined} aria-label={active ? `${propertyOf(active)?.name || 'Cell'}: ${typing ?? (itemOf(active) ? valueText(propertyOf(active)!, itemOf(active)!.row.values[active.property], db.related) : '')}` : 'Table cells'} rows={1} spellCheck={typing !== null} value={typing ?? ''} onChange={event => { const property = propertyOf(active); if (typing === null && carry.current !== null) { carryTail().text += event.target.value; keepCarry(); return; } if (typing !== null && active) typeIn(active, event.target.value); else if (active && property && event.target.value) { if (inline(property)) typeIn(active, event.target.value); else openEditor(active, event.target.value); } }}
      onFocus={() => { if (!ours.current && !active && rowItems[0] && !db.checked.length) step(0, 0); }} onKeyDown={onKey} onBlur={() => { if (typing !== null) { commit(); setTyping(null); freshRow.current = null; } }}
      onCopy={event => { if (typing === null && active) { event.preventDefault(); event.stopPropagation(); put(event.clipboardData); } }} onCut={event => { if (typing === null && active) { event.preventDefault(); event.stopPropagation(); put(event.clipboardData); clear(); } }} onPaste={event => { if (typing === null && active) { event.preventDefault(); event.stopPropagation(); const plain = event.clipboardData.getData('text/plain'), html = !plain.includes('\t') && /<table/i.test(event.clipboardData.getData('text/html')) ? htmlTable(event.clipboardData.getData('text/html')) : null, text = html ? writeTable(html) : plain; if (text) void paste(text); } }}/>
    {editor && itemOf(editor.cell) && propertyOf(editor.cell) && <ValueEditor cell={{ id: database.id, rowId: itemOf(editor.cell)!.row.id }} property={propertyOf(editor.cell)!} value={itemOf(editor.cell)!.row.values[editor.cell.property]} anchor={editor.anchor} initial={editor.initial} related={db.related} persons={db.people} save={value => change(itemOf(editor.cell)!.row, propertyOf(editor.cell)!, value)} saveOptions={db.locked ? undefined : (options, renamed) => db.saveOptions(propertyOf(editor.cell)!.id, options, renamed)} openPage={id => openPage(id, 'full', db.open)} close={finish}/>}
    {calc && <Menu label={`Calculate ${calc.property.name}`} anchor={calc.anchor} close={() => setCalc(null)} items={aggregationsFor(kindOf(calc.property, db.results)).map(value => ({ label: aggregationLabels[value], checked: (view.calculations?.[calc.property.id] || 'none') === value, run: () => void db.saveView(view => ({ calculations: { ...view.calculations, [calc.property.id]: value } })) }))}/>}
  </div>;
}
const unique = (items: RowItem[]) => [...new Map(items.map(item => [item.row.id, item.row])).values()];
const copyText = (property: Property, value: unknown, related: NotesDatabase[]) => property.type === 'number' && typeof value === 'number' ? String(value) : property.type === 'date' ? [dateValue(value).start, dateValue(value).end].filter(Boolean).join(' → ') : valueText(property, value, related);
/** The name of a row; the store calls a page without one "Untitled". */
const valueOfRow = (row: DatabaseRow, properties: Property[]) => { const name = plainText(row.values[properties.find(property => property.type === 'title')?.id || '']).trim(); return name === 'Untitled' ? '' : name; };
function inFamily(row: DatabaseRow, target: DatabaseRow, parent: string, items: RowItem[]): boolean { let current: DatabaseRow | undefined = target; for (let depth = 0; current && depth < 50; depth++) { if (current.id === row.id) return true; const above: string | undefined = list(current.values[parent])[0]; current = items.find(item => item.row.id === above || item.row.pageId === above)?.row; } return false; }

type Handlers = { down: (event: ReactPointerEvent, item: RowItem, property: Property) => void; toggle: (row: DatabaseRow, property: Property) => void; dragRow: (event: ReactPointerEvent, item: RowItem) => void; startFill: (event: ReactPointerEvent) => void; menu: (row: DatabaseRow, x: number, y: number) => void; open: (row: DatabaseRow, event: { metaKey: boolean; ctrlKey: boolean }) => void; expand: (row: DatabaseRow) => void; check: (row: DatabaseRow, extend: boolean) => void; run: (row: DatabaseRow, property: Property) => void };
/** In a full page the next rows come by themselves when the end of the table comes into sight, as in a long list. */
function LoadWhenSeen({ load, loaded }: { load: () => void; loaded: number }) {
  const mark = useRef<HTMLSpanElement>(null), latest = useRef(load); latest.current = load;
  useEffect(() => { const element = mark.current; if (!element) return; const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); latest.current(); } }); observer.observe(element); return () => observer.disconnect(); }, [loaded]);
  return <span ref={mark} aria-hidden/>;
}
type GridRowProps = { item: RowItem; columns: Column[]; measure: (element: HTMLElement | null) => void; open: boolean; arrow: boolean; arrowAt: string; count: boolean; from: number; to: number; filling: boolean; first: boolean; last: boolean; active?: string; single: boolean; checked: boolean; drop?: string; number?: number; color?: string; view: LoadedApi['view']; context: unknown; related: NotesDatabase[]; icon: boolean; database: NotesDatabase; handlers: RefObject<Handlers> };
const GridRow = memo(function GridRow({ item, columns, measure, open, arrow, arrowAt, count, from, to, filling, first, last, active, single, checked, drop, number, color, view, context, related, icon, handlers }: GridRowProps) {
  const { row } = item;
  return <div role="row" aria-selected={checked} data-key={item.key} data-row={row.id} data-virtual={item.key} data-drop={drop} data-checked={checked || undefined} className="dbGridRow" ref={measure} {...tint(color)} onContextMenu={event => { event.preventDefault(); handlers.current.menu(row, event.clientX, event.clientY); }}>
    <div className="dbGutter" role="presentation"><button type="button" className="dbHandle" aria-label="Row actions" title="Drag to move, click for actions" onPointerDown={event => handlers.current.dragRow(event, item)} onClick={event => { const box = event.currentTarget.getBoundingClientRect(); handlers.current.menu(row, box.left, box.bottom); }}><GripVertical size={14}/></button><label>{number !== undefined && <small>{number}</small>}<input type="checkbox" aria-label="Select row" checked={checked} onChange={event => handlers.current.check(row, (event.nativeEvent as MouseEvent).shiftKey)}/></label></div>
    {columns.map(({ property, frozen, number: numeric }, index) => { const value = row.values[property.id], error = row.errors?.[property.id], inside = index >= from && index <= to, wrap = view.wrapped?.[property.id] ?? view.wrap, title = property.type === 'title', cellColor = view.colors?.some(rule => rule.property === property.id) ? colorOf(row, view, context, property.id) : undefined;
      return <div key={property.id} role="gridcell" aria-colindex={index + 1} data-property={property.id} data-type={property.type} data-number={numeric || undefined} data-wrap={wrap || undefined} data-in={inside || undefined} data-top={inside && (first && !filling) || undefined} data-bottom={inside && last || undefined} data-left={inside && index === from || undefined} data-right={inside && index === to || undefined} data-active={active === property.id || undefined} data-lastfrozen={frozen !== undefined && columns[index + 1]?.frozen === undefined || undefined} className={`dbCell${frozen !== undefined ? ' dbFrozen' : ''}`} {...tint(cellColor)} style={{ ...tint(cellColor).style, ...(frozen !== undefined ? { left: frozen } : {}) }} onPointerDown={event => handlers.current.down(event, item, property)}>
        {property.id === arrowAt && (arrow ? <button type="button" className="dbArrow" style={{ marginLeft: item.level * 22 }} data-has={Boolean(row.children) || undefined} aria-label={open ? 'Hide sub-items' : 'Show sub-items'} aria-expanded={open} onClick={() => handlers.current.expand(row)}>{open ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}</button> : null)}
        {title && icon && <RowIcon row={row}/>}
        <div className="dbCellValue">{property.type === 'checkbox' ? <input type="checkbox" tabIndex={-1} aria-label={property.name} checked={Boolean(value)} disabled={property.readonly} onChange={() => handlers.current.toggle(row, property)}/> : property.type === 'button' ? <button type="button" tabIndex={-1} className="dbRunButton" data-color={property.buttonColor} disabled={!property.actions?.length} title={property.actions?.length ? undefined : 'Add an action to this button first'} onClick={() => handlers.current.run(row, property)}>{property.buttonLabel || property.name}</button> : error ? <span className="dbValueError" title={error}>{valueText(property, value, related) || 'Error'}</span> : title ? plainText(value) || <span className="dbEmpty">Untitled</span> : <ValueView property={property} value={value} related={related} openLink={openLink} openPage={id => openPage(id, 'side')}/>}</div>
        {row.pageId && property.type !== 'button' && <CommentMark pageId={row.pageId} property={title ? undefined : property}/>}
        {title && count && row.children ? <span className="dbSubCount">{row.children}</span> : null}
        {title && row.pageId && <button type="button" className="dbOpenRow" tabIndex={-1} aria-label="Open row page" onClick={event => handlers.current.open(row, event)}><PanelRight size={13}/>Open</button>}
        {inside && last && index === to && !filling && <i className="dbFillHandle" title="Drag to fill" onPointerDown={event => handlers.current.startFill(event)}/>}</div>; })}
    <div role="presentation"/></div>;
});
/** Conditional colour of a row, card or cell: a palette name or a colour written by an earlier version. */
export const tint = (color?: string): { 'data-tint'?: string; style?: CSSProperties } => !color ? {} : color.startsWith('#') ? { 'data-tint': 'own', style: { '--tint': color } as CSSProperties } : { 'data-tint': color };

export function GroupLabel({ group, property }: { group: RowGroup; property?: Property }) {
  if (group.key === '') return <span className="dbGroupName">{`No ${property?.name.toLocaleLowerCase() || 'value'}`}</span>;
  if (property && ['select', 'multi_select'].includes(property.type)) return <Tag name={group.label} color={group.color}/>; if (property?.type === 'status') return <Tag name={group.label} color={group.color} dot/>;
  if (property?.type === 'checkbox') return <span className="dbGroupName"><input type="checkbox" readOnly tabIndex={-1} checked={group.key === 'true'}/>{group.key === 'true' ? 'Checked' : 'Unchecked'}</span>;
  if (property && ['person', 'created_by', 'last_edited_by'].includes(property.type)) return <ValueView property={{ ...property, type: 'person' }} value={[{ name: group.label }]}/>;
  return <span className="dbGroupName">{group.label}</span>;
}
function GroupRow({ item, measure, closed }: { item: Extract<Item, { kind: 'group' }>; measure: (element: HTMLElement | null) => void; closed: boolean }) {
  const db = useDb(), menus = useMenus(), { group } = item, grouping = item.level ? db.view.subgroup : db.grouping, property = db.database.properties.find(value => value.id === grouping?.property), key = item.parent !== undefined ? `${item.parent}\u0000${group.key}` : group.key;
  return <div role="row" data-virtual={item.key} data-group={group.key} ref={measure} className="dbGroupRow" data-level={item.level}><button type="button" aria-label={`${closed ? 'Open' : 'Close'} group ${group.label || 'without a value'}`} aria-expanded={!closed} onClick={event => { if (event.altKey) db.toggleGroups(); else db.collapseGroup(key, !closed); }}>{closed ? <ChevronRight size={15}/> : <ChevronDown size={15}/>}</button><GroupLabel group={group} property={property}/><small>{db.view.group?.calculation ? calculationText(db.view.group.calculation.aggregation, group.calculation, db.database.properties.find(value => value.id === db.view.group!.calculation!.property)) : group.count}</small>
    <button type="button" className="dbHover" aria-label={`Actions for group ${group.label || 'without a value'}`} onClick={event => menus.group(group, item.level ? 'subgroup' : 'group', anchorOf(event))}><MoreHorizontal size={14}/></button><button type="button" className="dbHover" aria-label={`New row in ${group.label || 'group without a value'}`} onClick={() => void db.addRow(item.parent !== undefined ? { group: item.parent, subgroup: group.key } : { group: group.key })}><Plus size={14}/></button></div>;
}
