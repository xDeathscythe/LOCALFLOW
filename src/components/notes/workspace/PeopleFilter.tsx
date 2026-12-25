import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

/** Search only pages that someone made, changed, was assigned to, was mentioned in or commented on. */
export function PeopleFilter({ value = [], change }: { value?: string[]; change: (people: string[] | undefined) => void }) {
  const [people, setPeople] = useState<string[]>([]);
  useEffect(() => { void window.localflow.notesCall('searchPeople').then(setPeople).catch(() => setPeople([])); }, []);
  const left = people.filter(name => !value.some(chosen => chosen.toLocaleLowerCase() === name.toLocaleLowerCase()));
  if (!people.length && !value.length) return null;
  return <>{left.length > 0 && <select aria-label="Person" value="" onChange={event => { if (event.target.value) change([...value, event.target.value]); }}><option value="">People…</option>{left.map(name => <option key={name} value={name}>{name}</option>)}</select>}
    {value.map(name => <button key={name} type="button" aria-pressed="true" aria-label={`Remove person ${name}`} onClick={() => { const next = value.filter(item => item !== name); change(next.length ? next : undefined); }}>{name}<X size={11}/></button>)}</>;
}
