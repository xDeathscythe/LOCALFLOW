// Visits every screen, settings tab, menu and dialog of the main window in a hidden browser with the real host and
// presses every control that is safe with made-up data. Reports errors and unhandled rejections, controls that do
// nothing, controls covered by others, text that is cut off, controls without a name, Escape that does not close what
// a control opened, keyboard traps and focus without a visible mark, and text contrast in all four themes.
// Needs a built interface (npm run build:release).
//   node tests/ui-crawl.test.mjs [--windows | --mac] [--report file.json] [--shots folder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHistoryStore } from '../host/history-store.mjs';
import { openApp, removeFolder } from './ui-harness.mjs';

const argument = name => { const index = process.argv.indexOf(name); return index > 0 ? process.argv[index + 1] : ''; };
const only = process.argv.includes('--windows') ? ['win'] : process.argv.includes('--mac') ? ['mac'] : ['mac', 'win'];
const shots = argument('--shots'), reportFile = argument('--report'), deep = process.argv.includes('--deep');
if (shots) mkdirSync(shots, { recursive: true });

// Controls the crawl does not press: they end the made-up data the later screens need, leave the app, or start
// microphone, model or network work. Each of them has its own test (named in docs/audit.md).
const skip = /^(say it|delete|remove|clear|empty|reset|sign (in|out)|log ?out|disconnect|forget|revoke|uninstall|quit|download|install|update now|restart|delete…|clear all|move to trash|delete for good|record|start recording|start meeting|join|talk|send|stop|retry|transcribe again|new session|import|choose|transcribe to this page|add files|back up now|restore|publish|minimi[sz]e|maximi[sz]e|restore down|close window|hide window|close localflow)\b/i;
// Drawing the garden for the first time takes a weak computer without a graphics card one and a half seconds.
const PATIENCE = 5000;
const sections = ['brainstorm', 'niwa', 'notes', 'transcribe', 'meetings', 'files', 'history', 'account', 'settings', 'shortcuts', 'about', 'scrub'];
const settingsTabs = ['General', 'Dictation', 'AI', 'Notes', 'Connections'];

const seed = profile => {
  const temporary = join(profile, 'runtime/temp'); mkdirSync(temporary, { recursive: true });
  const store = createHistoryStore(profile, { temporary }), audio = join(temporary, 'recording-1-1.wav'); writeFileSync(audio, Buffer.alloc(2000));
  store.add({ id: 'first', name: 'Recording 10:22', kind: 'dictation', path: audio, result: { rawText: 'Remember to call the printer about the poster', polishedText: '', language: 'en', duration: 12, segments: [] } });
  store.add({ id: 'second', name: 'interview.mp3', kind: 'import', path: join(profile, 'gone.mp3'), result: { rawText: 'A long talk about gardens', polishedText: 'A long talk about gardens.', duration: 95, segments: [] } }); store.close();
};

// Runs in the page. Marks the controls of a scope with data-crawl and returns what it found.
const inPage = () => {
  const seen = element => {
    // Chromium can still measure a nested summary inside a collapsed outer details.
    for (let closed = element.closest('details:not([open])'); closed; closed = closed.parentElement?.closest('details:not([open])')) {
      if (closed !== element && !closed.querySelector(':scope > summary')?.contains(element)) return false;
    }
    const box = element.getBoundingClientRect(), style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none' && !element.closest('[inert],[aria-hidden="true"]');
  };
  const name = element => (element.getAttribute('aria-label') || [...(element.labels || [])].map(label => label.textContent).join(' ') || element.getAttribute('aria-labelledby')?.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ') || element.textContent || element.title || element.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim();
  const controls = 'button,[role=button],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=switch],[role=checkbox],input[type=checkbox],input[type=radio],select,summary,a[href]';
  const fields = 'input:not([type=checkbox]):not([type=radio]):not([type=hidden]),textarea,select,[contenteditable=true],[role=combobox],[role=textbox],[role=slider]';
  const floats = element => { for (let node = element; node && node !== document.body; node = node.parentElement) if (/^(fixed|absolute)$/.test(getComputedStyle(node).position) || node.matches('[popover],dialog')) return true; return false; };
  const overlays = () => [...document.querySelectorAll('[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[popover]')].filter(element => element.matches('[popover]') ? element.matches(':popover-open') : seen(element) && (!element.matches('[role=listbox]') || floats(element))).filter(element => !element.closest('.notesTreePane,.sidebar') || element.matches('[popover]:popover-open,[role=menu],[role=dialog]'));
  const describe = element => `${element.tagName.toLowerCase()}${element.getAttribute('role') ? `[${element.getAttribute('role')}]` : ''} “${name(element).slice(0, 60)}”`;
  const parse = color => { const match = color.match(/rgba?\(([^)]+)\)/); if (!match) return null; const [r, g, b, a = 1] = match[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [r, g, b, a]; };
  const luminance = ([r, g, b]) => { const channel = value => { value /= 255; return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; }; return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b); };
  const blend = (top, bottom) => { const a = top[3]; return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1]; };
  // The colour behind an element, from its own layer down to the page. Pictures and gradients make it unknown.
  const background = element => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) { const style = getComputedStyle(node); if (style.backgroundImage !== 'none' && !/^linear-gradient\(rgba?\([^)]*\) 0%, rgba?\([^)]*\) 100%\)$/.test(style.backgroundImage)) return null; const color = parse(style.backgroundColor); if (color && color[3] > 0) { layers.push(color); if (color[3] >= 1) break; } }
    // Under a see-through window the canvas of the colour scheme shows, as the system material does in the app.
    let result = /dark/.test(getComputedStyle(document.documentElement).colorScheme) ? [18, 18, 18, 1] : [255, 255, 255, 1];
    for (const layer of layers.reverse()) result = blend(layer, result); return result;
  };
  window.__crawl = {
    pauses: [],
    mutations: 0, ignore: [], ids: new Map(), seenFocus: new WeakMap(), focusCount: 0,
    mark(scope) {
      for (const old of document.querySelectorAll('[data-crawl]')) delete old.dataset.crawl;
      const root = document.querySelector(scope) || document.body, keys = new Map(), list = [];
      for (const element of root.querySelectorAll(controls)) {
        if (!seen(element) || element.closest('[data-crawl-skip]')) continue;
        const label = name(element), base = `${element.tagName}|${element.getAttribute('role') || ''}|${label.replace(/\d+/g, '#').slice(0, 80)}`, count = keys.get(base) || 0; keys.set(base, count + 1);
        const key = `${base}|${count}`; if (!this.ids.has(key)) this.ids.set(key, this.ids.size + 1); element.dataset.crawl = this.ids.get(key); list.push({ key, id: this.ids.get(key), name: label, disabled: element.disabled || element.getAttribute('aria-disabled') === 'true', described: describe(element) });
      }
      return list;
    },
    // The controls of the menus and dialogs opened last, marked with data-crawl-item.
    markOverlay(from) {
      for (const old of document.querySelectorAll('[data-crawl-item]')) delete old.dataset.crawlItem;
      const open = overlays().slice(from); this.ignore = open; let index = 0; const list = [];
      for (const overlay of open) for (const element of overlay.querySelectorAll(controls)) { if (!seen(element)) continue; element.dataset.crawlItem = ++index; list.push({ id: index, name: name(element), popup: element.hasAttribute('aria-haspopup') || element.hasAttribute('aria-expanded'), checked: element.matches('[aria-checked=true],[aria-current=page],[aria-selected=true]'), disabled: element.disabled || element.getAttribute('aria-disabled') === 'true', described: describe(element) }); }
      return list;
    },
    state() { const active = document.activeElement; if (active && !this.seenFocus.has(active)) this.seenFocus.set(active, ++this.focusCount); return { focusId: active ? this.seenFocus.get(active) : 0, current: Boolean(active?.closest?.('[aria-current=page],[aria-selected=true]')), mutations: this.mutations, overlays: overlays().length, focus: document.activeElement && document.activeElement !== document.body ? describe(document.activeElement) : '', page: document.querySelector('.workspace')?.dataset.page || '', title: document.querySelector('[aria-label="Note title"]')?.value || '' }; },
    overlayNames() { return overlays().map(describe); },
    // What a person sees wrong on the screen as it is now.
    look(scope) {
      const root = document.querySelector(scope) || document.body, problems = [];
      const inside = root.querySelectorAll(`${controls},${fields}`), open = overlays(), top = open.at(-1);
      for (const element of inside) {
        if (!seen(element)) continue;
        const underOverlay = top && !open.some(overlay => overlay.contains(element));
        if (!name(element) && !element.matches('[contenteditable=true],.ProseMirror') && !element.closest('.noteProse,.ProseMirror')) problems.push(['no name', element.outerHTML.slice(0, 140)]);
        const box = element.getBoundingClientRect(); if (box.right > innerWidth + 1 || box.bottom > innerHeight + 1 && getComputedStyle(element).position === 'fixed') problems.push(['outside the window', describe(element)]);
        // A control that is covered by another one cannot be clicked where it is drawn.
        const x = box.left + Math.min(box.width / 2, 12), y = box.top + box.height / 2;
        if (!underOverlay && x > 0 && y > 0 && x < innerWidth && y < innerHeight && box.width >= 8 && box.height >= 8 && element.matches(controls)) {
          const hit = document.elementFromPoint(x, y);
          if (hit && hit !== element && !element.contains(hit) && !hit.contains(element) && !hit.closest('label')?.contains(element) && !(element.labels && [...element.labels].some(label => label.contains(hit)))) {
            const scrollParent = (() => { for (let node = element.parentElement; node; node = node.parentElement) { const style = getComputedStyle(node); if (/(auto|scroll|hidden)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node; } return null; })();
            const clip = scrollParent?.getBoundingClientRect(), whole = box.top >= 0 && box.bottom <= innerHeight && (!clip || box.top >= clip.top - 1 && box.bottom <= clip.bottom + 1); if (whole) problems.push(['covered', `${describe(element)} under ${describe(hit)} at ${Math.round(x)},${Math.round(y)}`]);
          }
        }
      }
      // Text cut off without an ellipsis, or with one and no way to read the rest.
      for (const element of root.querySelectorAll('*')) {
        if (!seen(element) || !element.childNodes.length || ![...element.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())) continue;
        if (element.closest('.noteProse,.ProseMirror,textarea,input,pre,code,.cm-editor,.katex')) continue;
        const style = getComputedStyle(element);
        if (!/(hidden|clip)/.test(style.overflowX + style.overflowY)) continue;
        const wide = element.scrollWidth > element.clientWidth + 2, tall = element.scrollHeight > element.clientHeight + 3 && style.webkitLineClamp === 'none' && !/(auto|scroll)/.test(style.overflowY);
        if (!wide && !tall) continue;
        const full = element.textContent.replace(/\s+/g, ' ').trim(), named = [element, element.parentElement, element.closest('button,a,[role],[title]')].some(node => node && ((node.title || '').includes(full.slice(0, 20)) || (node.getAttribute('aria-label') || '').includes(full.slice(0, 20))));
        if (style.textOverflow === 'ellipsis' && wide && named) continue;
        problems.push([style.textOverflow === 'ellipsis' && wide ? 'shortened, no full text' : 'cut off', `${describe(element)} ${element.clientWidth}x${element.clientHeight} needs ${element.scrollWidth}x${element.scrollHeight}`]);
      }
      // Contrast of every text that is shown, against the colour behind it.
      const low = [];
      for (const element of root.querySelectorAll('*')) {
        if (!seen(element) || ![...element.childNodes].some(node => node.nodeType === 3 && node.textContent.trim().length > 1)) continue;
        if (element.closest('[disabled],[aria-disabled=true],.noteProse,.ProseMirror,.cm-editor,pre,code,.katex,svg,canvas,input::placeholder')) continue;
        const style = getComputedStyle(element); if (Number(style.opacity) < 1) continue;
        const foreground = parse(style.color), behind = background(element); if (!foreground || !behind) continue;
        const color = blend(foreground, behind), [a, b] = [luminance(color), luminance(behind)], ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const large = parseFloat(style.fontSize) >= 24 || parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700;
        if (ratio < (large ? 3 : 4.5)) low.push({ ratio: Math.round(ratio * 100) / 100, text: element.textContent.trim().slice(0, 40), where: describe(element), color: style.color, size: style.fontSize });
      }
      return { problems, low };
    },
    rememberBackgrounds() {
      this.backgrounds = new WeakMap();
      for (const element of document.querySelectorAll(`${controls},[tabindex]`)) {
        this.backgrounds.set(element, getComputedStyle(element).backgroundColor);
      }
    },
    async focusMark() { const element = document.activeElement; if (!element || element === document.body) return true; const style = getComputedStyle(element); const after = getComputedStyle(element, '::after'), before = getComputedStyle(element, '::before'), painted = pseudo => pseudo.content !== 'none' && (parse(pseudo.backgroundColor)?.[3] > 0 || pseudo.borderStyle !== 'none' && parseFloat(pseudo.borderWidth) > 0 || pseudo.outlineStyle !== 'none');
      // Navigation uses a focus fill. A permanently coloured button alone is not a focus indicator.
      if (element.matches(':focus-visible') && this.backgrounds.has(element)) {
        const original = this.backgrounds.get(element);
        const fill = element.getAnimations().find(animation => animation.transitionProperty === 'background-color');
        if (fill) await fill.finished.catch(() => {}); // A new render may cancel the transition.
        if (style.backgroundColor !== original) return true;
      }
      return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 || style.boxShadow !== 'none' || painted(after) || painted(before) || element.matches('[contenteditable=true],input,textarea,select'); },
  };
  // Changes inside a menu that is being left, its removal and the state of its button are not an effect of a menu item.
  const ignored = record => { const ignore = window.__crawl.ignore; if (!ignore.length) return false; return ignore.some(element => element.contains(record.target) && record.target !== element.parentElement || [...record.removedNodes].some(node => node === element || node.contains?.(element))) || record.type === 'attributes' && /^(aria-expanded|data-state|aria-activedescendant)$/.test(record.attributeName); };
  new MutationObserver(records => { window.__crawl.mutations += records.filter(record => !(record.target instanceof Element && record.target.closest?.('.recordingOverlay,.meetingMeter,canvas')) && !ignored(record)).length; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  new PerformanceObserver(list => { for (const { startTime, duration } of list.getEntries()) if (duration > 200) window.__crawl.pauses.push([Math.round(startTime), Math.round(duration)]); }).observe({ type: 'longtask', buffered: true });
};

async function round({ platform, theme, viewport, press }) {
  const profile = mkdtempSync(join(tmpdir(), 'localflow-crawl-')); seed(profile);
  const app = await openApp({ profile, platform, theme, viewport, env: { LOCALFLOW_TEST_NOTES_CLOCK: '1' } }), { page } = app, tag = `${platform}-${theme}-${viewport.width}`;
  const found = { tag, errors: [], dead: [], escape: [], covered: [], clipped: [], shortened: [], nameless: [], outside: [], contrast: [], traps: [], focusMarks: [], pressed: 0, screens: 0, skipped: [] };
  const add = (list, item) => { if (!found[list].includes(item)) found[list].push(item); };
  page.setDefaultTimeout(6000);
  const errorsAt = () => app.errors.length;
  const install = () => page.evaluate(`(${inPage.toString()})()`);
  await page.waitForSelector('.workspace'); await install();
  // The seeded recording is a placeholder. Exercise Files → Transcribe again without starting a speech worker.
  await page.evaluate(() => {
    window.localflow.transcribeFile = async ({ name }) => ({
      rawText: `Test transcript for ${name}`, polishedText: '', language: 'en', duration: 12, segments: [],
    });
  });
  // Made-up notes: a page with text, a nested page and a database, so that the page and tree controls show.
  const parent = await app.call('notes-create', { label: 'Garden plan', content: 'Tomatoes go in the south bed. '.repeat(20) });
  await app.call('notes-create', { label: 'Seeds to order', content: 'Basil, beans', parentId: parent.id });
  const look = async screen => {
    found.screens++;
    if (shots) await page.screenshot({ path: join(shots, `${tag}-${screen}.png`) });
    let { problems, low } = await page.evaluate(() => window.__crawl.look('body'));
    // A panel that is still loading moves things for a moment: what is covered must still be covered a little later.
    if (problems.some(([kind]) => kind === 'covered')) { await page.waitForTimeout(400); const again = new Set((await page.evaluate(() => window.__crawl.look('body'))).problems.map(([kind, what]) => `${kind}|${what}`)); problems = problems.filter(([kind, what]) => kind !== 'covered' || again.has(`${kind}|${what}`)); }
    for (const [kind, what] of problems) add(kind === 'covered' ? 'covered' : kind === 'cut off' ? 'clipped' : kind === 'no name' ? 'nameless' : kind === 'outside the window' ? 'outside' : 'shortened', `${screen}: ${what}`);
    for (const entry of low) add('contrast', `${screen}: ${entry.ratio} “${entry.text}” ${entry.where} ${entry.size}`);
  };
  const keyboard = async screen => {
    // Tab must move on through the screen: a control that keeps the focus for three presses is a trap.
    await page.mouse.move(1, viewport.height - 1);
    await page.evaluate(() => { document.activeElement?.blur?.(); window.__crawl.rememberBackgrounds(); });
    let last = 0, same = 0; const visited = new Set();
    for (let index = 0; index < 45; index++) {
      await page.keyboard.press('Tab'); const { focus, focusId } = await page.evaluate(() => window.__crawl.state());
      if (focus && !(await page.evaluate(() => window.__crawl.focusMark()))) add('focusMarks', `${screen}: ${focus}`);
      if (focus && focusId === last) { if (++same >= 2 && !/contenteditable|textarea|“Note text|ProseMirror/.test(focus)) { add('traps', `${screen}: ${focus}`); break; } } else same = 0;
      last = focusId; visited.add(focus);
    }
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  };
  const go = async (section, tab) => {
    // A control may have folded the sidebar away or left a menu open.
    if (!await page.locator('.profileTrigger').isVisible()) { const show = page.locator('[aria-label="Show sidebar"]').first(); if (await show.isVisible()) await show.click(); await page.waitForTimeout(250); }
    const current = await page.evaluate(() => document.querySelector('.workspace')?.dataset.page);
    if (current !== section) { await app.section(section); }
    if (tab) {
      // A speech worker startup error can cover the next tab. Report the cause, not a click timeout.
      const notices = await page.locator('.appNotice[role=alert] p').allTextContents();
      assert.deepEqual(notices, [], `Unexpected notice before Settings → ${tab}: ${notices.join(' ')}`);
      await page.getByRole('tab', { name: tab, exact: true }).click();
    }
    await page.waitForTimeout(section === 'notes' ? 700 : 350);
  };
  const state = () => page.evaluate(() => window.__crawl.state());
  const settle = async (least = 160) => { await page.waitForTimeout(least); let last = (await state()).mutations; for (let waited = least; waited < 1500; waited += 120) { await page.waitForTimeout(120); const now = (await state()).mutations; if (now === last) return; last = now; } };
  const closeTo = async count => {
    for (let index = 0; index < 4 && (await state()).overlays > count; index++) { await page.keyboard.press('Escape'); await page.waitForTimeout(140); }
    for (let index = 0; index < 3 && (await state()).overlays > count; index++) { await page.mouse.click(5, viewport.height - 5); await page.waitForTimeout(140); }
  };
  // Back to the screen being crawled when a control led somewhere else.
  const restore = async (section, tab, before) => {
    await page.evaluate(() => { window.__crawl.ignore = []; });
    const now = await state();
    if (now.page !== section) await go(section, tab);
    else if (tab && await page.getByRole('tab', { name: tab, exact: true }).getAttribute('aria-selected') !== 'true') await page.getByRole('tab', { name: tab, exact: true }).click();
    else if (section === 'notes' && before.title && now.title !== before.title) await page.evaluate(id => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })), parent.id).then(() => page.waitForTimeout(300));
  };
  const why = error => (error.message.split('\n').reverse().find(line => /intercepts|not stable|outside of the viewport|not visible|detached|not enabled/.test(line)) || error.message.split('\n')[0]).trim().slice(0, 160);
  const reportErrors = (screen, what, from) => { for (const error of app.errors.slice(from)) add('errors', `${screen}: after ${what}: ${error.split('\n')[0].slice(0, 200)}`); };
  // For a control that did not answer: how long the page takes to answer now, its longest pauses, and what became of the control.
  const still = async control => { const start = Date.now(); const value = await page.evaluate(id => { const element = document.querySelector(`[data-crawl="${id}"]`); return { there: Boolean(element), shown: Boolean(element?.offsetParent), page: document.querySelector('.workspace')?.dataset.page, pauses: window.__crawl.pauses.slice(-6).map(([at, long]) => `${long} ms at ${at}`), now: Math.round(performance.now()) }; }, control.id).catch(error => error.message.split('\n')[0]); return `answered in ${Date.now() - start} ms: ${JSON.stringify(value)}`; };
  // Presses every control of the screen once and looks at what follows; with --deep also every item of the menus they open.
  const crawl = async (screen, section, tab) => {
    await go(section, tab);
    const scope = section === 'notes' ? 'body' : '.workspace';
    const list = await page.evaluate(scope => window.__crawl.mark(scope), scope);
    const find = async control => { await page.evaluate(scope => window.__crawl.mark(scope), scope); const target = page.locator(`[data-crawl="${control.id}"]`).first(); return await target.count() && await target.isVisible() ? target : null; };
    for (const control of list) {
      if (control.disabled) continue;
      if (skip.test(control.name)) { add('skipped', `${screen}: ${control.name}`); continue; }
      if (/^(Hide sidebar|Show sidebar)$/.test(control.name) || section !== 'notes' && /^(Brainstorm space|Notes|Stormy|Open profile menu|Back|Forward)$/.test(control.name)) continue;
      // A control can be drawn anew or go away by itself between two looks, or its screen can be left late. Go back and look once more.
      const read = async () => { const target = await find(control); return target && { target, ...await target.evaluate(element => ({ pressed: element.getAttribute('aria-pressed'), current: element.matches('[aria-current=page],[aria-selected=true]'), off: element.disabled }), null, { timeout: PATIENCE }).catch(async error => ({ gone: `${why(error)}; ${await still(control)}` })) }; };
      let now = await read(); if (now?.gone) now = await read(); if (!now || now.off) continue; // off: an earlier press switched off what it belongs to
      if (now.gone) { add('covered', `${screen}: ${control.described} could not be read (${now.gone})`); continue; }
      let { target } = now; control.pressedBefore = now.pressed;
      const current = now.current, before = await state(), natives = app.natives.length, calls = app.calls.length, errors = app.errors.length;
      try { await target.click({ timeout: PATIENCE }).catch(async error => { if (await target.count() && await target.isVisible()) throw error; await restore(section, tab, before); await closeTo(before.overlays); target = await find(control); if (target) await target.click({ timeout: PATIENCE }); }); if (!target) continue; } catch (error) { add('covered', `${screen}: ${control.described} could not be clicked (${why(error)}; ${await still(control)})`); continue; }
      found.pressed++;
      await settle();
      if (section === 'files' && control.name === 'Transcribe Recording 10:22 again') {
        assert.equal(await page.getByLabel('Original transcript').inputValue(), 'Test transcript for Recording 10:22');
      }
      const after = await state();
      reportErrors(screen, control.described, errors);
      if (!current && after.mutations === before.mutations && app.natives.length === natives && app.calls.length === calls && after.focus === before.focus) add('dead', `${screen}: ${control.described}`);
      // The harness has no microphone. Dismiss its recording error before inspecting another screen.
      const micError = page.locator('.appNotice[role=alert]').filter({ hasText: 'Microphone recording failed' });
      if (await micError.isVisible()) await micError.getByRole('button', { name: 'Dismiss message' }).click();
      if (after.overlays > before.overlays) {
        const opened = await page.evaluate(() => window.__crawl.overlayNames());
        await look(`${screen} → ${control.name.slice(0, 30)}`);
        const items = deep ? await page.evaluate(from => window.__crawl.markOverlay(from), before.overlays) : [];
        for (let level = before.overlays; level < after.overlays; level++) { await page.keyboard.press('Escape'); await page.waitForTimeout(140); }
        // A busy computer takes longer to close it; only what is still open after two seconds did not listen.
        for (let waited = 0; waited < 2000 && (await state()).overlays > before.overlays; waited += 100) await page.waitForTimeout(100);
        if ((await state()).overlays > before.overlays) add('escape', `${screen}: ${control.described} opened ${opened.join(', ')}`);
        await closeTo(before.overlays);
        for (const item of items) {
          if (item.disabled || item.checked || /^(Close|Cancel|Done)$/i.test(item.name)) continue;
          if (skip.test(item.name)) { add('skipped', `${screen} → ${control.name}: ${item.name}`); continue; }
          await restore(section, tab, before); await closeTo(before.overlays);
          const again = await find(control); if (!again) break;
          await again.click({ timeout: PATIENCE }).catch(() => {}); await page.waitForTimeout(200);
          const now = await page.evaluate(from => window.__crawl.markOverlay(from), before.overlays), match = now.find(entry => entry.id === item.id && entry.name === item.name) || now.find(entry => entry.name === item.name);
          if (!match) continue;
          const itemBefore = await state(), itemNatives = app.natives.length, itemCalls = app.calls.length, itemErrors = app.errors.length;
          try { await page.locator(`[data-crawl-item="${match.id}"]`).first().click({ timeout: PATIENCE }); } catch (error) { add('covered', `${screen} → ${control.name}: ${item.described} could not be clicked (${why(error)})`); await closeTo(before.overlays); continue; }
          found.pressed++; await settle(200);
          const itemAfter = await state();
          reportErrors(`${screen} → ${control.name}`, item.described, itemErrors);
          if (!item.popup && itemAfter.mutations === itemBefore.mutations && app.natives.length === itemNatives && app.calls.length === itemCalls && itemAfter.overlays <= itemBefore.overlays && itemAfter.page === itemBefore.page && itemAfter.title === itemBefore.title) add('dead', `${screen} → ${control.name}: ${item.described}`);
          if (itemAfter.overlays > itemBefore.overlays) { await look(`${screen} → ${control.name.slice(0, 20)} → ${item.name.slice(0, 20)}`); }
          await closeTo(before.overlays);
        }
      }
      // Narrow windows put the panel on top of its toggle. Use its own close button there and on wide screens.
      else if (!current && control.pressedBefore !== 'true' && await target.count() && await target.getAttribute('aria-pressed').catch(() => null) === 'true') {
        const close = { 'Toggle changes': 'Close changes', 'Ask AI': 'Close Ask AI', Comments: 'Close comments' }[control.name];
        if (close) {
          const button = page.getByRole('button', { name: close, exact: true });
          await button.click();
          await button.waitFor({ state: 'hidden' });
        } else await target.click({ timeout: PATIENCE }).catch(() => {});
      }
      await restore(section, tab, before);
    }
  };
  try {
    for (const section of sections) {
      if (section === 'settings') {
        for (const tab of settingsTabs) { await go(section, tab); await look(`settings ${tab}`); await keyboard(`settings ${tab}`); if (press) await crawl(`settings ${tab}`, section, tab); }
        continue;
      }
      await go(section);
      if (section === 'notes') { await page.evaluate(id => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })), parent.id); await page.waitForTimeout(600); }
      await look(section); await keyboard(section);
      if (press) await crawl(section, section);
    }
    // The profile menu and the panels that open over Notes.
    await page.locator('.profileTrigger').click(); await page.waitForTimeout(250); await look('profile menu'); await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    if (await page.locator('#profile-menu').evaluate(element => element.matches(':popover-open'))) add('escape', 'profile menu stays open');
    for (const error of app.errors) add('errors', `end: ${error.split('\n')[0].slice(0, 200)}`);
  } catch (error) { if (shots) await page.screenshot({ path: join(shots, `failed-${tag}.png`) }).catch(() => {}); error.message = `${tag}: ${error.message}`; throw error; }
  finally { await app.close(); await removeFolder(profile); }
  return found;
}

const started = Date.now(), rounds = [];
for (const platform of only) {
  const [pressed, other] = platform === 'mac'
    ? [{ theme: 'dark', viewport: { width: 1280, height: 820 } }, { theme: 'static-white', viewport: { width: 900, height: 600 } }]
    : [{ theme: 'light', viewport: { width: 900, height: 600 } }, { theme: 'static-black', viewport: { width: 1280, height: 820 } }];
  const begin = Date.now();
  rounds.push(...await Promise.all([round({ platform, ...pressed, press: true }), round({ platform, ...other, press: false })]));
  console.log(`${platform}: ${Math.round((Date.now() - begin) / 1000)} s`);
}
if (reportFile) writeFileSync(reportFile, JSON.stringify(rounds, null, 1));
for (const found of rounds) {
  console.log(`\n== ${found.tag}: ${found.screens} screens, ${found.pressed} controls pressed`);
  for (const kind of ['errors', 'dead', 'escape', 'covered', 'clipped', 'shortened', 'nameless', 'outside', 'traps', 'focusMarks', 'contrast']) if (found[kind].length) console.log(`${kind} (${found[kind].length}):\n  ${found[kind].slice(0, 40).join('\n  ')}`);
}
// The editor keeps Tab for indenting, as Notion does; Escape and the mouse leave it.
const accepted = { traps: /“Note content”/ };
const failures = rounds.flatMap(found => ['errors', 'dead', 'escape', 'covered', 'clipped', 'shortened', 'nameless', 'outside', 'traps', 'focusMarks', 'contrast'].flatMap(kind => found[kind].filter(item => !accepted[kind]?.test(item)).map(item => `${found.tag} ${kind}: ${item}`)));
if (failures.length && !process.argv.includes('--report-only')) { console.error(`\n${failures.length} findings:\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log(`\nUI_CRAWL_OK in ${Math.round((Date.now() - started) / 1000)} s: ${rounds.reduce((sum, found) => sum + found.screens, 0)} screens, ${rounds.reduce((sum, found) => sum + found.pressed, 0)} controls pressed${deep ? ' with their menus' : ''}, four themes, Mac and Windows form`);
