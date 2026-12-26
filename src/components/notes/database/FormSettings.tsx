import { useForm } from './FormView';
import { colorLabel, colors } from './model';
import { Field, Pick, Switch, TextInput } from './ui';
/** What happens around the questions: the button, the thank-you page, closing. */
export function FormOptions() {
  const { db, form, save } = useForm();
  return <><section><h4>Submit button</h4><Field label="Text"><TextInput label="Submit button text" placeholder="Submit" value={form.submitLabel || ''} save={submitLabel => save({ submitLabel: submitLabel || undefined })}/></Field><Field label="Colour"><Pick label="Submit button colour" value={form.submitColor || 'default'} options={colors.map(color => ({ value: color, label: colorLabel(color), icon: <i className="dbSwatch" data-color={color}/> }))} change={submitColor => save({ submitColor })}/></Field></section>
    <section><h4>After sending</h4><Field label="Title"><TextInput label="Thank-you title" placeholder="Thank you" value={form.doneTitle || ''} save={doneTitle => save({ doneTitle: doneTitle || undefined })}/></Field><Field label="Text" stacked><TextInput label="Thank-you text" multiline placeholder="Your answer was saved." value={form.doneText || ''} save={doneText => save({ doneText: doneText || undefined })}/></Field><Switch label="Offer another answer" checked={form.again !== false} change={again => save({ again })}/></section>
    <section><h4>Answers</h4><Switch label="Closed" hint="Takes no more answers" checked={Boolean(form.closed)} change={closed => save({ closed })}/><p className="dbHint">Every answer becomes a row of this database. Automations with the trigger “A row is added” run for answers too.</p><button type="button" className="dbAdd" onClick={() => db.setSettings({ pane: 'automations' })}>Add an automation</button></section></>;
}
