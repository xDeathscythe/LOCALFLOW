// Run after build:release. Read the actual desktop schema (including its overrides) in the hidden UI.
import assert from 'node:assert/strict';
import { openApp } from '../../tests/ui-harness.mjs';
import { everything, vocabulary } from './editor-fixture.mjs';
import './editor-setup.mjs';
const { Editor } = await import('@tiptap/core');
const { phoneSchema } = await import('@/editor/dom/schema');

for (const platform of ['mac', 'windows']) {
  const app = await openApp({ platform });
  try {
    const { page } = app;
    await app.section('notes');
    await page.waitForSelector('.notesPageTree');
    const note = await app.call('notes-create', { label: 'Phone compatibility', content: '' });
    await page.locator('.notesPageTreeRow', { hasText: note.label }).first().click();
    await page.waitForFunction(id => document.querySelector(`.richNoteEditor[data-note-id="${id}"] .noteProse`)?.editor, note.id);
    // Use the real editor's parser and serializer without executing buttons, embeds or meeting blocks.
    const source = await page.evaluate(input => {
      const editor = window.document.querySelector('.noteDocumentScroll .noteProse').editor;
      const doc = editor.schema.nodeFromJSON(input);
      doc.check();
      const document = doc.toJSON();
      const fields = types => Object.values(types).map(type => [type.name, Object.keys(type.spec.attrs ?? {})]);
      return { document, content: editor.markdown.serialize(document), nodes: fields(editor.schema.nodes), marks: fields(editor.schema.marks) };
    }, everything);
    const phone = new Editor({ element: null, extensions: phoneSchema(), content: source.document });
    const used = vocabulary(everything);
    for (const kind of ['nodes', 'marks']) for (const [name, fields] of source[kind]) {
      assert(used.has(name), `Missing desktop fixture: ${name}`);
      assert.deepEqual(Object.keys(phone.schema[kind][name].spec.attrs ?? {}), fields, name);
    }
    phone.commands.insertContentAt(phone.state.doc.content.size - 1, ' Edited');
    source.document.content.at(-1).content[0].text += ' Edited';
    const saved = await app.call('notes-save', { ...note, content: phone.getMarkdown(), document: phone.getJSON() });
    const read = await app.call('notes-read', saved.id);
    assert.deepEqual(read.document, source.document);
    assert.equal(read.content, source.content + ' Edited');
    phone.destroy();
    console.log(platform, 'desktop → phone → saved desktop page unchanged except the edited paragraph');
  } finally { await app.close(); }
}
