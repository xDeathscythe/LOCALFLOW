// The tunnel program that comes with LocalFlow: pinned, checked, with its license, and found where each package puts it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundledCloudflared } from '../host/remote/tunnel.mjs';
import { assetTarget } from '../host/sync/files.mjs';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), stage = read('scripts/stage-cloudflared.cjs'), version = stage.match(/VERSION = '([\d.]+)'/)[1];
assert.equal(stage.match(/sha256: '[a-f0-9]{64}'/g).length, 3); for (const name of ['darwin-arm64', 'darwin-x64', 'win32-x64']) assert.ok(stage.includes(`'${name}'`)); assert.ok(read('licenses/cloudflared-Apache-2.0.txt').includes('Apache License')); assert.ok(read('THIRD_PARTY_NOTICES.md').includes(`cloudflared) ${version}`));
assert.ok(read('scripts/package-macos.cjs').includes("copy('runtime/tools/cloudflared')")); assert.ok(read('scripts/package-windows.cjs').includes("copy('runtime/tools/cloudflared','tools/cloudflared')")); assert.ok(read('.gitignore').includes('runtime/'));
const folder = mkdtempSync(join(tmpdir(), 'localflow-cloudflared-')), name = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
try {
  assert.equal(bundledCloudflared(folder), ''); mkdirSync(join(folder, 'tools', 'cloudflared'), { recursive: true }); writeFileSync(join(folder, 'tools', 'cloudflared', name), ''); assert.equal(bundledCloudflared(folder), join(folder, 'tools', 'cloudflared', name));
  const staged = bundledCloudflared(fileURLToPath(new URL('..', import.meta.url))); if (staged && existsSync(staged)) assert.match(execFileSync(staged, ['--version'], { encoding: 'utf8' }), new RegExp(version.replaceAll('.', '\\.')));
  // Files of pages get the place the interface reads them from, and nothing leaves the folder.
  const id = 'a'.repeat(32), url = name => `localflow-asset://${id}/${encodeURIComponent(name)}`; assert.equal(assetTarget(folder, url('Bild (1).png')).file, join(folder, 'imports', id, 'Bild (1).png'));
  for (const bad of [`localflow-asset://${id}/..%2F..%2Fnotes`, `localflow-asset://${id}/`, 'file:///etc/passwd', `localflow-asset://short/x`]) assert.throws(() => assetTarget(folder, bad), undefined, bad);
  for (const bad of ['a:b.txt', 'CON', 'con.txt', 'end.', 'what?.png', 'a\\..\\..\\b']) assert.throws(() => assetTarget(folder, url(bad), 'win32'), undefined, bad); assert.ok(assetTarget(folder, url('what?.png'), 'darwin'));
} finally { rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
console.log('SYNC_PACKAGE_OK: pinned tunnel program for Windows and macOS, license, file names');
