import { Plus, X } from 'lucide-react';
import { languageName, meetingLanguages } from '../lib/meetings';

// The languages spoken in a meeting. Nothing chosen means that every language is possible.
export function MeetingLanguages({ value, onChange, disabled }: { value: string[]; onChange: (languages: string[]) => void; disabled?: boolean }) {
  return <div className="meetingLanguages">
    {value.map(code => <span className="meetingChip" key={code}>{languageName(code)}<button aria-label={`Remove ${languageName(code)}`} disabled={disabled} onClick={() => onChange(value.filter(item => item !== code))}><X size={12} /></button></span>)}
    <label className="meetingChip meetingChipAdd"><Plus size={13} />{value.length ? 'Add' : 'Any language'}
      <select aria-label="Add a spoken language" value="" disabled={disabled} onChange={event => { if (event.target.value) onChange([...value, event.target.value]); }}>
        <option value="">Choose a language</option>
        {meetingLanguages.filter(({ code }) => !value.includes(code)).map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
      </select>
    </label>
  </div>;
}
export function LanguageSelect({ value, onChange, empty, label, disabled }: { value: string; onChange: (language: string) => void; empty: string; label: string; disabled?: boolean }) {
  return <select className="meetingSelect" aria-label={label} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
    <option value="">{empty}</option>
    {value && !meetingLanguages.some(({ code }) => code === value) && <option value={value}>{languageName(value)}</option>}
    {meetingLanguages.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
  </select>;
}
