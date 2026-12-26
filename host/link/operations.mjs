import { activityOperations } from './activity.mjs';
import { extname, join } from 'node:path';
import { mimeTypes, storeUploads } from '../notes/uploads.mjs';
import { readNoteAsset } from '../remote/assets.mjs';
import { linkError } from './errors.mjs';

// Everything a phone can do. There is no way from here to settings, a shell or a path.
export function createOperations({ directory, ai, notes, garden, status, transcriber, meetings, events }) {
  const operations = {
    ...activityOperations(notes, ai),
    status,
    'meeting.upload': (args, call) => meetings.upload(args, call),
    transcribe: transcriber.start, 'transcribe.wait': transcriber.wait, 'transcribe.cancel': transcriber.cancel, upload: transcriber.upload,
    events: ({ after }, { signal }) => events.wait(after, signal),
    'notes.snapshot': () => notes.syncSnapshot(),
    'notes.changes': ({ cursor, limit }) => notes.syncChanges({ cursor, limit }),
    'notes.read': ({ id }) => notes.syncRead(id),
    'notes.readMany': ({ ids }) => notes.syncReadMany({ ids }),
    'notes.apply': (args, { device }) => notes.syncApply({ ...args, deviceId: device.id, phone: true }),
    'notes.trash': async () => ({ items: (await notes.trash()).reverse() }),
    'notes.search': ({ query, limit }) => notes.quickSearch({ query, limit }),
    async 'notes.asset'({ noteId, url, offset, etag }, call) {
      const { data, ...asset } = await readNoteAsset({ directory, notes, noteId, url, offset, etag });
      call.attachment = Buffer.from(data, 'base64');
      return { ...asset, mime: mimeTypes[extname(asset.name).toLowerCase()] || 'application/octet-stream' };
    },
    async 'notes.upload'({ name, mime }, { payload }) {
      if (typeof name !== 'string' || name.length > 300) throw linkError('invalid', 'A file name is required.');
      const type = Object.keys(mimeTypes).find(extension => mimeTypes[extension] === mime);
      return (await storeUploads(join(directory, 'notes'), [{ name: extname(name.replaceAll('\\', '/')) || !type ? name : name + type, data: payload }]))[0];
    },
    'database.page': args => notes.databasePage(args),
    'database.row': ({ id, rowId, pageId }) => notes.databaseRow({ id, rowId, pageId }),
    'database.patch': args => notes.databasePatch({ ...args, phone: true }),
    'database.addRow': ({ id, label, values, templateId }) => notes.databaseAddRow({ id, label, values, templateId, phone: true }),
    'database.convert'({ id, revision, property, type, preview }) {
      if (!revision || typeof revision !== 'string') throw linkError('invalid', 'A database revision is required.');
      return notes.call('databaseConvertProperty', { id, revision, property, type, preview: !!preview, phone: true });
    },
    'database.templateRow'({ id, revision, templateId }) {
      if (!revision || typeof revision !== 'string' || !templateId || typeof templateId !== 'string') throw linkError('invalid', 'Choose a template and database revision.');
      return notes.databaseAddRow({ id, revision, templateId, phone: true });
    },
    'database.options': ({ id }) => notes.databaseOptions(id),
    garden({ action, value }) { if (typeof action !== 'string' || !/^[a-z]{2,20}$/i.test(action)) throw linkError('invalid', 'Choose a garden action.'); return garden(action, value); },
  };
  return async function perform(op, args = {}, call) {
    try {
      if (typeof op !== 'string' || !Object.hasOwn(operations, op)) throw linkError('unknown', 'This computer does not know this operation. Update LocalFlow.');
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw linkError('invalid', 'Arguments must be an object.');
      return { answer: { ok: true, value: await operations[op](args, call) ?? null }, attachment: call.attachment };
    } catch (error) {
      // A system error names a file on this computer; its text stays here.
      return { answer: { ok: false, error: error.syscall ? 'The computer could not read or write its files.' : error.message, code: error.link ? error.code : error.status === 412 ? 'changed' : 'failed' } };
    }
  };
}
