import type { Editor, JSONContent } from '@tiptap/core';
import type { ActionEffect, Binding, DatabaseAction } from '../../../lib/database';
import { dateKey } from '../../../lib/dates';
import { bridgeOf, openPage } from './bridge';
import { openLink } from './image';
import { localUser } from './pages';
import { callNotes, missingMethod } from './platform';

type Question = { message: string; confirmLabel?: string; cancelLabel?: string };
type Ask = (question: Question) => Promise<boolean>;
type Result = { effects?: ActionEffect[]; confirm?: Question };

/** @today, @now and @me in a template become the values at the moment of use; block ids are made new. */
export function fillTemplate(content: JSONContent[], now = new Date()): JSONContent[] {
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const visit = (node: JSONContent): JSONContent => {
    const attrs = node.attrs ? { ...node.attrs } : undefined; if (attrs?.blockId) delete attrs.blockId; if (attrs?.comments) delete attrs.comments;
    if (node.type === 'mention' && attrs?.template) return { type: 'mention', attrs: attrs.template === 'me' ? { kind: 'person', label: localUser().name } : { kind: 'date', value: { start: dateKey(now) + (attrs.template === 'now' ? `T${time}` : '') } } };
    return { ...node, ...(attrs ? { attrs } : {}), ...(node.content ? { content: node.content.map(visit) } : {}), ...(node.marks ? { marks: node.marks.filter(mark => mark.type !== 'comment') } : {}) };
  };
  return content.map(visit);
}
export function notice(message: string) {
  let host = document.querySelector<HTMLElement>('.noteNotices'); if (!host) { host = document.createElement('div'); host.className = 'noteNotices'; host.setAttribute('role', 'status'); document.body.append(host); }
  const item = document.createElement('div'); item.textContent = message; host.append(item); setTimeout(() => item.remove(), 4000);
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const host = document.createElement('div'); host.className = 'noteConfetti'; host.setAttribute('aria-hidden', 'true');
  const colors = ['--note-red', '--note-orange', '--note-yellow', '--note-green', '--note-blue', '--note-purple'];
  for (let index = 0; index < 90; index++) { const piece = document.createElement('i'); piece.style.cssText = `left:${Math.random() * 100}%;background:var(${colors[index % colors.length]});animation-delay:${Math.random() * .5}s;--drift:${Math.random() * 240 - 120}px;--turn:${Math.random() * 1080 - 540}deg`; host.append(piece); }
  document.body.append(host); setTimeout(() => host.remove(), 3500);
}
const text = (values: Record<string, Binding>) => String(Object.values(values).find(value => typeof value.value === 'string')?.value || '');
/** Actions that need no database run without the store as well. */
async function runHere(actions: DatabaseAction[], ask: Ask): Promise<ActionEffect[] | null> {
  const effects: ActionEffect[] = [];
  for (const action of actions) {
    if (action.type === 'confirm') { if (!await ask({ message: action.message, confirmLabel: action.confirmLabel, cancelLabel: action.cancelLabel })) return null; }
    else if (action.type === 'insert_blocks') effects.push({ type: 'insert_blocks', position: action.position, content: action.content });
    else if (action.type === 'open') effects.push({ type: 'open', pageId: action.pageId, url: action.url });
    else if (action.type === 'notify') effects.push({ type: 'notify', message: action.message });
    else if (action.type === 'confetti') effects.push({ type: 'confetti' });
    else if (action.type === 'mail') effects.push({ type: 'mail', url: `mailto:${encodeURIComponent(action.to)}?${new URLSearchParams({ ...(action.subject ? { subject: action.subject } : {}), ...(action.message ? { body: action.message } : {}) }).toString().replaceAll('+', '%20')}` });
    else if (action.type === 'add_row' && action.databaseId) await window.localflow.notesDatabaseAddRow({ id: action.databaseId, label: text(action.values) || undefined, templateId: action.templateId });
    else throw new Error(`The action “${action.type.replace(/_/g, ' ')}” is not available here.`);
  }
  return effects;
}
export async function runButton(editor: Editor, pos: number, size: number, actions: DatabaseAction[], ask: Ask) {
  const pageId = bridgeOf(editor).noteId; let effects: ActionEffect[] | null;
  try {
    if (!pageId) throw new Error('Unknown notes operation.');
    let result = await callNotes<Result>('runActions', { pageId, actions });
    if (result.confirm) { if (!await ask(result.confirm)) return; result = await callNotes<Result>('runActions', { pageId, actions, confirmed: true }); }
    effects = result.effects || [];
  } catch (failure) { if (!missingMethod(failure)) throw failure; effects = await runHere(actions, ask); }
  if (!effects) return;
  // Slack messages and mails to send wait in the store; the host sends them now instead of at its next tick.
  if (actions.some(action => action.type === 'slack' || (action.type === 'mail' && action.send))) void callNotes('databaseTickNow', {}).catch(() => {});
  let below = pos + size;
  for (const effect of effects) {
    if (effect.type === 'insert_blocks') {
      const content = fillTemplate(effect.content), at = effect.position === 'above' ? pos : effect.position === 'below' ? below : effect.position === 'top' ? 0 : editor.state.doc.content.size, before = editor.state.doc.content.size;
      editor.chain().insertContentAt(at, content, { updateSelection: false }).run(); const added = editor.state.doc.content.size - before;
      if (effect.position === 'above' || effect.position === 'top') pos += added; if (effect.position !== 'bottom') below += added;
    }
    if (effect.type === 'open') { if (effect.pageId) openPage(editor, effect.pageId); else if (effect.url) openLink(effect.url); }
    if (effect.type === 'notify') notice(effect.message); if (effect.type === 'mail') openLink(effect.url); if (effect.type === 'confetti') confetti();
  }
}
