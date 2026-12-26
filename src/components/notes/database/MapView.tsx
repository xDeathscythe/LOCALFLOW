// Places on a map drawn here from a built-in outline of the world (world-outline.ts): no picture tiles and no server,
// so no place ever leaves the computer. Zoom with the wheel, the buttons or + and −; drag or the arrow keys move it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Maximize, MapPin, Minus, Plus, X } from 'lucide-react';
import type { DatabaseRow } from '../../../lib/database';
import { RowValue } from './Card';
import { openMaps } from './editors';
import { placeOf, plainText, titleOf } from './model';
import { addProperty } from './properties';
import { RowIcon } from './values';
import { useDb } from './useDatabase';
import { ringPath, worldOutline, worldWater } from './world-outline';
import '../../../styles/database-parity.css';

const land = ringPath(worldOutline), water = ringPath(worldWater);
const grid = [...Array.from({ length: 11 }, (_, index) => `M${index * 36} 0V180`), ...Array.from({ length: 5 }, (_, index) => `M0 ${(index + 1) * 30}H360`)].join('');
type Camera = { cx: number; cy: number; k: number };
type Pin = { row: DatabaseRow; x: number; y: number };
const MAX = 64;

export function MapView() {
  const db = useDb(), property = db.database.properties.find(value => value.id === db.view.map?.property) || db.database.properties.find(value => value.type === 'place'), title = titleOf(db.database); useEffect(() => { db.setOrder(db.rows); }, [db.rows]);
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [camera, setCamera] = useState<Camera | null>(null), [chosen, setChosen] = useState<string[] | null>(null), drag = useRef<{ x: number; y: number; camera: Camera; moved: boolean } | null>(null), [dragging, setDragging] = useState(false);
  const height = db.view.map?.height || 420;
  const pins = useMemo<Pin[]>(() => !property ? [] : db.rows.flatMap(row => { const place = placeOf(row.values[property.id]); return place.lat !== undefined && place.lon !== undefined && Number.isFinite(place.lat) && Number.isFinite(place.lon) ? [{ row, x: place.lon + 180, y: 90 - place.lat }] : []; }), [db.rows, property?.id]);
  const minK = size.w ? size.w / 360 : 1, clamp = (next: Camera): Camera => { const k = Math.max(minK, Math.min(minK * MAX, next.k)); return { k, cx: Math.max(0, Math.min(360, next.cx)), cy: Math.max(0, Math.min(180, next.cy)) }; };
  /** All pins in sight, or the whole world when there are none. */
  const fit = (w = size.w, h = size.h): Camera => {
    const base = w / 360; if (!pins.length) return { cx: 180, cy: 75, k: base * (db.view.map?.zoom || 1) };
    const xs = pins.map(pin => pin.x), ys = pins.map(pin => pin.y), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min(w / Math.max(4, (x1 - x0) * 1.4), h / Math.max(4, (y1 - y0) * 1.4), base * 24); return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k: Math.max(base, k) };
  };
  useLayoutEffect(() => { const element = box.current; if (!element) return; const observer = new ResizeObserver(() => setSize({ w: element.clientWidth, h: element.clientHeight })); observer.observe(element); setSize({ w: element.clientWidth, h: element.clientHeight }); return () => observer.disconnect(); }, [property?.id]);
  useEffect(() => { if (size.w && !camera) setCamera(fit()); }, [size.w, pins.length]);
  const view = camera ? clamp(camera) : null;
  const zoom = (factor: number, px = size.w / 2, py = size.h / 2) => setCamera(current => { if (!current) return current; const now = clamp(current), k = Math.max(minK, Math.min(minK * MAX, now.k * factor)), mx = now.cx + (px - size.w / 2) / now.k, my = now.cy + (py - size.h / 2) / now.k; return clamp({ k, cx: mx - (px - size.w / 2) / k, cy: my - (py - size.h / 2) / k }); });
  useEffect(() => { const element = box.current?.querySelector('svg'); if (!element) return; const wheel = (event: WheelEvent) => { event.preventDefault(); const rect = element.getBoundingClientRect(); zoom(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0022)), event.clientX - rect.left, event.clientY - rect.top); }; element.addEventListener('wheel', wheel, { passive: false }); return () => element.removeEventListener('wheel', wheel); });
  // Pins closer than a pin's width become one with a number.
  const clusters = useMemo(() => { if (!view) return []; const groups: { x: number; y: number; rows: DatabaseRow[] }[] = []; for (const pin of pins) { const x = size.w / 2 + (pin.x - view.cx) * view.k, y = size.h / 2 + (pin.y - view.cy) * view.k; if (x < -20 || y < -20 || x > size.w + 20 || y > size.h + 40) continue; const near = groups.find(group => Math.hypot(group.x - x, group.y - y) < 22); if (near) near.rows.push(pin.row); else groups.push({ x, y, rows: [pin.row] }); } return groups; }, [pins, view?.cx, view?.cy, view?.k, size.w, size.h]);
  if (!property) return <div className="dbNotice"><p>This view needs a place property.</p>{!db.locked && <button type="button" onClick={() => { const place = addProperty(db, 'place'); void db.saveView({ map: { property: place.id } }); }}>Add a place property</button>}</div>;
  const shown = db.properties.filter(value => value.id !== title.id && value.id !== property.id), name = (row: DatabaseRow) => plainText(row.values[title.id]) || 'Untitled';
  const elsewhere = db.rows.filter(row => { const place = placeOf(row.values[property.id]); return (place.name || place.address) && place.lat === undefined; }), empty = db.rows.filter(row => { const place = placeOf(row.values[property.id]); return !place.name && !place.address && place.lat === undefined; });
  const picked = chosen ? db.rows.filter(row => chosen.includes(row.id)) : [];
  const choose = (group: { x: number; y: number; rows: DatabaseRow[] }) => { if (group.rows.length > 1 && view && view.k < minK * MAX) { zoom(3, group.x, group.y); return; } setChosen(group.rows.map(row => row.id)); };
  const keys = (event: React.KeyboardEvent) => { if (event.target !== event.currentTarget) return; const step = 60 / (view?.k || 1), moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }; if (moves[event.key]) { event.preventDefault(); setCamera(current => current && clamp({ ...current, cx: current.cx + moves[event.key][0], cy: current.cy + moves[event.key][1] })); } else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(1.6); } else if (event.key === '-' || event.key === '_') { event.preventDefault(); zoom(1 / 1.6); } else if (event.key === 'Escape' && chosen) { event.stopPropagation(); setChosen(null); } };
  return <div className="dbMapView">
    <div className="dbMap" ref={box} style={{ height }} data-dragging={dragging || undefined} role="application" tabIndex={0} aria-label={`Map of ${pins.length} ${pins.length === 1 ? 'place' : 'places'} by ${property.name}. Arrow keys move it, plus and minus zoom.`} onKeyDown={keys}>
      {view && size.w > 0 && <svg width={size.w} height={size.h} aria-hidden={false} role="img" aria-label="World map"
        onPointerDown={event => { if ((event.target as Element).closest('.dbMapPin')) return; drag.current = { x: event.clientX, y: event.clientY, camera: view, moved: false }; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={event => { const start = drag.current; if (!start) return; const dx = event.clientX - start.x, dy = event.clientY - start.y; if (!start.moved && Math.hypot(dx, dy) < 3) return; start.moved = true; setDragging(true); setCamera(clamp({ ...start.camera, cx: start.camera.cx - dx / start.camera.k, cy: start.camera.cy - dy / start.camera.k })); }}
        onPointerUp={() => { if (drag.current && !drag.current.moved) setChosen(null); drag.current = null; setDragging(false); }} onDoubleClick={event => { const rect = event.currentTarget.getBoundingClientRect(); zoom(2, event.clientX - rect.left, event.clientY - rect.top); }}>
        <g transform={`translate(${size.w / 2 - view.cx * view.k} ${size.h / 2 - view.cy * view.k}) scale(${view.k})`}><path className="dbMapGrid" d={grid} vectorEffect="non-scaling-stroke"/><path className="dbMapLand" d={land} vectorEffect="non-scaling-stroke"/><path className="dbMapWater" d={water} vectorEffect="non-scaling-stroke"/></g>
        {clusters.map(group => { const one = group.rows.length === 1, label = one ? name(group.rows[0]) : `${group.rows.length} places: ${group.rows.slice(0, 4).map(name).join(', ')}${group.rows.length > 4 ? '…' : ''}`; return <g key={group.rows[0].id} className="dbMapPin" data-row={one ? group.rows[0].id : undefined} data-count={group.rows.length} transform={`translate(${group.x.toFixed(1)} ${group.y.toFixed(1)})`} role="button" tabIndex={0} aria-label={label} aria-pressed={group.rows.some(row => chosen?.includes(row.id))} onClick={() => choose(group)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(group); } }}><title>{label}</title><path d={one ? 'M0 0C-2-6-8-9-8-15A8 8 0 1 1 8-15C8-9 2-6 0 0Z' : 'M0 0C-3-6-11-10-11-17A11 11 0 1 1 11-17C11-10 3-6 0 0Z'}/>{one ? <circle cy={-15} r={3} fill="#fff"/> : <text y={-13.5} fontSize={10}>{group.rows.length}</text>}</g>; })}
      </svg>}
      <div className="dbMapTools" role="toolbar" aria-label="Map zoom"><button type="button" aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoom(1.6)}><Plus size={14}/></button><button type="button" aria-label="Zoom out" title="Zoom out (−)" onClick={() => zoom(1 / 1.6)}><Minus size={14}/></button><button type="button" aria-label="Show all places" title="Show all places" onClick={() => setCamera(fit())}><Maximize size={13}/></button></div>
      {!pins.length && <p className="dbMapNote">No place has coordinates yet. Add a latitude and longitude to a place to see its pin.</p>}
      {picked.length > 0 && <div className="dbMapCard" role="dialog" aria-label={picked.length === 1 ? name(picked[0]) : `${picked.length} places`}>{picked.map(row => { const place = placeOf(row.values[property.id]); return <div key={row.id} data-row={row.id}><button type="button" className="databaseRowTitle" onClick={() => db.openRow(row)}><RowIcon row={row}/>{name(row)}</button><small>{[place.name, place.address].filter(Boolean).join(', ')}{place.lat !== undefined && ` · ${place.lat.toFixed(4)}, ${place.lon?.toFixed(4)}`}</small><span className="dbTags">{shown.map(value => <RowValue key={value.id} row={row} property={value} placeholder={value.name}/>)}</span><button type="button" onClick={() => openMaps(place)}><ExternalLink size={12}/> Open in maps</button></div>; })}<button type="button" aria-label="Close place" className="dbMapClose" onClick={() => setChosen(null)}><X size={13}/></button></div>}
    </div>
    <div className="dbPlaces" role="list" aria-label={`Places by ${property.name}`}>{pins.map(({ row }) => { const place = placeOf(row.values[property.id]); return <div key={row.id} role="listitem" data-row={row.id}><MapPin size={16} aria-hidden/><div><button type="button" className="databaseRowTitle" onClick={() => { setChosen([row.id]); setCamera(current => current && clamp({ ...current, cx: place.lon! + 180, cy: 90 - place.lat!, k: Math.max(current.k, minK * 8) })); }}><RowIcon row={row}/>{name(row)}</button><small>{[place.name, place.address].filter(Boolean).join(', ')}</small></div><button type="button" onClick={() => db.openRow(row)}>Open</button></div>; })}
      {elsewhere.length > 0 && <details><summary>Not on the map ({elsewhere.length})</summary>{elsewhere.map(row => { const place = placeOf(row.values[property.id]); return <div key={row.id} role="listitem" data-row={row.id}><button type="button" className="databaseRowTitle" onClick={() => db.openRow(row)}>{name(row)}</button><small>{[place.name, place.address].filter(Boolean).join(', ')}</small><button type="button" onClick={() => openMaps(place)}><ExternalLink size={13}/>Open in maps</button></div>; })}</details>}
      {empty.length > 0 && <details><summary>No place ({empty.length})</summary>{empty.map(row => <div key={row.id} role="listitem"><button type="button" className="databaseRowTitle" onClick={() => db.openRow(row)}>{name(row)}</button><RowValue row={row} property={property} placeholder="Add a place"/></div>)}</details>}
      <button type="button" className="databaseAddRow" aria-label="New row" onClick={() => void db.addRow({ edit: false }).then(result => { if (result?.pageId) db.openRow({ id: result.rowId || result.pageId, pageId: result.pageId, values: {} }); })}><Plus size={14}/>New</button>
      <small className="dbHint">Map outline drawn for LocalFlow, public domain (CC0). Nothing is loaded from the internet.</small></div>
  </div>;
}
