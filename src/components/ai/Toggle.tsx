import { useEffect, useState } from 'react';

/** A switch that answers at once and falls back when saving fails. */
export function Toggle({ label, hint, checked, change, disabled }: { label: string; hint?: string; checked: boolean; change: (value: boolean) => Promise<unknown> | void; disabled?: boolean }) {
  const [value, setValue] = useState(checked);
  useEffect(() => setValue(checked), [checked]);
  return <label className="settingToggle"><input type="checkbox" checked={value} disabled={disabled} onChange={event => { const next = event.target.checked; setValue(next); void Promise.resolve(change(next)).then(result => { if (result === false) setValue(checked); }); }} /><span>{label}{hint && <small role={hint.startsWith('Running') ? 'status' : undefined}>{hint}</small>}</span></label>;
}
