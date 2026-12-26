// Pages of Confluence's HTML export (Space settings → Export space → HTML, as Atlassian documents it): one file per
// page beside index.html, the title in #title-text ("Space : Page"), the content in #main-content, the parent in the
// breadcrumbs, files in attachments/<page id>/ and macros as marked-up divs. Also checklists of other apps' HTML
// (Confluence inline tasks, Quip checklists, WorkFlowy's completed items) become task lists.

export const isConfluence = document => Boolean(document.querySelector('#main-content.wiki-content, #title-text, meta[name="confluence-request-time"], .confluenceTable, #breadcrumb-section'));
const icons = { information: 'ℹ️', info: 'ℹ️', note: '📝', warning: '⚠️', tip: '💡', success: '✅', error: '⛔' };
const languages = { js: 'javascript', jscript: 'javascript', javascript: 'javascript', ts: 'typescript', py: 'python', python: 'python', java: 'java', cpp: 'cpp', c: 'c', csharp: 'csharp', 'c#': 'csharp', sql: 'sql', xml: 'xml', html: 'xml', bash: 'bash', shell: 'bash', powershell: 'powershell', ruby: 'ruby', php: 'php', go: 'go', scala: 'scala', kotlin: 'kotlin', swift: 'swift', yaml: 'yaml', json: 'json', css: 'css', diff: 'diff', groovy: 'groovy', perl: 'perl', text: '', none: '' };

/** Task lists of several apps, by their class names. */
export function prepareChecklists(root) {
  for (const list of root.querySelectorAll('ul.inline-task-list, ul.checklist, ul.task-list, ul.todo-list')) {
    list.setAttribute('data-type', 'taskList');
    for (const item of list.querySelectorAll(':scope > li')) { item.setAttribute('data-type', 'taskItem'); item.setAttribute('data-checked', String(/(^|\s)(checked|done|complete|completed)(\s|$)/.test(item.getAttribute('class') || '') || item.getAttribute('data-checked') === 'true')); }
  }
}

/** Turns the macros of one exported page into ordinary blocks; returns the address of the parent page from the breadcrumbs and the attachments the content does not show. */
export function prepareConfluence(document) {
  const body = document.querySelector('#main-content') || document.body;
  const crumbs = [...document.querySelectorAll('#breadcrumbs a[href], #breadcrumb-section a[href]')].map(anchor => anchor.getAttribute('href')).filter(Boolean), parent = crumbs.at(-1) || '';
  for (const element of body.querySelectorAll('.page-metadata, .plugin_pagetree, script, style')) element.remove();
  // Code: the language comes from the brush of the syntax highlighter.
  for (const panel of body.querySelectorAll('.code.panel, .preformatted.panel')) {
    const pre = panel.querySelector('pre'); if (!pre) continue; const brush = /brush:\s*([\w#+-]+)/i.exec(pre.getAttribute('data-syntaxhighlighter-params') || '')?.[1]?.toLowerCase(), title = panel.querySelector('.codeHeader, .panelHeader')?.textContent.trim();
    const code = document.createElement('code'); code.textContent = pre.textContent; const language = brush ? languages[brush] ?? brush : ''; if (language) code.setAttribute('class', `language-${language}`);
    const fresh = document.createElement('pre'); fresh.append(code); const replacement = [fresh]; if (title) { const caption = document.createElement('p'); const strong = document.createElement('strong'); strong.textContent = title; caption.append(strong); replacement.unshift(caption); }
    panel.replaceWith(...replacement);
  }
  // Info, note, warning, tip and success panels become callouts with a fitting icon.
  for (const panel of body.querySelectorAll('.confluence-information-macro, .panel:not(.code):not(.preformatted)')) {
    const kind = /confluence-information-macro-(\w+)/.exec(panel.getAttribute('class') || '')?.[1] || '', aside = document.createElement('aside'), heading = panel.querySelector(':scope > .title, :scope > .panelHeader'), content = panel.querySelector('.confluence-information-macro-body, .panelContent') || panel;
    if (icons[kind]) aside.setAttribute('data-icon', icons[kind]);
    if (heading?.textContent.trim()) { const strong = document.createElement('p'); strong.innerHTML = `<strong></strong>`; strong.firstChild.textContent = heading.textContent.trim(); aside.append(strong); }
    panel.querySelector('.confluence-information-macro-icon')?.remove(); aside.append(...(content === panel ? [...panel.childNodes].filter(node => node !== heading) : content.childNodes)); panel.replaceWith(aside);
  }
  // Expand macro: a toggle.
  for (const expand of body.querySelectorAll('.expand-container')) {
    const details = document.createElement('details'), summary = document.createElement('summary'); summary.textContent = expand.querySelector('.expand-control-text')?.textContent.trim() || 'Details';
    details.append(summary, ...(expand.querySelector('.expand-content')?.childNodes || [])); expand.replaceWith(details);
  }
  // Status lozenges, mentions and emoticons keep their words.
  for (const status of body.querySelectorAll('.status-macro')) { const code = document.createElement('code'); code.textContent = status.textContent.trim(); status.replaceWith(code); }
  for (const mention of body.querySelectorAll('a.confluence-userlink, a.user-mention')) mention.replaceWith(document.createTextNode(`@${mention.textContent.trim().replace(/^@/, '')}`));
  for (const smile of body.querySelectorAll('img.emoticon')) smile.replaceWith(document.createTextNode(smile.getAttribute('data-emoji-fallback') || smile.getAttribute('alt') || ''));
  for (const wrap of body.querySelectorAll('.table-wrap')) wrap.replaceWith(...wrap.childNodes);
  prepareChecklists(body);
  // Files listed under "Attachments" that the content does not show yet.
  const shown = new Set([...body.querySelectorAll('[src], [href]')].map(element => element.getAttribute('src') || element.getAttribute('href')));
  const attachments = [...document.querySelectorAll('#attachments ~ .greybox a[href], .pageSection .greybox a[href]')].map(anchor => ({ href: anchor.getAttribute('href'), name: anchor.textContent.trim() })).filter(file => /^attachments\//.test(file.href || '') && !shown.has(file.href));
  return { body, parent, attachments };
}
