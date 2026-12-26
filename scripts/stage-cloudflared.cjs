#!/usr/bin/env node
// Stages the pinned cloudflared release into runtime/tools/cloudflared for the installer.
// LocalFlow uses it for Remote Notes and the sync between the owner's computers. The program is not in the repository.
// Usage: node scripts/stage-cloudflared.cjs [--platform darwin|win32] [--arch arm64|x64] [--output folder]
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');

const VERSION = '2026.11.1';
// SHA-256 of the release assets published on github.com/cloudflare/cloudflared/releases/tag/2026.11.1.
const ASSETS = {
  'darwin-arm64': { name: 'cloudflared-darwin-arm64.tgz', sha256: '02fe4bcf08f2c09699cff30658228a739a0c47fb75f3653d1b8772a27ade4462' },
  'darwin-x64': { name: 'cloudflared-darwin-amd64.tgz', sha256: '5e0403b188dfee71fbd9b995e7dc9910d61b661c52371935ab6475d41185632f' },
  'win32-x64': { name: 'cloudflared-windows-amd64.exe', sha256: '341deda3db5ec498a0482254d6c38c0b7cf01a30c37bb5dd95d2216d08955e35' },
};

const option = name => { const index = process.argv.indexOf(`--${name}`); return index > 0 ? process.argv[index + 1] : undefined; };
const platform = option('platform') || process.platform, arch = option('arch') || process.arch;
const asset = ASSETS[`${platform}-${arch}`];
if (!asset) throw new Error(`cloudflared is not staged for ${platform}-${arch}.`);

const root = resolve(option('output') || join(__dirname, '..', 'runtime', 'tools', 'cloudflared'));
const executable = join(root, platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const stamp = join(root, 'cloudflared.json');
const sha256 = data => createHash('sha256').update(data).digest('hex');
const current = existsSync(stamp) && existsSync(executable) ? JSON.parse(readFileSync(stamp, 'utf8')) : null;
if (current?.version === VERSION && current.asset === asset.name && current.executableSha256 === sha256(readFileSync(executable))) {
  console.log(`cloudflared ${VERSION} is already staged.`);
  process.exit(0);
}

(async () => {
  const url = `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}/${asset.name}`;
  const response = await fetch(url, { redirect: 'follow' });
  // A wrong or changed file is never used: the checksum decides, not the address.
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== asset.sha256) throw new Error(`Checksum mismatch for ${asset.name}.`);

  mkdirSync(dirname(root), { recursive: true }); const work = mkdtempSync(join(dirname(root), '.cloudflared-'));
  try {
    const staged = join(work, 'cloudflared' + (platform === 'win32' ? '.exe' : ''));
    if (asset.name.endsWith('.tgz')) {
      writeFileSync(join(work, asset.name), data);
      execFileSync('tar', ['-xzf', join(work, asset.name), '-C', work, 'cloudflared'], { stdio: 'inherit' });
    } else writeFileSync(staged, data);
    chmodSync(staged, 0o755);
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    renameSync(staged, executable);
    writeFileSync(stamp, JSON.stringify({ version: VERSION, asset: asset.name, assetSha256: asset.sha256, executableSha256: sha256(readFileSync(executable)) }, null, 2) + '\n');
  } finally { rmSync(work, { recursive: true, force: true }); }
  console.log(`Staged cloudflared ${VERSION} (${platform}-${arch}).`);
})().catch(error => { console.error(error.message); process.exit(1); });
