// The shapes of real exports (Notion HTML and Markdown, Evernote 10, Google Keep), rebuilt with made-up content: nothing
// they hold may be lost, and what cannot be taken over is named in the report.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evernoteShapes, keepShapes, longName, notionHtmlShapes, notionMarkdownShapes } from './fixtures/import-shapes.mjs';
import { writeNotionZip } from './fixtures/notion-export.mjs';
import { storedPath, zipFiles } from '../host/notes/import/files.mjs';
import { readNotionExport } from '../host/notes/notion-import.mjs';
import { readDocuments } from '../host/notes/import/documents.mjs';
import { notionIcon, notionIconNames } from '../host/notes/import/notion-icons.mjs';
import { icons } from 'lucide-react';

const flatten = items => items.flatMap(item => [item, ...flatten(item.children || [])]);
const memory = map => ({ names: [...map.keys()], size: name => Buffer.byteLength(map.get(name)), read: name => Buffer.from(map.get(name)), save: async () => {}, close() {} });
const directory = mkdtempSync(join(tmpdir(), 'localflow-shapes-'));
try {
  // Every Notion icon name points at an icon the interface can draw.
  for (const [slug, name] of Object.entries(notionIconNames)) assert(icons[name], `${slug} -> ${name}`);
  assert.equal(notionIcon('https://www.notion.so/icons/info-alternate_green.svg'), 'i:Info:green'); assert.equal(notionIcon('https://www.notion.so/icons/user-circle-filled_lightgray.svg'), 'i:CircleUser:gray'); assert.equal(notionIcon('https://example.com/a.svg'), null);

  // Notion HTML of 2025, read from a ZIP inside a ZIP as Notion delivers it.
  const html = notionHtmlShapes(), zip = join(directory, 'html.zip'); await writeNotionZip(zip, html.files, { parts: 2 });
  const source = zipFiles([zip]), bundle = readNotionExport(source, 'b'.repeat(32), { assetPath: storedPath }); source.close();
  const items = flatten(bundle.items), byId = new Map(items.map(item => [item.id, item])), garden = byId.get(html.ids.root), seeds = byId.get(html.ids.seeds), debug = () => JSON.stringify({ report: bundle.report, html: garden?.html }, null, 1);
  assert(garden && seeds, debug()); assert.equal(bundle.report.pages, 2, debug());
  assert.equal(garden.presentation.iconText, 'i:Lightbulb:yellow', debug()); assert(!garden.presentation.icon);
  assert.match(garden.html, new RegExp(`data-type="page-link"[^>]*data-id="${html.ids.seeds}"|data-id="${html.ids.seeds}"[^>]*data-type="page-link"`), 'sub-page block');
  assert.match(garden.html, /<aside[^>]*data-icon="i:Info:green"/, 'callout with Notion icon'); assert(!/notion\.so\/icons/.test(garden.html), 'no picture from Notion');
  assert.match(garden.html, /<p>Outer text block\.<\/p><p>Indented text block\.<\/p>/, debug()); assert(!/<p><\/p>/.test(garden.html), 'no empty paragraphs');
  assert(garden.html.includes(`localflow-note://${html.ids.seeds}#block-${html.ids.heading}`), 'block link from the link text'); assert.match(seeds.html, new RegExp(`data-block-id="${html.ids.heading}"`));
  assert.match(garden.html, /data-type="taskItem"[^>]*data-checked="true"|data-checked="true"[^>]*data-type="taskItem"/); assert.match(garden.html, /Buy <strong>compost<\/strong>/);
  assert.match(garden.html, /<table><thead><tr><th>Plant<\/th><th>Bed<\/th><\/tr><\/thead><tbody><tr><td>Kale<\/td><td>North<\/td><\/tr><\/tbody><\/table>/, debug());
  assert.match(garden.html, /data-type="columns"/); assert.match(garden.html, /data-column-width="50"/);
  assert.match(garden.html, /data-latex="a=b\^2"/); assert(!/katex|@import/.test(garden.html)); assert.match(garden.html, /data-kind="date"[^>]*2026-03-03|2026-03-03[^>]*data-kind="date"/);
  assert.match(garden.html, /<summary data-heading-level="2">Toggle heading<\/summary><p>Hidden text<\/p>/); assert.match(garden.html, /<code class="language-javascript">water\("kale"\);<\/code>/);
  assert.match(garden.html, /data-type="bookmark"/); assert(garden.html.includes(`/long/`), 'long file name stored under a short path');
  // The page whose database is missing keeps its properties; the file no page shows is added to the page of its folder.
  assert.match(seeds.html, /<table><tbody><tr><th>Keeper<\/th><td>Mira Example, Jon Sample<\/td><\/tr><tr><th>Stage<\/th><td>Sprouting<\/td><\/tr>/, seeds.html);
  assert.match(seeds.html, /sketch\.png/); assert(bundle.report.warnings.some(text => /sketch\.png/.test(text)));
  assert(bundle.report.lost.some(text => /never contains the views/.test(text)));
  for (const name of bundle.assets) assert(storedPath(name).length <= 150, name); assert(bundle.assets.includes([...html.files.keys()].find(name => name.endsWith(longName))));

  // Notion Markdown: row pages named as Notion showed the date on the export day.
  const markdown = notionMarkdownShapes(), read = readNotionExport(memory(markdown.files), 'c'.repeat(32)), database = flatten(read.items).find(item => item.kind === 'database');
  assert.equal(database.database.rows.length, 4, JSON.stringify(read.report)); assert(!read.report.warnings.some(text => /no page/.test(text)), JSON.stringify(read.report));
  const title = database.database.properties.find(property => property.type === 'title').id;
  for (const [day] of markdown.rows) { const row = database.database.rows.find(entry => entry.values[title] === day), child = database.children.find(entry => entry.id === row?.pageId); assert(child, day); assert.equal(child.label, day); assert.match(child.html, new RegExp(`Notes of ${day.slice(1)}`)); }

  // Evernote 10: tasks in their group in their order, both checklists, code, links by title; the reminder is named.
  const ever = await readDocuments(memory(new Map([['Garden.enex', evernoteShapes()]])), 'd'.repeat(32), { single: true }), notes = flatten(ever.items), plan = notes.find(item => item.label === 'Garden plan'), shed = notes.find(item => item.label === 'Shed inventory');
  assert(plan && shed, JSON.stringify(ever.report));
  assert.match(plan.html, /<p>Before<\/p><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>First task <span[^>]*2026-03-10[^>]*>March 10, 2026<\/span> <strong>\(flagged\)<\/strong><\/p><\/li><li data-type="taskItem" data-checked="false"><p>Second task<\/p><\/li>/, plan.html);
  assert.match(plan.html, /data-checked="true"[^>]*>(<p>)?Order seeds|Order seeds/); assert(!/Tasks<\/p>/.test(plan.html.replace(/<h3>Tasks<\/h3>/, '')));
  assert.match(plan.html, /<pre><code class="language-python">for bed in beds:\n {4}water\(bed\)<\/code><\/pre>/, plan.html);
  assert(plan.html.includes(`href="localflow-note://${shed.id}"`)); assert(plan.html.includes('href="https://share.evernote.com/note/bbbb"'));
  assert(ever.report.lost.some(text => /reminder/.test(text)), JSON.stringify(ever.report)); assert(ever.report.lost.some(text => /1 link points/.test(text)), JSON.stringify(ever.report));

  // Google Keep from Takeout: one page per note, formatting, files, web links; the missing recording is named.
  const keep = await readDocuments(memory(keepShapes().files), 'e'.repeat(32), {}), kept = flatten(keep.items).filter(item => item.kind === 'note');
  assert.equal(kept.length, 1, JSON.stringify(kept.map(item => item.label))); const market = kept[0];
  assert.equal(market.label, 'Market list'); assert.match(market.html, /#garden Pinned Keep color: green/); assert.match(market.html, /<strong>Tomatoes<\/strong> and <em>basil<\/em>/);
  assert.match(market.html, /<img src="localflow-asset:\/\/e{32}\/Takeout\/Keep\/1690514441523\.1361766539\.jpg"/); assert.match(market.html, /data-type="bookmark"/); assert.match(market.html, /data-checked="true"/);
  assert(keep.report.lost.some(text => /\.3gp is missing/.test(text)), JSON.stringify(keep.report));
  // Tables of task tools: Jira repeats columns and writes 23/Feb/24, Asana puts the ID first, monday.com has groups.
  const tables = new Map([
    ['jira.csv', 'Summary,Issue key,Issue id,Status,Created,Labels,Labels,Comment,Comment\nFix login,WEB-12,10012,In Progress,23/Feb/24 10:15 AM,frontend,urgent,"01/Mar/24 9:00 AM;5f1a;Looks good","02/Mar/24;5f1a;Second"\nAdd export,WEB-13,10013,To Do,24/Feb/24 11:00 AM,backend,,,\n'],
    ['asana.csv', 'Task ID,Created At,Name,Section/Column,Assignee\n1201,2024-02-23,Write brief,To do,Mira Example\n1202,2024-02-23,Review,Doing,\n'],
    ['monday.csv', 'Garden board\n\nSpring\nName,Owner,Status\nSow peas,Mira Example,Done\nBuild frame,,Working on it\n\nSummer\nName,Owner,Status\nHarvest,Jon Sample,\n'],
  ]), sheets = await readDocuments(memory(tables), 'f'.repeat(32), {}), base = name => flatten(sheets.items).find(item => item.kind === 'database' && item.label === name)?.database;
  const columns = database => database.properties.map(property => `${property.name}:${property.type}`).join(',');
  const jira = base('jira'); assert.equal(columns(jira), 'Summary:title,Issue key:text,Issue id:number,Status:status,Created:date,Labels:multi_select,Comment:text');
  assert.deepEqual(jira.rows[0].values.p5, ['frontend', 'urgent']); assert.deepEqual(jira.rows[0].values.p4, { start: '2024-02-23T10:15', end: null }); assert.match(jira.rows[0].values.p6, /Looks good\n\n.*Second/);
  const asana = base('asana'); assert.equal(asana.properties[0].name, 'Name'); assert.equal(asana.rows[0].values.p0, 'Write brief');
  const monday = base('monday'); assert.equal(columns(monday), 'Name:title,Owner:person,Status:status,Group:select', columns(monday)); assert.equal(monday.rows.length, 3); assert.deepEqual(monday.rows.map(row => row.values.p3), ['Spring', 'Spring', 'Summer']);
  // Google Docs as "Web page (.html, zipped)": styles in classes, nested lists as flat lists, links through a redirect.
  const doc = '<html><head><style type="text/css">ul.lst-kix_ab-0{list-style-type:none}.c1{font-weight:700}.c2{font-style:italic}.c4{color:#ff0000}</style></head><body class="c5 doc-content"><p class="c0"><span class="c1">Bold</span><span> and </span><span class="c2 c4">red italic</span> <a href="https://www.google.com/url?q=https://example.com/a%3Fb%3D1&amp;sa=D">link</a></p><ul class="lst-kix_ab-0 start"><li><span>One</span></li></ul><ul class="lst-kix_ab-1 start"><li><span>One A</span></li></ul><ul class="lst-kix_ab-1"><li><span>One B</span></li></ul><ul class="lst-kix_ab-2 start"><li><span>One B i</span></li></ul><ul class="lst-kix_ab-0"><li><span>Two</span></li></ul></body></html>';
  const google = (await readDocuments(memory(new Map([['Plan.html', doc]])), 'a'.repeat(32), { single: true })).items[0];
  assert.equal(google.html, '<p><strong>Bold</strong> and <span style="color:#ff0000"><em>red italic</em></span> <a href="https://example.com/a?b=1">link</a></p><ul><li>One<ul><li>One A</li><li>One B<ul><li>One B i</li></ul></li></ul></li><li>Two</li></ul>', google.html);
  // Trello: custom fields, start dates, uploads named in the report.
  const board = { name: 'Garden', lists: [{ id: 'l1', name: 'Doing' }], members: [], checklists: [], customFields: [{ id: 'cf1', name: 'Cost', type: 'number' }, { id: 'cf2', name: 'Bed', type: 'list', options: [{ id: 'o1', value: { text: 'North' }, color: 'green' }] }], cards: [{ id: 'k1', name: 'Fence', idList: 'l1', start: '2026-03-01T09:00:00.000Z', customFieldItems: [{ idCustomField: 'cf1', value: { number: '12.5' } }, { idCustomField: 'cf2', idValue: 'o1' }], attachments: [{ name: 'plan.png', url: 'https://trello.com/1/cards/k1/attachments/a/download/plan.png', isUpload: true }] }] };
  const trello = await readDocuments(memory(new Map([['garden.json', JSON.stringify(board)]])), 'a'.repeat(32), { single: true }), cardBase = flatten(trello.items).find(item => item.kind === 'database').database;
  assert.deepEqual(cardBase.properties.slice(-3).map(property => `${property.name}:${property.type}`), ['Start:date', 'Cost:number', 'Bed:select']); assert.deepEqual([cardBase.rows[0].values.f0, cardBase.rows[0].values.f1], [12.5, 'North']); assert(trello.report.lost.some(text => /uploaded to Trello/.test(text)));
  console.log('NOTES_IMPORT_SHAPES_OK: Notion HTML 2025 and Markdown, Evernote 10, Google Keep, Google Docs, Trello, Jira, Asana and monday.com in the shapes of real exports');
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
