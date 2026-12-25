import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { CellSelection, moveTableColumn, moveTableRow, TableMap } from '@tiptap/pm/tables';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Eraser, GripHorizontal, GripVertical, Paintbrush, Plus, TableProperties, Trash2 } from 'lucide-react';
import { ColorMenu } from './SelectionToolbar';
import { below, moveFocus, Popover, type Anchor } from './Popover';

const tableAround = (editor: Editor) => { const { selection } = editor.state, { $from } = selection; for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type.name === 'table') return { node: $from.node(depth), pos: $from.before(depth) }; const node = 'node' in selection ? (selection as unknown as { node: ProseNode }).node : null; return node?.type.name === 'table' ? { node, pos: selection.from } : null; };
/** Everything about the whole table, for the block menu. */
export function tableActions(editor: Editor) {
  const table = tableAround(editor), run = (work: () => boolean) => () => { if (table && !editor.isActive('tableCell') && !editor.isActive('tableHeader')) editor.commands.setTextSelection(table.pos + 4); return work(); };
  const header = (rowwise: boolean) => { if (!table) return false; const cells: boolean[] = []; if (rowwise) table.node.firstChild?.forEach(cell => { cells.push(cell.type.name === 'tableHeader'); }); else table.node.forEach(row => { cells.push(row.firstChild?.type.name === 'tableHeader'); }); return cells.every(Boolean); };
  return [
    { id: 'header-row', label: 'Header row', checked: header(true), run: run(() => editor.chain().focus().toggleHeaderRow().run()) }, { id: 'header-column', label: 'Header column', checked: header(false), run: run(() => editor.chain().focus().toggleHeaderColumn().run()) },
    { id: 'fit', label: 'Fit to page width', run: () => { if (!table) return false; const { tr } = editor.state; table.node.descendants((node, offset) => { if (node.attrs.colwidth) tr.setNodeAttribute(table.pos + 1 + offset, 'colwidth', null); return node.type.name !== 'tableCell'; }); editor.view.dispatch(tr); return true; } },
    { id: 'merge', label: 'Merge cells', run: () => editor.chain().focus().mergeCells().run() }, { id: 'split', label: 'Unmerge cell', run: () => editor.chain().focus().splitCell().run() },
    { id: 'row-above', label: 'Insert row above', run: run(() => editor.chain().focus().addRowBefore().run()) }, { id: 'row-below', label: 'Insert row below', run: run(() => editor.chain().focus().addRowAfter().run()) }, { id: 'column-left', label: 'Insert column left', run: run(() => editor.chain().focus().addColumnBefore().run()) }, { id: 'column-right', label: 'Insert column right', run: run(() => editor.chain().focus().addColumnAfter().run()) },
    { id: 'delete-row', label: 'Delete row', run: run(() => editor.chain().focus().deleteRow().run()) }, { id: 'delete-column', label: 'Delete column', run: run(() => editor.chain().focus().deleteColumn().run()) }, { id: 'delete-table', label: 'Delete table', run: run(() => editor.chain().focus().deleteTable().run()) },
  ];
}
/** The cells of the table with the caret as text, for a new database. */
export function tableText(editor: Editor) {
  const table = tableAround(editor); if (!table) return null; const map = TableMap.get(table.node), rows: string[][] = Array.from({ length: map.height }, () => Array.from({ length: map.width }, () => '')), seen = new Set<number>();
  for (let row = 0; row < map.height; row++) for (let column = 0; column < map.width; column++) { const at = map.map[row * map.width + column]; if (seen.has(at)) continue; seen.add(at); const cell = table.node.nodeAt(at)!; rows[row][column] = cell.textBetween(0, cell.content.size, '\n', leaf => leaf.type.spec.leafText?.(leaf) || '').trim(); }
  let header = true; table.node.firstChild!.forEach(cell => { if (cell.type.name !== 'tableHeader') header = false; }); return { ...table, rows, header };
}
/** Other counts keep all content: the last column takes what no longer has one. */
export function setColumnCount(editor: Editor, pos: number, count: number) {
  const node = editor.state.doc.nodeAt(pos); if (node?.type.name !== 'columns') return false; const { tr, schema } = editor.state, groups: ProseNode[][] = []; node.forEach(column => { const content: ProseNode[] = []; column.forEach(child => { content.push(child); }); groups.push(content); });
  while (groups.length > count) groups[groups.length - 2].push(...groups.pop()!); while (groups.length < count) groups.push([schema.nodes.paragraph.create()]); const trimmed = groups.map(group => { const filled = group.filter(child => child.type.name !== 'paragraph' || child.content.size); return filled.length ? filled : [group[0]]; });
  tr.replaceWith(pos, pos + node.nodeSize, count === 1 ? trimmed[0] : schema.nodes.columns.create(node.attrs, trimmed.map(group => schema.nodes.column.create(null, group)))); editor.view.dispatch(tr); return true;
}

type Hover = { table: HTMLTableElement; pos: number; row: number; column: number; box: DOMRect; cell: DOMRect; line: DOMRect };
/** Handles at the hovered row and column, and + at the edges of a simple table. */
export function TableControls({ editor, container }: { editor: Editor; container: React.RefObject<HTMLDivElement | null> }) {
  const [hover, setHover] = useState<Hover | null>(null), [menu, setMenu] = useState<{ axis: 'row' | 'column'; anchor: Anchor; colors?: boolean } | null>(null), [drop, setDrop] = useState<{ axis: 'row' | 'column'; index: number; box: DOMRect } | null>(null), busy = useRef(false); busy.current = Boolean(menu);
  const read = (cell: HTMLElement): Hover | null => {
    const table = cell.closest('table'); if (!table) return null; let at; try { at = editor.view.posAtDOM(cell, 0); } catch { return null; } const $at = editor.state.doc.resolve(at); let depth = $at.depth; while (depth > 0 && $at.node(depth).type.name !== 'table') depth--; if (!depth) return null;
    const node = $at.node(depth), pos = $at.before(depth), map = TableMap.get(node); let cellDepth = $at.depth; while (cellDepth > depth && !/^table(Cell|Header)$/.test($at.node(cellDepth).type.name)) cellDepth--; const rect = map.findCell($at.before(cellDepth) - pos - 1); return { table, pos, row: rect.top, column: rect.left, box: table.getBoundingClientRect(), cell: cell.getBoundingClientRect(), line: cell.parentElement!.getBoundingClientRect() };
  };
  useEffect(() => {
    const move = (event: MouseEvent) => { if (busy.current || !editor.isEditable || event.buttons) return; const target = event.target as HTMLElement; if (target.closest('.noteTableHandle')) return; const cell = target.closest<HTMLElement>('.noteProse td,.noteProse th'); if (cell && editor.view.dom.contains(cell) && !cell.closest('.noteNested,.noteDatabaseEmbed') && cell.closest('.noteProse') === editor.view.dom) setHover(read(cell)); else setHover(current => current && (event.clientX < current.box.left - 26 || event.clientX > current.box.right + 26 || event.clientY < current.box.top - 24 || event.clientY > current.box.bottom + 26) ? null : current); }, clear = () => { if (!busy.current) setHover(null); };
    document.addEventListener('mousemove', move); document.addEventListener('scroll', clear, true); editor.on('update', clear); return () => { document.removeEventListener('mousemove', move); document.removeEventListener('scroll', clear, true); editor.off('update', clear); };
  }, [editor]);
  // Double click on a column border fits it to its longest text.
  useEffect(() => { const dom = editor.view.dom, fit = (event: MouseEvent) => { const target = event.target as HTMLElement; if (!target.closest('.resize-cursor')) return; const cells = [...document.elementsFromPoint(event.clientX - 8, event.clientY)].find(element => /^T[DH]$/.test(element.tagName)) as HTMLElement | undefined; const place = cells && read(cells); if (!place) return; event.preventDefault(); let width = 60; for (const row of place.table.rows) { const cell = row.cells[place.column]; if (!cell) continue; const range = document.createRange(); range.selectNodeContents(cell); const copy = document.createElement('div'); copy.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;width:max-content;font:inherit'; copy.append(range.cloneContents()); cell.append(copy); width = Math.max(width, copy.offsetWidth + 28); copy.remove(); } const node = editor.state.doc.nodeAt(place.pos)!, map = TableMap.get(node), { tr } = editor.state; for (let row = 0; row < map.height; row++) { const at = map.map[row * map.width + place.column], cell = node.nodeAt(at)!; if (cell.attrs.colspan === 1) tr.setNodeAttribute(place.pos + 1 + at, 'colwidth', [Math.min(700, width)]); } editor.view.dispatch(tr); }; dom.addEventListener('dblclick', fit); return () => dom.removeEventListener('dblclick', fit); }, [editor]);
  if (!hover || !container.current) return null; const base = container.current.getBoundingClientRect(), node = editor.state.doc.nodeAt(hover.pos); if (node?.type.name !== 'table') return null; const map = TableMap.get(node), start = hover.pos + 1;
  const select = (axis: 'row' | 'column', index: number) => { const cell = editor.state.doc.resolve(start + map.map[axis === 'row' ? index * map.width : index]); editor.view.dispatch(editor.state.tr.setSelection(axis === 'row' ? CellSelection.rowSelection(cell) : CellSelection.colSelection(cell))); };
  const act = (axis: 'row' | 'column', index: number, name: 'before' | 'after' | 'back' | 'forward' | 'copy' | 'clear' | 'delete' | 'header') => {
    select(axis, index); const chain = editor.chain().focus(), row = axis === 'row';
    if (name === 'before') (row ? chain.addRowBefore() : chain.addColumnBefore()).run(); if (name === 'after') (row ? chain.addRowAfter() : chain.addColumnAfter()).run(); if (name === 'delete') (row ? map.height === 1 ? chain.deleteTable() : chain.deleteRow() : map.width === 1 ? chain.deleteTable() : chain.deleteColumn()).run(); if (name === 'header') (row ? chain.toggleHeaderRow() : chain.toggleHeaderColumn()).run();
    if (name === 'back' || name === 'forward') { const to = index + (name === 'back' ? -1 : 1); (row ? moveTableRow : moveTableColumn)({ from: index, to, pos: start + 1 })(editor.state, editor.view.dispatch); }
    if (name === 'clear') { const { tr, selection, schema } = editor.state; (selection as CellSelection).forEachCell((cell, pos) => { tr.replaceWith(tr.mapping.map(pos + 1), tr.mapping.map(pos + cell.nodeSize - 1), schema.nodes.paragraph.create()); }); editor.view.dispatch(tr); }
    if (name === 'copy') { const { tr } = editor.state; if (row) { const line = node.child(index); let at = start; for (let before = 0; before <= index; before++) at += node.child(before).nodeSize; tr.insert(at, line); } else { let offset = start; node.forEach(line => { const cell = line.maybeChild(index); if (cell) { let at = offset + 1; for (let before = 0; before <= index; before++) at += line.child(before).nodeSize; tr.insert(tr.mapping.map(at), cell); } offset += line.nodeSize; }); } editor.view.dispatch(tr); }
    setMenu(null); setHover(null);
  };
  const drag = (axis: 'row' | 'column', index: number) => (event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault(); busy.current = true; const x = event.clientX, y = event.clientY, button = event.currentTarget, rects = axis === 'row' ? [...hover.table.rows].map(row => row.getBoundingClientRect()) : [...hover.table.rows[0].cells].map(cell => cell.getBoundingClientRect()); let to = index, moved = false;
    const move = (next: PointerEvent) => { if (!moved && Math.hypot(next.clientX - x, next.clientY - y) < 5) return; moved = true; to = rects.findIndex(rect => axis === 'row' ? next.clientY < rect.bottom : next.clientX < rect.right); if (to < 0) to = rects.length - 1; setDrop({ axis, index: to > index ? to + 1 : to, box: rects[to] }); };
    const end = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); busy.current = !moved; setDrop(null); if (!moved) { select(axis, index); setMenu({ axis, anchor: below(button) }); } else if (to !== index) { (axis === 'row' ? moveTableRow : moveTableColumn)({ from: index, to, pos: start + 1 })(editor.state, editor.view.dispatch); setHover(null); } }; document.addEventListener('pointermove', move); document.addEventListener('pointerup', end);
  };
  const { row, column, box, cell, line } = hover, item = (label: string, Icon: typeof Plus, name: Parameters<typeof act>[2], disabled = false) => <button type="button" role="menuitem" disabled={disabled} onClick={() => act(menu!.axis, menu!.axis === 'row' ? row : column, name)}><Icon size={14}/><span>{label}</span></button>, isRow = menu?.axis === 'row';
  return <>
    <button type="button" className="noteTableHandle" data-axis="row" aria-label={`Row ${row + 1}`} title="Drag to move · Click for options" style={{ left: box.left - base.left - 9, top: line.top - base.top + line.height / 2 - 12 }} onPointerDown={drag('row', row)}><GripVertical size={13}/></button>
    <button type="button" className="noteTableHandle" data-axis="column" aria-label={`Column ${column + 1}`} title="Drag to move · Click for options" style={{ left: cell.left - base.left + cell.width / 2 - 12, top: box.top - base.top - 9 }} onPointerDown={drag('column', column)}><GripHorizontal size={13}/></button>
    <button type="button" className="noteTableHandle noteTableAdd" data-axis="row" aria-label="Add row" title="Add row" style={{ left: box.left - base.left, top: box.bottom - base.top + 3, width: Math.min(box.width, base.right - box.left) }} onClick={() => act('row', map.height - 1, 'after')}><Plus size={12}/></button>
    <button type="button" className="noteTableHandle noteTableAdd" data-axis="column" aria-label="Add column" title="Add column" style={{ left: Math.min(box.right, base.right - 18) - base.left + 3, top: box.top - base.top, height: box.height }} onClick={() => act('column', map.width - 1, 'after')}><Plus size={12}/></button>
    {drop && <div className="noteDropLine" style={drop.axis === 'row' ? { left: box.left - base.left, width: box.width, top: (drop.index > row ? drop.box.bottom : drop.box.top) - base.top - 1, height: 3 } : { top: box.top - base.top, height: box.height, left: (drop.index > column ? drop.box.right : drop.box.left) - base.left - 1, width: 3 }}/>}
    {menu && <Popover anchor={menu.anchor} label={isRow ? 'Row options' : 'Column options'} role="menu" className="noteSmallMenu noteToolbarMenu" close={() => { setMenu(null); setHover(null); }}>{menu.colors ? <ColorMenu editor={editor} done={() => { setMenu(null); setHover(null); }} whole={false} /> : <div onKeyDown={moveFocus}>
      {(isRow ? row : column) === 0 && item(isRow ? 'Header row' : 'Header column', TableProperties, 'header')}<button type="button" role="menuitem" onClick={() => setMenu({ ...menu, colors: true })}><Paintbrush size={14}/><span>Color</span></button>
      {item(isRow ? 'Insert above' : 'Insert left', isRow ? ArrowUp : ArrowLeft, 'before')}{item(isRow ? 'Insert below' : 'Insert right', isRow ? ArrowDown : ArrowRight, 'after')}{item(isRow ? 'Move up' : 'Move left', isRow ? ArrowUp : ArrowLeft, 'back', (isRow ? row : column) === 0)}{item(isRow ? 'Move down' : 'Move right', isRow ? ArrowDown : ArrowRight, 'forward', isRow ? row === map.height - 1 : column === map.width - 1)}
      {item('Duplicate', Copy, 'copy')}{item('Clear contents', Eraser, 'clear')}{item('Delete', Trash2, 'delete')}</div>}</Popover>}
  </>;
}

/** The space between two columns can be dragged. */
export function ColumnResizer({ editor, container }: { editor: Editor; container: React.RefObject<HTMLDivElement | null> }) {
  const [edge, setEdge] = useState<{ group: HTMLElement; index: number; left: number; top: number; height: number; side?: 'left' | 'right' } | null>(null), dragging = useRef(false);
  useEffect(() => {
    const move = (event: MouseEvent) => {
      if (dragging.current || !editor.isEditable || event.buttons || !container.current) return; if ((event.target as HTMLElement).closest('.noteColumnEdge')) return; const group = (event.target as HTMLElement).closest<HTMLElement>('[data-type=columns]');
      if (!group || !editor.view.dom.contains(group) || group.closest('.noteNested') && !group.closest('.noteNested')!.contains(editor.view.dom) || getComputedStyle(group).flexDirection === 'column') { setEdge(null); return; }
      const columns = [...group.children] as HTMLElement[], base = container.current.getBoundingClientRect(), outer = group.getBoundingClientRect();
      // The outer edges of columns at the top of the page reach into the margin.
      if (group.parentElement === editor.view.dom) for (const side of ['left', 'right'] as const) { const x = side === 'left' ? outer.left : outer.right; if (Math.abs(event.clientX - x) < 6) { setEdge(current => current?.group === group && current.side === side ? current : { group, index: -1, side, left: x - base.left + (side === 'left' ? -4 : 4), top: outer.top - base.top, height: outer.height }); return; } }
      for (let index = 0; index < columns.length - 1; index++) { const from = columns[index].getBoundingClientRect(), next = columns[index + 1].getBoundingClientRect(); if (event.clientX > from.right - 5 && event.clientX < next.left + 5) { const middle = (from.right + next.left) / 2; setEdge(current => current?.group === group && current.index === index ? current : { group, index, left: middle - base.left, top: from.top - base.top, height: Math.max(from.height, next.height) }); return; } } setEdge(null);
    }, clear = () => { if (!dragging.current) setEdge(null); }; document.addEventListener('mousemove', move); document.addEventListener('scroll', clear, true); return () => { document.removeEventListener('mousemove', move); document.removeEventListener('scroll', clear, true); };
  }, [editor]);
  if (!edge) return null;
  const spread = (event: React.PointerEvent, side: 'left' | 'right') => {
    event.preventDefault(); dragging.current = true; const group = edge.group, x = event.clientX, base = container.current!.getBoundingClientRect(), scroller = group.closest<HTMLElement>('.noteEditorScroll') || editor.view.dom, box = editor.view.dom.getBoundingClientRect(), style = getComputedStyle(editor.view.dom);
    let at: number; try { at = editor.view.posAtDOM(group, 0) - 1; } catch { dragging.current = false; return; }
    const content = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), free = Math.max(0, (scroller.clientWidth - content) / 2 - 28), name = `--spread-${side}`, from = (Number(group.style.getPropertyValue(name)) || 0) * free, start = group.getBoundingClientRect(); let value = from / (free || 1);
    const move = (moved: PointerEvent) => { const px = Math.max(0, Math.min(free, from + (moved.clientX - x) * (side === 'left' ? -1 : 1))); value = free ? px / free : 0; group.style.setProperty(name, String(value)); setEdge(current => current && { ...current, left: (side === 'left' ? start.left - (px - from) - 4 : start.right + (px - from) + 4) - base.left }); };
    const end = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); dragging.current = false; const node = editor.state.doc.nodeAt(at); if (node?.type.name === 'columns') editor.view.dispatch(editor.state.tr.setNodeAttribute(at, side === 'left' ? 'spreadLeft' : 'spreadRight', value > 0.01 ? Math.round(Math.min(1, value) * 1000) / 1000 : null)); setEdge(null); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', end);
  };
  const start = (event: React.PointerEvent) => {
    if (edge.side) { spread(event, edge.side); return; }
    event.preventDefault(); dragging.current = true; const columns = [...edge.group.children] as HTMLElement[], widths = columns.map(column => column.offsetWidth), x = event.clientX, base = container.current!.getBoundingClientRect(); let next = widths;
    let at: number; try { at = editor.view.posAtDOM(edge.group, 0) - 1; } catch { dragging.current = false; return; }
    const move = (moved: PointerEvent) => { const shift = Math.max(60 - widths[edge.index], Math.min(widths[edge.index + 1] - 60, moved.clientX - x)); next = widths.map((width, index) => index === edge.index ? width + shift : index === edge.index + 1 ? width - shift : width); const sum = next.reduce((a, b) => a + b, 0); apply(next.map(width => width / sum * 100), true); setEdge(current => current && { ...current, left: x + shift - base.left }); };
    // Shown live through a style rule, so the document changes once at the end.
    const style = document.createElement('style'); document.head.append(style); edge.group.setAttribute('data-column-drag', '');
    const apply = (values: number[], live: boolean) => { if (live) { style.textContent = values.map((value, index) => `[data-column-drag] > :nth-child(${index + 1}) { flex: ${value} 1 0% !important; }`).join(''); return; } const node = editor.state.doc.nodeAt(at); if (node?.type.name !== 'columns') return; const { tr } = editor.state; node.forEach((_column, offset, index) => tr.setNodeAttribute(at + 1 + offset, 'width', Math.round(values[index] * 10) / 10)); editor.view.dispatch(tr); };
    const end = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); dragging.current = false; style.remove(); edge.group.removeAttribute('data-column-drag'); if (next !== widths) { const sum = next.reduce((a, b) => a + b, 0); apply(next.map(width => width / sum * 100), false); } setEdge(null); }; document.addEventListener('pointermove', move); document.addEventListener('pointerup', end);
  };
  return <div className="noteColumnEdge" role="separator" aria-orientation="vertical" aria-label={edge.side ? `Widen columns to the ${edge.side}` : 'Resize columns'} data-side={edge.side} style={{ left: edge.left - 6, top: edge.top, height: edge.height }} onPointerDown={start}/>;
}
