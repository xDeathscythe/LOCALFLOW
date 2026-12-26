import { LinkError } from './errors';
import { decode } from './frames';

export type PairingCode = { name: string; hostId: string; hostKey: string; secret: Uint8Array; endpoints: string[] };
const PREFIX = 'localflow://pair#';
const isAddress = (value: unknown): value is string => typeof value === 'string' && /^https?:\/\/[^/\s]+$/.test(value);

export const addresses = (value: unknown): string[] => Array.isArray(value) ? value.filter(isAddress).slice(0, 12) : [];
export function readCode(text: string): PairingCode {
  try {
    if (!text.startsWith(PREFIX)) throw new Error('Another kind of code.');
    const { v, n, h, k, s, e } = JSON.parse(new TextDecoder().decode(decode(text.slice(PREFIX.length).trim()))) as Record<string, string>;
    const secret = decode(s), endpoints = addresses(e);
    if (Number(v) !== 1 || !h || decode(k).length !== 65 || secret.length !== 32 || !endpoints.length) throw new Error('An incomplete code.');
    return { name: String(n), hostId: h, hostKey: k, secret, endpoints };
  } catch { throw new LinkError('code', 'This is not a LocalFlow code. On the computer, open Phone in LocalFlow and scan the code shown there.'); }
}
