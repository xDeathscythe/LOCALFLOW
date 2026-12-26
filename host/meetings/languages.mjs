import { execFile } from 'node:child_process';

export const isLanguage = value => typeof value === 'string' && /^[a-z]{2,3}$/.test(value);

/** Languages the user set up in the system. Recognition prefers them when speech alone does not settle it. */
export function parseSystemLanguages(text) {
  return [...new Set((text.replaceAll('\\0', ' ').match(/\b[a-z]{2,3}(?=(?:[-_][A-Za-z0-9]{2,8})+\b)/g) || []))];
}
export function systemLanguages() {
  const [command, args] = process.platform === 'darwin' ? ['defaults', ['read', '-g', 'AppleLanguages']]
    : process.platform === 'win32' ? ['reg', ['query', 'HKCU\\Control Panel\\International\\User Profile', '/v', 'Languages']] : [null];
  const fallback = parseSystemLanguages(`${process.env.LANG || ''} ${Intl.DateTimeFormat().resolvedOptions().locale}`);
  if (!command) return Promise.resolve(fallback);
  return new Promise(resolve => execFile(command, args, { timeout: 3000, windowsHide: true }, (error, output) => {
    const found = error ? [] : parseSystemLanguages(output);
    resolve(found.length ? found : fallback);
  }));
}
