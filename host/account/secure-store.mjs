import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { readJsonFile, writeJsonFile } from '../niwa/host/niwa-store.mjs';

// DPAPI binds credentials to this Windows user. Plaintext never enters argv or logs.
function dpapi(value, decrypt) {
  if (process.platform !== 'win32') return Promise.reject(new Error('An OS credential store is required on this platform.'));
  const script = `Add-Type -AssemblyName System.Security; $v=[Console]::In.ReadToEnd(); $b=${decrypt ? '[Convert]::FromBase64String($v)' : '[Text.Encoding]::UTF8.GetBytes($v)'}; $r=[Security.Cryptography.ProtectedData]::${decrypt ? 'Unprotect' : 'Protect'}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write(${decrypt ? '[Text.Encoding]::UTF8.GetString($r)' : '[Convert]::ToBase64String($r)'});`;
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.resume();
    const timer = setTimeout(() => { child.kill(); reject(new Error('Windows credential protection timed out.')); }, 15_000);
    child.once('error', () => { clearTimeout(timer); reject(new Error('Windows credential protection is unavailable.')); });
    child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve(output) : reject(new Error('Windows credential protection failed.')); });
    child.stdin.end(value);
  });
}

// macOS keeps a random AES-256 key in the login Keychain; credentials.json holds only ciphertext.
// LOCALFLOW_KEYCHAIN selects another keychain file (tests). Secrets never enter argv or logs.
function security(args, input = '') {
  return new Promise((resolve, reject) => {
    const child = spawn('/usr/bin/security', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.resume();
    const timer = setTimeout(() => { child.kill(); reject(new Error('The macOS Keychain timed out.')); }, 15_000);
    child.once('error', () => { clearTimeout(timer); reject(new Error('The macOS Keychain is unavailable.')); });
    child.once('exit', code => { clearTimeout(timer); resolve({ code, output: output.trim() }); });
    child.stdin.end(input);
  });
}
let keychainKey = null;
function macKey() {
  keychainKey ||= (async () => {
    const keychain = process.env.LOCALFLOW_KEYCHAIN ? [process.env.LOCALFLOW_KEYCHAIN] : [];
    const found = await security(['find-generic-password', '-s', 'LocalFlow account', '-a', 'credentials', '-w', ...keychain]);
    if (found.code === 0 && /^[a-f0-9]{64}$/.test(found.output)) return Buffer.from(found.output, 'hex');
    const key = randomBytes(32).toString('hex');
    // Interactive mode reads the command from stdin, so the key is not visible in the process list.
    await security(['-i'], `add-generic-password -U -s "LocalFlow account" -a credentials -w ${key} ${keychain.map(path => JSON.stringify(path)).join(' ')}\n`);
    const saved = await security(['find-generic-password', '-s', 'LocalFlow account', '-a', 'credentials', '-w', ...keychain]);
    if (saved.output !== key) throw new Error('LocalFlow could not save its key in the macOS Keychain.');
    return Buffer.from(key, 'hex');
  })();
  keychainKey.catch(() => { keychainKey = null; });
  return keychainKey;
}
async function keychain(value, decrypt) {
  const key = await macKey();
  if (!decrypt) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
  }
  const bytes = Buffer.from(value, 'base64'), decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}
const protect = (value, decrypt) => process.platform === 'darwin' ? keychain(value, decrypt) : dpapi(value, decrypt);

/** `file`: another file for other secrets (the keys of connections), protected the same way. */
export function createAccountVault(directory, codec = { encode: value => protect(value, false), decode: value => protect(value, true) }, file = join(directory, 'account', 'credentials.json')) {
  let writing = Promise.resolve();
  return {
    async read() { const saved = readJsonFile(file, null); return saved ? JSON.parse(await codec.decode(saved.protected)) : null; },
    write(value) { const result = writing.then(async () => writeJsonFile(file, value ? { protected: await codec.encode(JSON.stringify(value)) } : null)); writing = result.catch(() => {}); return result; },
  };
}
