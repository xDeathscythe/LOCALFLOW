import assert from 'node:assert/strict';
import { createHost, sleep, until } from './host.mjs';

const host = await createHost(), phone = host.phone('link'), AWAY = 'https://quiet-sand.example';
let steps = 0; const step = name => { steps++; process.stdout.write(`  ${name}\n`); };
const state = () => phone.store.link.get(), seen = [];
try {
  await phone.start(); const home = host.link.state().address;
  // The computer also names a tunnel; `home` and `away` decide which way works.
  let atHome = true, tunnel = true, expire = 0, sessions = 0;
  phone.net.route = (url, options) => {
    seen.push(url); if (url.endsWith('/link/session')) sessions++;
    if (url.endsWith('/link/call') && expire-- > 0) options.headers['x-lf-session'] = 'gone';
    if (url.startsWith(AWAY)) return tunnel ? url.replace(AWAY, home) : null;
    return atHome && url.startsWith(home) ? url : null;
  };
  const code = await host.code(), value = JSON.parse(Buffer.from(code.slice(17), 'base64url')); value.e = [...value.e, AWAY];
  const text = `localflow://pair#${Buffer.from(JSON.stringify(value)).toString('base64url')}`;

  step('home first, and a wrong or used code is refused');
  const { s, ...rest } = value, wrong = `localflow://pair#${Buffer.from(JSON.stringify({ ...rest, s: Buffer.alloc(32, 1).toString('base64url') })).toString('base64url')}`;
  await assert.rejects(phone.pair(wrong), /does not match/); assert.equal(state().phase, 'unpaired'); assert.ok(s);
  await phone.pair(text); assert.equal(state().via, 'home'); await phone.settled();
  await assert.rejects(host.phone('late').pair(text), /new code/i);

  step('an ended session is renewed and the same call goes out again');
  const before = sessions; expire = 1; await phone.createPage({ label: 'Across sessions' }); await phone.settled();
  assert.equal(sessions, before + 1); assert.equal((await host.notes.list()).items.filter(item => item.label === 'Across sessions').length, 1);

  step('leaving home and coming back');
  // The real computer sends its own addresses with every session, so the tunnel is added again here.
  const secret = JSON.parse(await phone.platform.secret.get()); await phone.quit(); secret.endpoints.push(AWAY); await phone.platform.secret.set(JSON.stringify(secret));
  atHome = false; const again = host.phone('link'); again.net.route = phone.net.route; await again.start();
  await until(() => again.store.link.get().phase === 'online', 'online through the tunnel'); assert.equal(again.store.link.get().via, 'away');
  await again.createPage({ label: 'From the train' }); await again.settled();
  tunnel = false; await assert.rejects(again.garden('gather', { id: 'garden-none' }), /needs your computer/); await until(() => again.store.link.get().phase === 'offline', 'offline');
  atHome = true; await until(() => again.store.link.get().phase === 'online', 'came back by itself', 30); assert.equal(again.store.link.get().via, 'home'); await again.settled();

  step('the shared secret and the key stay in the keychain');
  const { privateKey } = JSON.parse(await again.platform.secret.get()), { readFileSync, readdirSync } = await import('node:fs'), folder = `${host.directory}/phones/link`;
  for (const file of readdirSync(folder).filter(name => name.startsWith('phone.db'))) assert.equal(readFileSync(`${folder}/${file}`).includes(privateKey), false);
  await again.unpair(); assert.equal(await again.platform.secret.get(), null); assert.equal(again.platform.shared, null); assert.ok(again.tree().byId.size >= 2); await sleep(50);
  assert.ok(seen.every(url => url.startsWith('http'))); console.log(`link: ${steps} scenarios`);
} finally { await host.close(); }
process.exit(0);
