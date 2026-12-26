import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { AiBuild, BuiltDatabase, BuiltForm, BuiltFormula } from '../../lib/features-ai';
import { errorText } from './ai';
import { useOutsideEscape } from '../notes/blocks/escape';

const texts = { database: { title: 'Build a database', hint: 'Describe what you want to keep track of, for example: job applications with company, status, date and notes.', apply: 'Create database' }, formula: { title: 'Write a formula', hint: 'Describe the result, for example: days until Due, or “late” when it has passed.', apply: 'Add as a property' }, form: { title: 'Build a form', hint: 'Describe who fills it in and what you need to know.', apply: 'Add form view' } };
/** Describe, look at the proposal, change it in words, then apply. Nothing is made before that. */
export function BuildDialog({ kind, databaseId, parentId, parentTitle, propertyId, start = '', close, done }: { kind: AiBuild['kind']; databaseId?: string; parentId?: string; parentTitle?: string; /** put a formula into this property */ propertyId?: string; start?: string; close: () => void; done: (id: string, undoId?: string) => void }) {
  const [prompt, setPrompt] = useState(start), [value, setValue] = useState<AiBuild['value'] | null>(null), [busy, setBusy] = useState(''), [error, setError] = useState(''), request = useRef(''), dialog = useRef<HTMLDivElement>(null), opener = useRef(document.activeElement as HTMLElement | null), text = texts[kind];
  useEffect(() => () => { if (request.current) void window.localflow.notesCall('aiCancel', { requestId: request.current }); opener.current?.focus?.(); }, []);
  const build = async () => { setBusy('build'); setError(''); request.current = crypto.randomUUID(); try { setValue(await window.localflow.notesCall('aiBuild', { kind, prompt, databaseId, current: value ?? undefined, requestId: request.current })); setPrompt(''); } catch (failure) { setError(errorText(failure)); } finally { request.current = ''; setBusy(''); } };
  // A pressed button is disabled while AI works and would drop the focus out of the dialog.
  useEffect(() => { if (!busy && dialog.current && !dialog.current.contains(document.activeElement)) (dialog.current.querySelector<HTMLElement>('button.primary:not(:disabled)') || dialog.current.querySelector<HTMLElement>('textarea'))?.focus(); }, [busy]);
  const apply = async () => { setBusy('apply'); setError(''); try { const result = await window.localflow.notesCall('aiBuildApply', { kind, value, databaseId, parentId, propertyId } as AiBuild & { databaseId?: string }); done(result.id, result.undoId); } catch (failure) { setError(errorText(failure)); setBusy(''); } };
  const database = kind === 'database' ? value as BuiltDatabase | null : null, formula = kind === 'formula' ? value as BuiltFormula | null : null, form = kind === 'form' ? value as BuiltForm | null : null;
  useOutsideEscape(dialog, close, !busy);
  return createPortal(<div className="aiShade" onMouseDown={event => { if (event.target === event.currentTarget && !busy) close(); }}><div ref={dialog} tabIndex={-1} className="aiDialog" role="dialog" aria-modal="true" aria-label={text.title} onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
    if (event.key === 'Tab') { const controls = [...dialog.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,select')], edge = event.shiftKey ? controls[0] : controls.at(-1); if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? controls.at(-1) : controls[0])?.focus(); } }
  }}>
    <header><h3>{text.title}</h3><button aria-label="Close" onClick={close}><X size={15} /></button></header>
    {!value && <p>{text.hint}</p>}
    {database && <section className="aiPreview" aria-label="Proposal"><strong>{database.title}</strong><p>{database.description}</p><table><thead><tr><th>Property</th><th>Type</th><th>Options or formula</th></tr></thead><tbody>{database.properties.map(item => <tr key={item.name}><td>{item.name}</td><td>{item.type.replaceAll('_', ' ')}</td><td>{item.formula || item.options.join(', ')}</td></tr>)}</tbody></table><small>Views: {database.views.map(view => `${view.name} (${view.type})`).join(', ') || 'Table'}{database.rows.length ? ` · ${database.rows.length} example rows` : ''}{parentTitle ? ` · in “${parentTitle}”` : ''}</small></section>}
    {formula && <section className="aiPreview" aria-label="Proposal"><strong>{formula.name}</strong><pre>{formula.expression}</pre><p>{formula.explanation}</p>{formula.check?.error ? <p role="alert">{formula.check.error}</p> : formula.check?.display !== undefined && <small>First row: {formula.check.display || 'empty'}</small>}</section>}
    {form && <section className="aiPreview" aria-label="Proposal"><strong>{form.title}</strong><p>{form.description}</p><ol>{form.questions.map(question => <li key={question.property}>{question.title}{question.required && ' *'}<small> {question.property}</small></li>)}</ol></section>}
    <form onSubmit={event => { event.preventDefault(); void build(); }}><textarea autoFocus rows={3} aria-label={value ? 'What to change' : 'Description'} placeholder={value ? 'What should be different?' : 'Describe it…'} value={prompt} disabled={Boolean(busy)} onChange={event => setPrompt(event.target.value)} />
      {error && <div className="errorBox" role="alert">{error}</div>}
      <div className="aiButtons">{value && <button type="button" className="primary" disabled={Boolean(busy) || Boolean(formula?.check?.error)} onClick={() => void apply()}>{busy === 'apply' ? 'Working…' : propertyId ? 'Use this formula' : text.apply}</button>}<button className={value ? '' : 'primary'} disabled={Boolean(busy) || !prompt.trim()}>{busy === 'build' ? 'Writing…' : value ? 'Change the proposal' : 'Show a proposal'}</button><button type="button" onClick={close}>Cancel</button></div></form>
  </div></div>, document.body);
}
