// The whole way of an import on a made-up Notion workspace, in both export forms: nothing may be lost.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { notionExport, writeNotionZip } from './fixtures/notion-export.mjs';
import { zipFiles } from '../host/notes/import/files.mjs';
import { readNotionExport } from '../host/notes/notion-import.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-import-')), flatten = items => items.flatMap(item => [item, ...flatten(item.children || [])]);
const value = (database, row, name) => row.values[database.properties.find(property => property.name === name)?.id];
try {
  for (const [form, options] of [['html', {}], ['html', { parts: 3 }], ['html', { folders: false }], ['markdown', {}], ['markdown', { parts: 2 }], ['markdown', { folders: false }], ['markdown', { all: false }]]) {
    const name = `${form} ${JSON.stringify(options)}`, { files, expected, ids } = notionExport(form, options), zip = join(directory, `${Date.now()}.zip`);
    await writeNotionZip(zip, files, options);
    const source = zipFiles([zip]), bundle = readNotionExport(source, 'a'.repeat(32)); source.close();
    const items = flatten(bundle.items), byId = new Map(items.map(item => [item.id, item])), { report } = bundle;
    const parents = new Map(items.flatMap(item => (item.children || []).map(child => [child.id, item])));
    const debug = () => `${name}\n${JSON.stringify(report, null, 1)}`;
    assert.equal(report.databases, expected.databases, debug()); assert.equal(report.rows, expected.rows, debug()); assert.equal(report.assets, expected.files, debug()); assert.equal(report.pages, expected.pages, debug());
    assert.equal(items.filter(item => item.kind === 'note').length, expected.pages, debug()); assert.equal(new Set(items.map(item => item.id)).size, items.length);
    for (const title of expected.titles) assert(items.some(item => item.label === title), `${name}: ${title}`);
    // Hierarchy, also between two pages of the same name.
    const parent = (child, above) => assert.equal(parents.get(ids(child))?.id, ids(above), `${name}: ${child} in ${above}`);
    parent('long', 'home'); parent('projects', 'home'); parent('tasks', 'home'); parent('dup-a', 'home'); if (options.folders !== false) { parent('deep', 'long'); parent('deeper', 'deep'); } parent('dup-a-child', 'dup-a'); parent('dup-b-child', 'dup-b');
    assert.equal(parents.get(ids('home')).label, 'Private & Shared'); assert.equal(parents.get(ids('notes/日記')).label, 'Team space');
    // Databases: every row with its page, values and links.
    const projects = byId.get(ids('projects')).database, tasks = byId.get(ids('tasks')).database, type = (database, name) => database.properties.find(property => property.name === name)?.type;
    assert.equal(projects.rows.length, 4); assert.equal(tasks.rows.length, 3); for (const row of [...projects.rows, ...tasks.rows]) assert(byId.get(row.pageId), name);
    const website = projects.rows.find(row => row.pageId === ids('projects/Website')), second = projects.rows.find(row => row.pageId === ids('projects/Веб сајт, друга фаза')), untitled = projects.rows.find(row => row.pageId === ids('projects/'));
    assert(website && second && untitled, debug()); assert.equal(type(projects, 'Budget'), 'number'); assert.equal(value(projects, website, 'Budget'), 1200.5); assert.equal(value(projects, untitled, 'Budget'), -3); assert.equal(projects.properties.find(property => property.name === 'Budget').numberFormat, 'USD');
    assert.deepEqual(value(projects, website, 'Due'), { start: '2026-12-25', end: null }); assert.deepEqual(value(projects, second, 'Due'), { start: '2027-01-05T10:30', end: '2027-01-06T16:00' });
    assert.equal(type(projects, 'Status'), 'status'); assert.equal(value(projects, website, 'Status'), 'Done'); assert.equal(type(projects, 'Tags'), 'multi_select'); assert.deepEqual(value(projects, website, 'Tags'), ['web', 'design']); assert.deepEqual(value(projects, second, 'Owner').map(person => person.name), ['Mira Example', 'Jon Sample']);
    assert.equal(type(projects, 'Done'), 'checkbox'); assert.equal(value(projects, website, 'Done'), true); assert.equal(value(projects, second, 'Done'), false); assert.equal(value(projects, website, 'Note'), 'First line\nSecond line, with comma'); assert.equal(value(projects, website, 'Link'), 'https://example.com/site?a=1&b=2');
    assert.equal(type(projects, 'Files'), 'files'); assert.match(value(projects, website, 'Files')[0].url, /^localflow-asset:\/\/a{32}\/.*spec\.pdf$/); assert.equal(value(projects, website, 'Files')[0].name, 'spec.pdf');
    assert.equal(type(projects, 'Tasks'), 'relation', debug()); assert.deepEqual(value(projects, website, 'Tasks'), [ids('tasks/Write copy'), ids('tasks/Write copy#2')]); assert.equal(projects.properties.find(property => property.name === 'Tasks').target, ids('tasks'));
    const mirror = projects.properties.find(property => property.name === 'Tasks').inverse; assert.equal(tasks.properties.find(property => property.id === mirror)?.name, 'Project', debug()); assert.deepEqual(Object.keys(tasks.subitems || {}), ['parent', 'children'], debug());
    assert.equal(value(projects, website, 'Score'), 42); assert.equal(value(tasks, tasks.rows.find(row => row.pageId === ids('tasks/Write copy')), 'Hours'), 3.5); assert.equal(value(tasks, tasks.rows.find(row => row.pageId === ids('tasks/Write copy#2')), 'Hours'), 1, 'equal titles keep their own values');
    assert(report.lost.some(text => /Score/.test(text)) === (form === 'html'), debug()); assert(report.lost.some(text => /never contains the views/.test(text)));
    if (form === 'html') { assert.deepEqual(projects.properties.find(property => property.name === 'Tags').options, [{ name: 'web', color: 'blue' }, { name: 'design', color: 'pink' }]); assert.equal(type(tasks, 'ID'), 'unique_id'); assert.equal(tasks.nextUniqueId, 4); assert.equal(type(tasks, 'Created'), 'created_time'); assert(tasks.rows[0].createdAt); assert.equal(projects.description, 'Everything we work on'); }
    // Page bodies.
    const home = byId.get(ids('home')), body = home.html, text = home.content, plain = body.replace(/<(\w+)((?:\s[\w-]+(?:="[^"]*")?)+)>/g, (_, tag, list) => `<${tag} ${[...list.matchAll(/[\w-]+(?:="[^"]*")?/g)].map(match => match[0]).sort((a, b) => Number(/^data-type/.test(b)) - Number(/^data-type/.test(a)) || a.localeCompare(b)).join(' ')}>`), has = (part, message = part) => assert(plain.includes(part), `${name}: ${message}\n${body}`);
    for (const part of ['<h1>Heading one', '<strong>bold</strong>', '<em>italic</em>', '<del>gone</del>', '<code>code</code>', 'https://example.com/x_(y)', 'Nested', 'Open task', 'data-checked="true"', 'Hidden text', 'Under the heading', 'data-type="callout"', '💡', '<strong>this</strong>', 'Quoted words', 'language-', 'return "$x$ &lt;b&gt;"', 'data-type="block-math" data-latex="E = mc^2 \\cdot \\frac{a}{b}"', 'data-type="inline-math" data-latex="x^2 + y_1"', '<hr', 'https://example.com/article', 'An article', 'youtube.com/watch?v=abc123', 'spec.pdf', 'A caption', 'Apple|Pear', 'Left column', 'Right column', 'Shared text', 'December 24, 2026 6:00 PM', 'Mira Example', `localflow-note://${ids('notes/日記')}`, `localflow-note://${ids('long')}`, `localflow-note://${ids('dup-a')}`, `localflow-note://${ids('dup-b')}`, `data-type="database-embed" data-id="${ids('tasks')}"`]) has(part);
    assert(!/<script|<style|cdnjs|checkbox-on|class="katex/.test(body), name); assert.equal((body.match(/localflow-asset:/g) || []).length, 3, `${name}: files on the page`); has(encodeURIComponent('photo ü.png')); has(encodeURIComponent('звук.mp3'));
    if (form === 'html') { for (const part of ['data-type="columns"', 'data-column-width="50"', 'color: #d44c47', 'background-color:', 'data-block-tone="gray"', 'data-type="bookmark"', 'data-url="https://example.com/article"', 'data-description="What it is about"', 'data-type="embed"', 'data-icon="💡"', 'data-type="page-link"', 'data-kind="date"', 'data-heading-level="2"', '<summary']) has(part); assert.equal(home.presentation.iconText, '🏠'); assert.equal(home.presentation.coverPosition, 30); assert.match(home.presentation.cover, /cover\.png$/); assert.deepEqual(home.comments, [{ text: 'Please check this', author: 'Jon Sample', time: 'December 1, 2026' }]); assert(byId.get(ids('deeper')).html.includes(`localflow-note://${ids('home')}#block-`)); }
    has('data-icon="💡"'); assert(text.includes('```') && text.includes('Hidden text') && text.includes('| Apple\\|Pear | 3 |'), `${name}\n${text}`);
    assert(byId.get(ids('tasks/Write copy')).content.includes('First page') && byId.get(ids('tasks/Write copy#2')).content.includes('Second page')); assert.equal(byId.get(ids('tasks/Write copy')).content.includes('Priority'), false, 'property lines are values, not text');
    assert.equal(report.missingLinks.length, 0, debug());
  }
  console.log('NOTES_IMPORT_OK: both Notion export forms, parts, flat exports; pages, rows, values, relations, files and blocks are complete');
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
