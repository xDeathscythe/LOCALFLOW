// A page written on the computer survives the phone, and the other way round.
import assert from 'node:assert/strict';
import './editor-setup.mjs';
import { everything, markdown, vocabulary } from './editor-fixture.mjs';

const { Editor, getSchema, createDocument } = await import('@tiptap/core');
const { noteSchema } = await import('~/src/components/notes/note-schema');
const { phoneSchema } = await import('@/editor/dom/schema');
const view = () => { throw new Error('Views are not drawn here.'); };
const phoneViews = Object.fromEntries(['taskItem', 'details', 'detailsContent', 'image', 'pageIcon', 'databaseEmbed', 'syncedBlock', 'attachment'].map(name => [name, view]));
const open = (extensions, content, contentType) => new Editor({ element: null, extensions, content, contentType });
const desktop = (...page) => open(noteSchema(), ...page), phone = (...page) => open(phoneSchema(phoneViews), ...page);

// The same blocks and marks, in the same order, with the same attributes and rules.
const shape = extensions => { const schema = getSchema(extensions), describe = type => ({ name: type.name, content: type.spec.content, group: type.spec.group, marks: type.spec.marks, atom: type.spec.atom, attrs: Object.fromEntries(Object.entries(type.spec.attrs ?? {}).map(([name, value]) => [name, value.default])) }); return [Object.values(schema.nodes).map(describe), Object.values(schema.marks).map(describe)]; };
assert.deepEqual(shape(phoneSchema(phoneViews)), shape(noteSchema()));

// The fixture leaves nothing out.
const [nodes, marks] = shape(noteSchema()), used = vocabulary(everything);
const missing = [...nodes, ...marks].flatMap(({ name, attrs }) => [name, ...Object.keys(attrs).map(attribute => `${name}.${attribute}`)]).filter(name => !used.has(name));
const DEFAULT_ONLY = ['link.target', 'link.rel', 'link.class'];   // the desktop never sets these
const COMMON = /\.(tone|textTone|blockId|comments)$/;                       // one shared definition; covered by the blocks that carry it
assert.deepEqual(missing.filter(name => !DEFAULT_ONLY.includes(name) && !COMMON.test(name)), [], 'editor-fixture.mjs needs these');

const saved = desktop(everything, 'json'), page = saved.getJSON(), onPhone = phone(page, 'json');
assert.deepEqual(onPhone.getJSON(), page, 'JSON is unchanged');
assert.equal(JSON.stringify(onPhone.getJSON()), JSON.stringify(page), 'and so is the order of its keys, which the revision depends on');
assert.equal(onPhone.getMarkdown(), saved.getMarkdown(), 'the same Markdown');
assert.deepEqual(desktop(onPhone.getJSON(), 'json').getJSON(), page, 'back on the computer');

// A real edit must not normalize unrelated blocks, attributes, marks or Markdown.
onPhone.commands.insertContentAt(onPhone.state.doc.content.size - 1, ' More');
const expected = structuredClone(page);
expected.content.at(-1).content[0].text += ' More';
assert.equal(JSON.stringify(onPhone.getJSON()), JSON.stringify(expected));
assert.equal(onPhone.getMarkdown(), saved.getMarkdown() + ' More');

// Pages that only exist as Markdown or as imported HTML open as the same blocks.
assert.deepEqual(phone(markdown, 'markdown').getJSON(), desktop(markdown, 'markdown').getJSON());
assert.equal(phone(markdown, 'markdown').getMarkdown(), desktop(markdown, 'markdown').getMarkdown());
const html = saved.getHTML();
assert.deepEqual(createDocument(html, onPhone.schema).toJSON(), createDocument(html, saved.schema).toJSON());

// A block from a newer desktop is noticed instead of being dropped.
assert.throws(() => getSchema(phoneSchema()).nodeFromJSON({ type: 'doc', content: [{ type: 'hologram' }] }), /Unknown node type/);
console.log(`EDITOR_SCHEMA_OK: ${nodes.length} blocks and ${marks.length} marks, unchanged both ways`);
process.exit(0);
