// Made-up exports in the exact shapes found in real exports of Notion (HTML of 2025 with display:contents wrappers,
// Markdown with relative date titles), Evernote 10 and Google Takeout (Keep). The content is invented; only the form is
// taken from public test exports of other open-source importers.
import { createHash } from 'node:crypto';
import { pixel } from './notion-export.mjs';

const id = name => createHash('md5').update(`shape ${name}`).digest('hex');
const dashed = value => value.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const wrap = inner => `<div style="display:contents" dir="auto">${inner}</div>`;
const page = (title, body, { icon = '', header = '' } = {}) => `<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"/><title>${title}</title><style>body{}</style></head><body><article id="${dashed(id(title))}" class="page sans"><header>${icon}<h1 class="page-title">${title}</h1><p class="page-description"></p>${header}</header><div class="page-body">${body}</div></article><span class="sans" style="font-size:14px;padding-top:2em"></span></body></html>`;
export const longName = `${'Грядки и ступени у старого забора '.repeat(4).trim()}: план?.pdf`;

/** A Notion HTML export: { files: Map(name -> text or Buffer), ids }. */
export function notionHtmlShapes() {
  const root = `Garden Club ${id('Garden Club')}`, seeds = `Seed List ${id('Seed List')}`, files = new Map(), heading = id('heading in seeds');
  const user = name => `<span class="user"><span class="icon text-icon user-icon"><span class="user-icon-inner">${name[0]}</span></span>${name}</span>`;
  const body = [
    wrap(`<figure id="${dashed(id('Seed List'))}" class="link-to-page"><a href="${encodeURIComponent(root)}/${encodeURIComponent(seeds)}.html"><img class="icon" src="https://www.notion.so/icons/document_gray.svg"/>Seed List</a></figure>`),
    wrap(`<figure class="block-color-gray_background callout" style="white-space:pre-wrap;display:flex" id="${dashed(id('callout'))}"><div style="font-size:1.5em"><img class="icon" src="https://www.notion.so/icons/info-alternate_green.svg"/></div><div style="width:100%">${wrap('<p class="">Water in the morning.</p>')}</div></figure>`),
    `<p id="${dashed(id('outer'))}" class="">Outer text block.<div class="indented"><p id="${dashed(id('inner'))}" class="">Indented text block.</p></div></p>`,
    wrap(`<p class=""><a href="${encodeURIComponent(root)}/${encodeURIComponent(seeds)}.html">https://www.notion.so/Seed-List-${id('Seed List')}?pvs=4#${heading}</a></p>`),
    wrap(`<ul id="${dashed(id('todo'))}" class="to-do-list"><li><div class="checkbox checkbox-on"></div> <span class="to-do-children-checked">Buy <strong>compost</strong></span><div class="indented"></div></li></ul>`),
    wrap(`<table id="${dashed(id('table'))}" class="simple-table"><thead class="simple-table-header">${wrap('<tr id="r0"><th class="simple-table-header-color simple-table-header">Plant</th><th class="simple-table-header-color simple-table-header">Bed</th></tr>')}</thead><tbody>${wrap('<tr id="r1"><td>Kale</td><td>North</td></tr>')}</tbody></table>`),
    wrap(`<div id="${dashed(id('columns'))}" class="column-list"><div id="${dashed(id('c1'))}" style="width:50%" class="column">${wrap('<p>Left column</p>')}</div><div id="${dashed(id('c2'))}" style="width:50%" class="column">${wrap('<p>Right column</p>')}</div></div>`),
    wrap(`<p class="">Area <style>@import url('https://cdn.jsdelivr.net/npm/katex@0.16.25/dist/katex-swap.min.css')</style><span data-token-index="0" contenteditable="false" class="notion-text-equation-token" style="user-select:all"><span></span><span><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>a</mi></mrow><annotation encoding="application/x-tex">a=b^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">a=b2</span></span></span></span> on <time>@March 3, 2026</time></p>`),
    wrap(`<details open=""><summary style="font-weight:600;font-size:1.5em;line-height:1.3;margin:0">Toggle heading</summary><div class="indented">${wrap('<p class="">Hidden text</p>')}</div></details>`),
    wrap(`<script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js"></script><pre id="${dashed(id('code'))}" class="code code-wrap"><code class="language-JavaScript" style="white-space:pre-wrap;word-break:break-all">water(&quot;kale&quot;);</code></pre>`),
    wrap(`<figure id="${dashed(id('bookmark'))}"><a href="https://example.com/soil" class="bookmark source"><div class="bookmark-info"><div class="bookmark-text"><div class="bookmark-title">Soil guide</div><div class="bookmark-description">How to test soil.</div></div><div class="bookmark-href"><img src="https://example.com/favicon.ico" class="icon bookmark-icon"/>https://example.com/soil</div></div></a></figure>`),
    wrap(`<figure id="${dashed(id('long file'))}"><div class="source"><a href="${encodeURIComponent(root)}/${encodeURIComponent(seeds)}/${encodeURIComponent(longName)}">${longName}</a></div></figure>`),
  ].join('');
  files.set(`${root}.html`, page('Garden Club', body, { icon: '<div class="page-header-icon undefined"><img class="icon" src="https://www.notion.so/icons/light-bulb_yellow.svg"/></div>' }));
  // A row page whose database is not in the export: only its own properties exist.
  const properties = `<table class="properties"><tbody><tr class="property-row property-row-person"><th><span class="icon property-icon"><img src="x.svg"/></span>Keeper</th><td>${user('Mira Example')}, ${user('Jon Sample')}</td></tr><tr class="property-row property-row-status"><th>Stage</th><td><span class="status-value select-value-color-blue"><div class="status-dot status-dot-color-blue"></div>Sprouting</span></td></tr><tr class="property-row property-row-formula"><th>Ready</th><td><div class="checkbox checkbox-on"></div></td></tr></tbody></table>`;
  files.set(`${root}/${seeds}.html`, page('Seed List', wrap(`<h2 id="${dashed(heading)}" class="">Beans</h2>`) + wrap('<p class="">Runner beans.</p>'), { header: properties }));
  files.set(`${root}/${seeds}/${longName}`, Buffer.from('%PDF-1.4 made up'));
  files.set(`${root}/${seeds}/sketch.png`, pixel);
  return { files, ids: { root: `notion-${id('Garden Club')}`, seeds: `notion-${id('Seed List')}`, heading } };
}

/** A Notion Markdown export whose row pages are named "@Today", "@Yesterday"… as on the day of the export (Wednesday, March 4, 2026). */
export function notionMarkdownShapes() {
  const files = new Map(), database = `Habits ${id('Habits db')}`, rows = [['@February 20, 2026', '@February 20, 2026', 'Yes'], ['@March 2, 2026', '@Monday', 'No'], ['@March 3, 2026', '@Yesterday', 'Yes'], ['@March 4, 2026', '@Today', 'No']];
  files.set(`Habits ${id('Habits page')}.md`, `# Habits\n\n[Habits](${encodeURIComponent(database)}.csv)\n`);
  const csv = `\ufeffDay,Walked\n${rows.map(([day, , done]) => `"${day} ",${done}`).join('\n')}\n`;
  files.set(`${database}.csv`, csv); files.set(`${database}_all.csv`, csv);
  for (const [day, shown, done] of rows) files.set(`${database}/${shown} ${id(day)}.md`, `# ${shown}\n\nWalked: ${done}\n\nNotes of ${day.slice(1)}.\n`);
  return { files, rows };
}

/** An Evernote 10 export with a task group, checklists, a code block and a link to another note. */
export function evernoteShapes() {
  const group = '7b1c2d3e-0000-4617-8a9b-0c1d2e3f4a5b';
  const content = `<?xml version="1.0" encoding="UTF-8" standalone="no"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd"><en-note><div>Before</div><div style="--en-task-group:true; --en-id:${group};--en-content-hash:0;"><div>Tasks</div></div><ul style="--en-todo:true;"><li style="--en-checked:true;"><div>Order seeds</div></li><li style="--en-checked:false;"><div>Dig beds</div></li></ul><div style="--en-codeblock:true;--en-codeblockLanguage:python;font-family:monospace;"><div>for bed in beds:</div><div>    water(bed)</div></div><div>See <a href="evernote:///view/1000/s1/aaaa/aaaa/">Shed inventory</a> and <a href="https://share.evernote.com/note/bbbb">Lost note</a>.</div></en-note>`;
  const task = (title, weight, status, due) => `<task><title>${title}</title><taskStatus>${status}</taskStatus><taskFlag>${weight === 'A'}</taskFlag><sortWeight>${weight}</sortWeight><taskGroupNoteLevelID>${group}</taskGroupNoteLevelID>${due ? `<dueDate>${due}</dueDate><dueDateUIOption>date_only</dueDateUIOption>` : ''}<timeZone>Europe/Amsterdam</timeZone></task>`;
  return `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd"><en-export export-date="20260301T000000Z" application="Evernote" version="10.90">
<note><title>Garden plan</title><created>20260224T065823Z</created><updated>20260302T092020Z</updated><content><![CDATA[${content}]]></content>${task('Second task', 'M', 'open', '')}${task('First task', 'A', 'completed', '20260310T225959Z')}</note>
<note><title>Shed inventory</title><created>20260224T065823Z</created><updated>20260224T065823Z</updated><content><![CDATA[<en-note><div>Rake, hoe.</div></en-note>]]></content><note-attributes><reminder-time>20260401T070000Z</reminder-time></note-attributes></note></en-export>`;
}

/** Google Takeout: Keep/<note>.json beside the same note as .html and its picture, whose extension differs. */
export function keepShapes() {
  const files = new Map(), json = { color: 'GREEN', isTrashed: false, isPinned: true, isArchived: false, title: 'Market list', textContent: 'Tomatoes', textContentHtml: '<p dir="ltr"><span style="font-weight:700;">Tomatoes</span> and <span style="font-style:italic;">basil</span></p>', listContent: [{ text: 'Pots', textHtml: '<p dir="ltr">Pots</p>', isChecked: true }], attachments: [{ filePath: '1690514441523.1361766539.png', mimetype: 'image/png' }, { filePath: '1690859067849.259766.3gp', mimetype: 'audio/3gp' }], annotations: [{ source: 'WEBLINK', title: 'Seed shop', url: 'https://example.com/seeds', description: 'Seeds' }], labels: [{ name: 'garden' }], userEditedTimestampUsec: 1772600000000000, createdTimestampUsec: 1772500000000000 };
  files.set('Takeout/Keep/Market list.json', JSON.stringify(json)); files.set('Takeout/Keep/Market list.html', '<html><body><div class="note">Tomatoes</div></body></html>');
  files.set('Takeout/Keep/1690514441523.1361766539.jpg', pixel);
  return { files };
}
