/** Links from outside: the pairing code read by the phone's own camera, and things shared from other apps. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const url = new URL(path, 'localflow://home');
    if (url.hostname === 'expo-sharing') return '/share';
    if (url.hostname === 'pair' && url.hash) return `/pair?code=${encodeURIComponent(`localflow://pair${url.hash}`)}`;
    return path;
  } catch { return '/'; }
}
