import type { MarkdownNote } from './workspace';

/**
 * The state of the editor after a save. What was typed meanwhile stays; a title or look that was changed elsewhere, in
 * the sidebar, a table or a template, is taken over, so that the next save does not put the old one back.
 */
export function afterSave(now: MarkdownNote, before: MarkdownNote, result: MarkdownNote, unchanged: boolean): MarkdownNote {
  // The store trims a title that is still being typed; that is no change from elsewhere.
  const label = now.label !== before.label || result.label === (before.label.trim() || 'Untitled') ? now.label : result.label;
  const presentation = now.presentation === before.presentation ? result.presentation : now.presentation;
  return unchanged ? { ...result, label } : { ...now, revision: result.revision, label, presentation };
}
