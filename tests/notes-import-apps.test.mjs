// Importers of other apps, checked with made-up files built after the formats the apps document: Confluence's HTML
// export of a space (page tree from index.html or breadcrumbs, macros, attachments), WorkFlowy's OPML and text export,
// checklists of HTML exports (Quip, Confluence tasks) and Dropbox Paper's .paper files, which only Dropbox reads.
//   node tests/notes-import-apps.test.mjs
import assert from 'node:assert/strict';
import { readDocuments } from '../host/notes/import/documents.mjs';

const flatten = items => items.flatMap(item => [item, ...flatten(item.children || [])]);
const memory = map => ({ names: [...map.keys()], size: name => Buffer.byteLength(map.get(name)), read: name => Buffer.from(map.get(name)), save: async () => {}, close() {} });
const page = (title, crumbs, content) => `<!DOCTYPE html><html><head><title>Team Space : ${title}</title><meta name="confluence-request-time" content="1"></head><body><div id="page"><div id="main"><div id="main-header"><div id="breadcrumb-section"><ol id="breadcrumbs">${crumbs.map(([href, text]) => `<li><span><a href="${href}">${text}</a></span></li>`).join('')}</ol></div><h1 id="title-heading" class="pagetitle"><span id="title-text"> Team Space : ${title} </span></h1></div><div id="content" class="view"><div class="page-metadata">Created by Ana Example, last modified on Jan 05, 2027</div><div id="main-content" class="wiki-content group">${content}</div><div class="pageSection group"><div class="pageSectionHeader"><h2 id="attachments" class="pageSectionTitle">Attachments:</h2></div><div class="greybox" align="left"><img src="images/icons/bullet_blue.gif" height="8" width="8" alt=""/><a href="attachments/200/301.pdf">plan.pdf</a> (application/pdf)<br/><img src="images/icons/bullet_blue.gif" alt=""/><a href="attachments/200/302.png">shot.png</a> (image/png)<br/></div></div></div></div></div></body></html>`;
const confluence = new Map([
  ['Team-Space/index.html', '<html><head><title>Team Space</title></head><body><div id="main-content"><h2>Available Pages:</h2><ul><li><a href="Home_100.html">Home</a></li></ul></div></body></html>'],
  ['Team-Space/Home_100.html', page('Home', [['index.html', 'Team Space']], '<p>Welcome.</p>')],
  ['Team-Space/Project-plan_200.html', page('Project plan', [['index.html', 'Team Space'], ['Home_100.html', 'Home']], `
    <div class="confluence-information-macro confluence-information-macro-warning"><span class="aui-icon aui-icon-small aui-iconfont-error confluence-information-macro-icon"></span><div class="confluence-information-macro-body"><p>Deadline is fixed.</p></div></div>
    <div class="code panel pdl"><div class="codeHeader panelHeader pdl"><b>build.sh</b></div><div class="codeContent panelContent pdl"><pre class="syntaxhighlighter-pre" data-syntaxhighlighter-params="brush: bash; gutter: false; theme: Confluence">echo build</pre></div></div>
    <ul class="inline-task-list" data-inline-tasks-content-id="1"><li class="checked" data-inline-task-id="1">Book room</li><li data-inline-task-id="2">Send agenda</li></ul>
    <div class="expand-container"><div class="expand-control"><span class="expand-control-icon icon">&nbsp;</span><span class="expand-control-text">More details</span></div><div class="expand-content expand-hidden"><p>Hidden part</p></div></div>
    <p>Owner <a class="confluence-userlink user-mention" data-username="ben" href="/display/~ben">Ben Example</a> <span class="status-macro aui-lozenge aui-lozenge-success">DONE</span> <img class="emoticon emoticon-smile" data-emoji-fallback="🙂" src="images/icons/emoticons/smile.svg" alt="(smile)"></p>
    <div class="table-wrap"><table class="confluenceTable"><tbody><tr><th class="confluenceTh">Step</th></tr><tr><td class="confluenceTd">One</td></tr></tbody></table></div>
    <p><span class="confluence-embedded-file-wrapper"><img class="confluence-embedded-image" src="attachments/200/302.png"></span></p>`)],
  ['Team-Space/Budget_300.html', page('Budget', [['index.html', 'Team Space'], ['Home_100.html', 'Home'], ['Project-plan_200.html', 'Project plan']], '<p>Numbers.</p>')],
  ['Team-Space/attachments/200/301.pdf', '%PDF-1.4'], ['Team-Space/attachments/200/302.png', 'png'], ['Team-Space/images/icons/bullet_blue.gif', 'gif'], ['Team-Space/styles/site.css', 'body{}'],
]);
const space = await readDocuments(memory(confluence), 'a'.repeat(32), { label: 'Confluence' }), all = flatten(space.items), named = label => all.find(item => item.label === label);
assert(named('Home').children.some(child => child.label === 'Project plan'), 'Project plan sits under Home (breadcrumbs).');
assert(named('Project plan').children.some(child => child.label === 'Budget'), 'Budget sits under Project plan.');
const plan = named('Project plan').html;
assert.match(plan, /<aside[^>]*data-icon="⚠️"[^>]*>[\s\S]*Deadline is fixed/, 'A warning panel becomes a callout with its icon.');
assert.match(plan, /<strong>build\.sh<\/strong>[\s\S]*<code class="language-bash">echo build<\/code>/, 'Code keeps its language and title.');
assert.match(plan, /<li data-checked="true" data-type="taskItem"[^>]*>Book room<\/li><li data-checked="false" data-type="taskItem"[^>]*>Send agenda/, 'Inline tasks become a task list.');
assert.match(plan, /<details[^>]*>\s*<summary>More details<\/summary>[\s\S]*Hidden part/, 'Expand becomes a toggle.');
assert.match(plan, /@Ben Example/); assert.match(plan, /<code>DONE<\/code>/); assert.match(plan, /🙂/);
assert.match(plan, /<table/); assert.doesNotMatch(plan, /Created by Ana Example/, 'The page metadata is left out.');
assert.match(plan, /<a data-type="attachment" href="localflow-asset:\/\/a{32}\/Team-Space\/attachments\/200\/301\.pdf">plan\.pdf<\/a>/, 'A listed attachment joins its page as a file.');
assert.equal((plan.match(/302\.png/g) || []).length, 1, 'A picture already shown is not listed twice.');
assert(!all.some(item => /bullet_blue|site\.css/.test(item.html || '')), 'Icons and styles of the export are no pages and no files.');

// WorkFlowy: OPML with notes and completed items; the plain text export as an outline.
const workflowy = await readDocuments(memory(new Map([
  ['outline.opml', '<?xml version="1.0"?><opml version="2.0"><head><title>Plans</title></head><body><outline text="Garden" _note="Spring"><outline text="Dig beds" _complete="true"/><outline text="Buy seeds"/></outline></body></opml>'],
  ['list.txt', '- Groceries\n  - Milk\n  - Bread\n- Errands\n  - Post office'],
  ['checklist.html', '<html><body><h1>Trip</h1><ul class="checklist"><li class="checked">Passport</li><li>Tickets</li></ul></body></html>'],
  ['Notes.paper', 'binary'],
])), 'b'.repeat(32), {}), items = flatten(workflowy.items), html = label => items.find(item => item.label === label)?.html || '';
assert.match(html('Plans'), /Garden[\s\S]*Spring[\s\S]*<s>Dig beds<\/s>[\s\S]*Buy seeds/, 'Completed WorkFlowy items are struck through, notes kept.');
assert.match(html('list'), /<ul>[\s\S]*Groceries[\s\S]*<ul>[\s\S]*Milk[\s\S]*Bread/, 'A bullet text becomes a nested list.');
assert.match(html('Trip'), /data-type="taskList"[\s\S]*data-checked="true"[^>]*>Passport[\s\S]*data-checked="false"[^>]*>Tickets/, 'Checklists of an HTML export become a task list.');
assert(workflowy.report.lost.some(text => /Dropbox Paper file \(\.paper\) is not readable outside Dropbox/.test(text)), 'A .paper file is named with what to do.');
console.log('NOTES_IMPORT_APPS_OK: Confluence tree, macros and attachments; WorkFlowy OPML and text; checklists; Dropbox Paper files');
