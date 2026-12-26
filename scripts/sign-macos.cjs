const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function signingIdentity() {
  if (process.env.LOCALFLOW_CODESIGN_IDENTITY) return process.env.LOCALFLOW_CODESIGN_IDENTITY;
  const listing = execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' });
  const choices = [...listing.matchAll(/\b([0-9A-F]{40}) "(Apple Development: [^"]+)"/gi)];
  // Renewals may have identical names. Select by fingerprint so codesign isn't ambiguous.
  if (new Set(choices.map(match => match[2])).size === 1) return choices[0][1];
  throw Error('Set LOCALFLOW_CODESIGN_IDENTITY to a signing certificate fingerprint. For a disposable build only, use "-" (privacy grants will expire).');
}

// Resources contains stand-alone executables and dylibs that codesign --deep treats as data.
// Inspect file headers rather than trusting extensions or executable bits. Never follow symlinks.
function* binaries(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* binaries(file);
    if (!entry.isFile()) continue;
    const fd = fs.openSync(file, 'r');
    const header = Buffer.alloc(8);
    try { if (fs.readSync(fd, header) !== 8) continue; } finally { fs.closeSync(fd); }
    const magic = header.readUInt32BE();
    if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xbebafeca, 0xbfbafeca, 0xcafebabf].includes(magic)
      || (magic === 0xcafebabe && header.readUInt32BE(4) < 32)) yield file;
  }
}

function signPackage(app, identifier) {
  const identity = signingIdentity();
  const resources = path.join(app, 'Contents', 'Resources');
  const sign = (file, id, flags = []) => {
    execFileSync('codesign', ['--force', '--sign', identity, '--identifier', id, ...flags, file], { stdio: 'pipe' });
    execFileSync('codesign', ['--verify', '--strict', file]);
    // With an Apple certificate codesign generates a certificate-based designated requirement.
    // A hash-based requirement would change with every rebuild.
    if (identity !== '-') {
      const rule = execFileSync('codesign', ['-d', '-r-', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      if (!rule.replaceAll('"', '').includes(`identifier ${id} and`) || !rule.includes('anchor apple') || rule.includes('cdhash')) {
        throw Error('Unstable designated requirement for ' + path.basename(file));
      }
    }
  };
  let count = 0;
  for (const file of binaries(resources)) {
    const name = path.basename(file).replace(/[^a-zA-Z0-9.-]/g, '-');
    sign(file, `${identifier}.${name}`, ['--preserve-metadata=entitlements,flags,runtime']);
    count++;
  }
  sign(app, identifier);
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  console.log(`Signed LocalFlow and ${count} nested binaries${identity === '-' ? ' (ad hoc)' : ''}.`);
}
module.exports = { signPackage };
