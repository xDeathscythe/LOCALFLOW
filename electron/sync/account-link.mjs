// Account link for this computer, adapted from Niwa Code host/account-link.mjs.
// The device ID is kept outside the link, so signing out and in again continues the same event stream.
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { readJsonFile, writeJsonFile } from '../niwa/host/niwa-store.mjs';
import { token, verifyAccountTicket } from './protocol.mjs';

export function createAccountLink(dataDir) {
  const deviceFile = join(dataDir, 'device.json'), linkFile = join(dataDir, 'account-link.json');
  let device = readJsonFile(deviceFile, null);
  if (!device?.deviceId) { device = { deviceId: randomUUID(), name: hostname().replace(/\.local$/, '') || 'Computer', port: 0 }; writeJsonFile(deviceFile, device); }
  let state = readJsonFile(linkFile, null);
  const usedTickets = new Map();
  const save = () => (state ? writeJsonFile(linkFile, state) : null);

  return {
    device: () => ({ ...device }),
    setDevice(patch) {
      if (patch.name !== undefined) {
        const name = String(patch.name).trim();
        if (!name || name.length > 60) throw new Error('Enter a computer name of 1–60 characters.');
        device.name = name;
      }
      if (patch.port !== undefined) device.port = Number(patch.port) || 0;
      writeJsonFile(deviceFile, device);
      return { ...device };
    },
    linked: () => Boolean(state?.ownerUserId),
    status() {
      return state ? {
        enabled: true, environmentId: device.deviceId, name: device.name, endpoint: state.endpoint || '', syncHere: Boolean(state.syncHere),
        ownerUserId: state.ownerUserId, account: state.account || null, linkedAt: state.linkedAt, updatedAt: state.updatedAt, error: state.error || '',
      } : { enabled: false, environmentId: device.deviceId, name: device.name, syncHere: false };
    },
    // Published to the account's metadata by the signed-in account page; the secret signs device tickets.
    environment() {
      if (!state) return null;
      return { id: device.deviceId, name: device.name, endpoint: state.endpoint || '', secret: state.environmentSecret, syncHere: Boolean(state.syncHere) };
    },
    link({ ownerUserId, account }) {
      if (!ownerUserId) throw new Error('A signed-in LocalFlow account is required.');
      if (state?.ownerUserId && state.ownerUserId !== ownerUserId) state = null;
      state = {
        ...state, ownerUserId, account: account || state?.account || null,
        environmentSecret: state?.environmentSecret || token(), syncHere: state?.syncHere ?? true,
        linkedAt: state?.linkedAt || new Date().toISOString(), updatedAt: new Date().toISOString(), usedTickets: state?.usedTickets || [],
      };
      save();
      return this.status();
    },
    update(patch) {
      if (!state) return this.status();
      state = { ...state, ...patch, updatedAt: new Date().toISOString() };
      save();
      return this.status();
    },
    consumeTicket(ticket) {
      if (!state?.environmentSecret) throw new Error('This computer is not linked to a LocalFlow account.');
      const claims = verifyAccountTicket(state.environmentSecret, ticket, device.deviceId);
      const persisted = (state.usedTickets || []).filter(({ expiresAt }) => expiresAt >= Date.now());
      if (claims.userId !== state.ownerUserId || usedTickets.has(claims.nonce) || persisted.some(({ nonce }) => nonce === claims.nonce)) throw new Error('Invalid or reused device ticket.');
      usedTickets.set(claims.nonce, claims.expiresAt);
      state = { ...state, usedTickets: [...persisted, { nonce: claims.nonce, expiresAt: claims.expiresAt }] };
      save();
      return claims;
    },
    unlink() { state = null; writeJsonFile(linkFile, null); },
  };
}
