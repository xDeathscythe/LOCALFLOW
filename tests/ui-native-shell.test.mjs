// The command search window (command.html) and the system settings, with the real host in a hidden browser.
// Needs npm run build:release. Screenshots go to LOCALFLOW_SHOTS when it is set.
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp } from './ui-harness.mjs';

const shots = process.env.LOCALFLOW_SHOTS;
const shot = (page, name) => shots ? page.screenshot({ path: path.join(shots, `${name}.png`) }) : null;
for (const [platform, theme] of [['mac', 'dark'], ['windows', 'light']]) {
  const app = await openApp({ page: 'command.html', platform, theme, viewport: { width: 700, height: 470 } });
  try {
    const { page, call, natives } = app;
    const roadmap = await call('notes-create', { label: 'Roadmap 2027' });
    await call('notes-create', { label: 'Groceries' });
    await page.waitForFunction(() => document.querySelector('.commandSearch'));
    assert.equal(await page.locator('.wsPalette').count(), 0, 'Nothing shows before the shortcut.');
    await app.emit('command-search-open', 1);
    const input = page.getByRole('combobox', { name: 'Search pages and commands' });
    await input.waitFor(); assert(await input.evaluate(element => element === document.activeElement), 'The search field has the keyboard.');
    await input.fill('roadmap');
    await page.getByRole('option', { name: /Roadmap 2027/ }).waitFor();
    await shot(page, `command-${platform}-${theme}`);
    await page.keyboard.press('Enter');
    const times = async (name, count) => { for (const end = Date.now() + 8000; Date.now() < end && natives.filter(call => call[0] === name).length < count; ) await new Promise(resolve => setTimeout(resolve, 50)); };
    await times('command-search-open', 1);
    assert.deepEqual(natives.filter(call => call[0].startsWith('command-search-')).at(-1), ['command-search-open', { ref: roadmap.id }], 'The page opens in the main window.');
    assert(!natives.some(call => call[0] === 'command-search-hide'), 'Opening a page does not hand the keyboard back to the app below.');
    // A new opening starts empty; a new page is made from the words typed.
    await app.emit('command-search-closed'); await app.emit('command-search-open', 2);
    await page.waitForFunction(() => document.querySelector('.commandSearch [role=combobox]')?.value === '');
    await input.fill('>');
    for (const name of ['New page', 'Note anywhere', 'Open inbox', 'Show LocalFlow']) await page.getByRole('option', { name }).waitFor();
    await input.fill('Trip plan'); await page.getByRole('option', { name: /New page “Trip plan”/ }).click();
    await times('command-search-open', 2);
    const created = (await call('notes-list')).items.find(item => item.label === 'Trip plan');
    assert(created, 'The page was made.'); assert.deepEqual(natives.filter(call => call[0] === 'command-search-open').at(-1), ['command-search-open', { ref: created.id }]);
    // Esc hands the keyboard back.
    await app.emit('command-search-closed'); await app.emit('command-search-open', 3); await input.waitFor(); await page.keyboard.press('Escape');
    await times('command-search-hide', 1);
    assert.equal(natives.filter(call => call[0] === 'command-search-hide').length, 1);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
}
// Settings: the theme that follows the system, the menu bar or tray icon and opening at login.
{
  const app = await openApp({ platform: 'windows', theme: 'dark' });
  try {
    const { page, natives, answers } = app;
    answers['shell-settings'] = [{ tray: true, trayTitle: true, login: false, loginAvailable: true }];
    answers['shell-tray-title'] = [{ tray: true, trayTitle: false, login: false, loginAvailable: true }];
    answers['shell-tray'] = [{ tray: false, login: false, loginAvailable: true }];
    answers['shell-login'] = [{ tray: false, login: true, loginAvailable: true }];
    await app.section('settings');
    const follow = page.getByRole('button', { name: /Follow the system/ });
    await follow.click();
    assert.deepEqual(natives.filter(call => call[0] === 'set-appearance').at(-1), ['set-appearance', 'system']);
    await page.locator('[data-theme-option=system][aria-pressed=true]').waitFor();
    const tray = page.getByRole('checkbox', { name: 'Show in the notification area, with your next events' }), login = page.getByRole('checkbox', { name: 'Open LocalFlow at login' });
    assert(await tray.isChecked()); assert(!await login.isChecked());
    const title = page.getByRole('checkbox', { name: 'Name the next event when pointing at the icon' }); assert(await title.isChecked()); await title.click(); await page.waitForFunction(() => ![...document.querySelectorAll('input[type=checkbox]')].find(box => box.parentElement.textContent.includes('pointing at')).checked);
    await tray.click(); await page.waitForFunction(() => ![...document.querySelectorAll('input[type=checkbox]')].find(box => box.parentElement.textContent.includes('notification area')).checked);
    await login.click(); await page.waitForFunction(() => [...document.querySelectorAll('input[type=checkbox]')].find(box => box.parentElement.textContent.includes('at login')).checked);
    assert.deepEqual(natives.filter(call => call[0].startsWith('shell-')), [['shell-settings'], ['shell-tray-title', false], ['shell-tray', false], ['shell-login', true]]);
    await shot(page, 'settings-windows-dark');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
}
console.log('UI_NATIVE_SHELL_OK command search window, page opening, new page, commands, Esc, follow the system');
