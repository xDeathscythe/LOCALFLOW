import { useEffect, useState } from 'react';
import type { Editor, JSONContent } from '@tiptap/core';
import { FileText, LayoutTemplate } from 'lucide-react';
import type { DatabaseTemplate } from '../../../lib/database';
import { insertEntries, removeBlocks, targetBlocks } from './block-ops';
import { body, markdownOf, pagesFromBlocks, title, unchanged } from './block-pages';
import { pageDocument } from './page-document';
import { message } from './platform';
import { moveFocus, Popover, type Anchor } from './Popover';

// Turn into page in a database, made from one of its templates: properties and content of the template, then the block.
export async function databaseTemplates(databaseId: string): Promise<DatabaseTemplate[]> {
  const { database } = await window.localflow.notesDatabasePage({ id: databaseId, metadataOnly: true }); return database.templates || [];
}
export async function rowsFromTemplate(editor: Editor, databaseId: string, templateId: string, positions = targetBlocks(editor.state)) {
  const nodes = positions.map(pos => editor.state.doc.nodeAt(pos)!), pages: { id: string; label: string }[] = [];
  let { database: { revision } } = await window.localflow.notesDatabasePage({ id: databaseId, metadataOnly: true });
  for (const node of nodes) {
    const made = await window.localflow.notesDatabasePageAction({ id: databaseId, revision, action: 'add', label: title(node), templateId }); revision = made.revision; if (!made.pageId) throw new Error('The database did not make a page.'); pages.push({ id: made.pageId, label: title(node) });
    const extra = body(node); if (!extra.length) continue;
    // The template wrote its blocks first; the text of the block comes after them.
    const note = await window.localflow.notesRead(made.pageId), content = (pageDocument(editor, note).content || []).filter((block: JSONContent, index: number, all: JSONContent[]) => index < all.length - 1 || block.type !== 'paragraph' || block.content?.length), document = { type: 'doc', content: [...content, ...extra] };
    await window.localflow.notesSave({ ...note, document, content: markdownOf(editor, document.content), html: undefined });
  }
  // As with other pages, the blocks stay as links to their new pages.
  unchanged(editor, positions, nodes); const { tr, schema } = editor.state;
  for (let index = positions.length - 1; index >= 0; index--) { const steps = tr.mapping.maps.length; insertEntries(tr, positions[index], [{ node: schema.nodes.pageLink.create(pages[index]) }]); removeBlocks(tr, [tr.mapping.slice(steps).map(positions[index], 1)]); }
  editor.view.dispatch(tr); return pages;
}
/** The second step of Turn into › Page in…: a database with templates asks which one. */
export function TemplateChoice({ editor, database, anchor, close }: { editor: Editor; database: { id: string; label: string }; anchor: Anchor; close: () => void }) {
  const [templates, setTemplates] = useState<DatabaseTemplate[] | null>(null), [error, setError] = useState(''), positions = useState(() => targetBlocks(editor.state))[0];
  useEffect(() => { void databaseTemplates(database.id).then(setTemplates).catch(failure => setError(message(failure))); }, [database.id]);
  const run = (work: () => Promise<unknown>) => { setError(''); void work().then(close, failure => setError(message(failure))); };
  return <Popover anchor={anchor} label={`New page in ${database.label}`} role="menu" className="noteSmallMenu" close={close}><div onKeyDown={moveFocus}>
    <small>New page in {database.label || 'the database'}</small>
    <button type="button" role="menuitem" autoFocus onClick={() => run(() => pagesFromBlocks(editor, database.id, positions))}><FileText size={14}/><span>Blank page</span></button>
    {templates?.map(template => <button key={template.id} type="button" role="menuitem" onClick={() => run(() => rowsFromTemplate(editor, database.id, template.id, positions))}><LayoutTemplate size={14}/><span>{template.name || 'Template'}</span></button>)}
    {templates === null && !error && <p role="status">Loading templates…</p>}{error && <p role="alert">{error}</p>}</div></Popover>;
}
