// The real computer side (host/link, notes, gardens) on a temporary profile, with a pretend speech model.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLinkService } from '../../host/link/index.mjs';
import { createNotesService } from '../../host/notes-service.mjs';
import { createGardens } from '../../host/garden/index.mjs';
import './setup.mjs';
import { createPlatform } from './platform.mjs';

const { createCore } = await import('@/core/core');
export const sleep = milliseconds => new Promise(done => setTimeout(done, milliseconds));
export async function until(check, what, seconds = 20) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(20)) { const value = await check(); if (value) return value; }
  throw new Error(`Timed out: ${typeof what === "function" ? what() : what}`);
}

export async function createHost({ makeMeetings, ai } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'lf-phone-')), sent = [], phones = [];
  let link, saved = null, count = 0;
  const speech = { sent, slow: 0, fail: null, busy: false };
  const transcription = {
    isBusy: () => speech.busy, cancel() {},
    async send(_action, { path, options }) {
      const audio = readFileSync(path); speech.inspect?.(audio); sent.push({ size: audio.length, options });
      if (speech.slow) await sleep(speech.slow);
      if (speech.fail) throw new Error(speech.fail);
      const text = `Phrase of ${Math.round((audio.length - 44) / 32000)} seconds.`;
      return { rawText: text, polishedText: options.cleanup ? `Clean: ${text}` : '', language: 'en', duration: (audio.length - 44) / 32000, segments: [] };
    },
  };
  const notes = createNotesService(directory, change => link?.notice('niwa-event', { type: 'notes-changed', ...change }));
  const gardens = createGardens({ directory, notes, generate: async () => { throw new Error('No model in this test.'); }, notify: value => link?.notice('garden-state', value) });
  const meetings = await makeMeetings?.({ directory, notes, transcription });
  link = createLinkService({
    ai, getMeetings: meetings && (async () => meetings),
    directory, notes, transcription, garden: gardens.call, version: '0.4.0', name: () => 'Studio', firewall: null,
    vault: { read: async () => saved && structuredClone(saved), write: async value => { saved = structuredClone(value); } },
    status: async () => ({ speech: { model: 'large-v3', language: 'auto', ready: true }, ai: true }),
  });
  await link.call('enable');
  const host = {
    directory, notes, gardens, link, speech,
    code: async () => (await link.call('code')).text,
    /** A phone on a folder of its own; the same name again is the same phone after a restart. */
    phone(name = `phone-${++count}`) {
      const net = { down: false }, frames = {}, platform = createPlatform(join(directory, 'phones', name), { net, frames });
      const core = createCore(platform), phone = {
        ...core, ...core.actions, name, net, frames, platform, page: id => core.store.page(id).get().page, tree: () => core.store.tree.get(),
        cut() { net.down = true; platform.wake(true); }, plug() { net.down = false; core.actions.reconnect(); },
        settled: () => until(() => { const { phase, unsent } = core.store.sync.get(); return core.store.link.get().phase === 'online' && phase === 'idle' && unsent === 0; }, () => `${name} settled: ${JSON.stringify([core.store.link.get(), core.store.sync.get()])}`),
        async quit() { core.close(); await core.engine.idle(); platform.close(); },
      };
      phones.push(phone); return phone;
    },
    async close() { for (const phone of phones) { phone.close(); await phone.engine.idle().catch(() => {}); try { phone.platform.close(); } catch { /* closed by quit */ } } await link.close(); await meetings?.close(); await notes.close?.(); await sleep(100); rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); },
  };
  return host;
}
/** Microphone samples: `seconds` of a voice-like sound, then a pause. */
export function speech(seconds, pause = 1) {
  const samples = new Float32Array(Math.round((seconds + pause) * 16000));
  for (let i = 0; i < seconds * 16000; i++) samples[i] = .3 * Math.sin(i / 16000 * 2 * Math.PI * 180) * (.6 + .4 * Math.sin(i / 16000 * 2 * Math.PI * 4));
  for (let i = 0; i < samples.length; i++) samples[i] += (Math.random() - .5) * .001;
  return samples;
}
