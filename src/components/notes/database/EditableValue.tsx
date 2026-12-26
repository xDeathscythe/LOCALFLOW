// A value that turns into its editor when it is clicked. Used on cards, in lists, on the row page and in forms.
import { useState } from 'react';
import type { NotesDatabase, Property, PropertyOption } from '../../../lib/database';
import { openLink } from './api';
import { editable, valueText, type Person } from './model';
import { anchorOf, type Anchor } from './ui';
import { ValueEditor } from './editors';
import { ValueView } from './values';

import type { CellAddress } from './fieldDraft';
export type EditableProps = { cell?: CellAddress; property: Property; value: unknown; save: (value: unknown) => void; related?: NotesDatabase[]; persons?: Person[]; disabled?: boolean; error?: string; run?: () => void; saveOptions?: (options: PropertyOption[], renamed?: { from: string; to: string }) => void; openPage?: (id: string) => void; placeholder?: string; label?: string };
export function EditableValue({ cell, property, value, save, related, persons, disabled, error, run, saveOptions, openPage, placeholder = 'Empty', label = property.name }: EditableProps) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  if (property.type === 'button') return <button type="button" className="dbRunButton" data-color={property.buttonColor} disabled={disabled || !property.actions?.length || !run} title={property.actions?.length ? property.warning : 'Add an action to this button first'} onClick={event => { event.stopPropagation(); run?.(); }}>{property.buttonLabel || property.name}</button>;
  if (property.type === 'checkbox') return <input type="checkbox" aria-label={label} checked={Boolean(value)} disabled={disabled || property.readonly} onClick={event => event.stopPropagation()} onChange={event => save(event.target.checked)}/>;
  if (property.type === 'status' && property.statusDisplay === 'checkbox') { const options = property.options || [], done = options.find(option => option.name === value)?.group === 'complete'; return <label className="dbStatusCheck" data-done={done || undefined} onClick={event => event.stopPropagation()}><input type="checkbox" aria-label={label} checked={done} disabled={disabled} onChange={() => save((done ? options.find(option => (option.group || 'todo') === 'todo') : options.find(option => option.group === 'complete'))?.name ?? null)}/><span>{String(value ?? '')}</span></label>; }
  const view = <ValueView property={property} value={value} related={related} openLink={openLink} openPage={openPage}/>, text = valueText(property, value, related);
  if (error) return <span className="dbValueError" title={error}>{text || 'Error'} <small>{error}</small></span>;
  if (!editable(property)) return <span className="dbStatic" title={property.warning || text || undefined}>{text ? view : <span className="dbEmpty">{property.type === 'formula' || property.type === 'rollup' ? '' : placeholder}</span>}</span>;
  const empty = !text && !(Array.isArray(value) && value.length);
  return <><span role="button" tabIndex={disabled ? -1 : 0} aria-label={`${label}: ${text || 'empty'}`} aria-disabled={disabled} className="dbEditable" data-open={Boolean(anchor) || undefined} onClick={event => { event.stopPropagation(); if (!disabled) setAnchor(anchorOf(event)); }} onKeyDown={event => { if ((event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) { event.preventDefault(); event.stopPropagation(); if (!disabled) setAnchor(anchorOf(event)); } }}>{empty ? <span className="dbEmpty">{placeholder}</span> : view}</span>
    {anchor && <ValueEditor cell={cell} property={property} value={value} anchor={anchor} save={save} close={() => setAnchor(null)} related={related} persons={persons} saveOptions={saveOptions} openPage={openPage}/>}</>;
}
