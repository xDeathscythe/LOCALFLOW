import type { Platform, Reply } from '../platform/types';
import { LinkError, offline } from './errors';

export type Answer = { status: number; retryAfter: number; data: Uint8Array };
/** One HTTP request that always ends: with an answer, or with an `offline` error. `signal` is the caller's, `route` ends with the address in use. */
export async function request(platform: Platform, url: string, { timeout, signal, route, ...options }: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: Uint8Array; timeout: number; signal?: AbortSignal; route?: AbortSignal }): Promise<Answer> {
  const stop = new AbortController(), abort = (): void => stop.abort(), timer = setTimeout(abort, timeout);
  if (signal?.aborted || route?.aborted) abort();
  signal?.addEventListener('abort', abort); route?.addEventListener('abort', abort);
  try {
    const reply: Reply = await platform.fetch(url, { ...options, signal: stop.signal });
    return { status: reply.status, retryAfter: reply.retryAfter, data: await reply.bytes() };
  } catch { throw signal?.aborted ? new LinkError('cancelled', 'Cancelled.') : offline(); }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); route?.removeEventListener('abort', abort); }
}
export function clearText(data: Uint8Array): { [key: string]: unknown; error?: string; code?: string } {
  try { const value: unknown = JSON.parse(new TextDecoder().decode(data)); return value && typeof value === 'object' ? value as { error?: string } : {}; } catch { return {}; }
}

export const isAway = (endpoint: string): boolean => endpoint.startsWith('https:');
/** Asks every address at once and takes the first that is really this computer. The home network gets a head start. */
export function findComputer(platform: Platform, endpoints: string[], hostId: string, last: string | undefined, signal?: AbortSignal): Promise<string | undefined> {
  return new Promise(resolve => {
    const rest = new AbortController(), stop = (): void => rest.abort();
    let open = endpoints.length;
    const finish = (endpoint?: string): void => { signal?.removeEventListener('abort', stop); resolve(endpoint); rest.abort(); };
    if (!open) finish();
    signal?.addEventListener('abort', stop);
    for (const endpoint of endpoints) void (async () => {
      try {
        if (isAway(endpoint) && endpoints.some(other => !isAway(other))) await new Promise(done => setTimeout(done, endpoint === last ? 250 : 900));
        const { status, data } = await request(platform, `${endpoint}/link/hello`, { method: 'GET', timeout: isAway(endpoint) ? 9000 : 5000, signal: rest.signal });
        if (status === 200 && clearText(data).hostId === hostId) return finish(endpoint);
      } catch { /* another address may answer */ }
      if (!--open) finish();
    })();
  });
}
