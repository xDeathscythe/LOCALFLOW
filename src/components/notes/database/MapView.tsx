// Places as a list with links to a map. A drawn map needs picture tiles from a server and would tell it every place.
import { useEffect } from 'react';
import { ExternalLink, MapPin, Plus } from 'lucide-react';
import { RowValue } from './Card';
import { openMaps } from './editors';
import { placeOf, plainText, titleOf } from './model';
import { addProperty } from './properties';
import { RowIcon } from './values';
import { useDb } from './useDatabase';
export function MapView() {
  const db = useDb(), property = db.database.properties.find(value => value.id === db.view.map?.property) || db.database.properties.find(value => value.type === 'place'), title = titleOf(db.database); useEffect(() => { db.setOrder(db.rows); }, [db.rows]);
  if (!property) return <div className="dbNotice"><p>This view needs a place property.</p>{!db.locked && <button type="button" onClick={() => { const place = addProperty(db, 'place'); void db.saveView({ map: { property: place.id } }); }}>Add a place property</button>}</div>;
  const shown = db.properties.filter(value => value.id !== title.id && value.id !== property.id), known = db.rows.filter(row => { const place = placeOf(row.values[property.id]); return place.name || place.address || place.lat !== undefined; }), empty = db.rows.filter(row => !known.includes(row));
  return <div className="dbPlaces" role="list" aria-label={`Places by ${property.name}`}>{known.map(row => { const place = placeOf(row.values[property.id]); return <div key={row.id} role="listitem" data-row={row.id}><MapPin size={16} aria-hidden/><div><button type="button" className="databaseRowTitle" onClick={() => db.openRow(row)}><RowIcon row={row}/>{plainText(row.values[title.id]) || 'Untitled'}</button><small>{[place.name, place.address].filter(Boolean).join(', ')}{place.lat !== undefined && ` ${place.lat.toFixed(4)}, ${place.lon?.toFixed(4)}`}</small><span className="dbTags">{shown.map(value => <RowValue key={value.id} row={row} property={value} placeholder={value.name}/>)}</span></div><button type="button" onClick={() => openMaps(place)}><ExternalLink size={13}/>Open in maps</button></div>; })}
    {empty.length > 0 && <details><summary>No place ({empty.length})</summary>{empty.map(row => <div key={row.id} role="listitem"><button type="button" className="databaseRowTitle" onClick={() => db.openRow(row)}>{plainText(row.values[title.id]) || 'Untitled'}</button><RowValue row={row} property={property} placeholder="Add a place"/></div>)}</details>}<button type="button" className="databaseAddRow" aria-label="New row" onClick={() => void db.addRow({ edit: false }).then(result => { if (result?.pageId) db.openRow({ id: result.rowId || result.pageId, pageId: result.pageId, values: {} }); })}><Plus size={14}/>New</button></div>;
}
