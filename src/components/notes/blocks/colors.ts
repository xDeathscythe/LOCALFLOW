import type { Editor } from '@tiptap/core';
import { CellSelection } from '@tiptap/pm/tables';
import { blockTones } from '../block-appearance';
import { BlockSelection, setBlockAttribute, targetBlocks } from './block-ops';
import { highlight, textColors } from './marks';

export type ColorAction = { id: string; label: string; tone: string; kind: 'text' | 'background' };
const title = (text: string) => text[0].toUpperCase() + text.slice(1);
export const colorActions: ColorAction[] = [...blockTones.map(tone => ({ id: `text-${tone}`, label: `${title(tone)} text`, tone, kind: 'text' as const })), ...blockTones.map(tone => ({ id: `background-${tone}`, label: `${title(tone)} background`, tone, kind: 'background' as const }))];
/** Selected words get the color themselves; otherwise the whole block does. */
export function applyColor(editor: Editor, id: string, whole = false) {
  const action = colorActions.find(value => value.id === id); if (!action) return false;
  try { localStorage.setItem('localflow.notes.last-color', id); } catch { /* Only a convenience. */ }
  const { selection } = editor.state;
  if (selection instanceof CellSelection) { const { tr } = editor.state; selection.forEachCell((_cell, pos) => { tr.setNodeAttribute(pos, action.kind === 'text' ? 'textTone' : 'tone', action.tone === 'default' && action.kind === 'text' ? null : action.tone); }); editor.view.dispatch(tr); return true; }
  if (!whole && !selection.empty && !(selection instanceof BlockSelection) && 'text' in editor.schema.nodes) {
    const chain = editor.chain().focus();
    return (action.kind === 'text' ? action.tone === 'default' ? chain.unsetColor() : chain.setColor(textColors[action.tone]) : action.tone === 'default' ? chain.unsetBackgroundColor() : chain.setBackgroundColor(highlight(action.tone))).run();
  }
  if (!targetBlocks(editor.state).length) return false;
  return setBlockAttribute(editor, action.kind === 'text' ? 'textTone' : 'tone', action.kind === 'text' && action.tone === 'default' ? null : action.tone);
}
export const lastColor = () => { try { return localStorage.getItem('localflow.notes.last-color') || ''; } catch { return ''; } };
