// Own emoji: a name and a picture. The interface offers them in the icon picker, after ":" and as :name: in the text.
import { validatePresentation } from './presentation.mjs';

export const emojiName = value => { const text = String(value ?? '').trim().toLowerCase().replace(/^:+|:+$/g, '').replace(/[\s-]+/g, '_'); if (!/^[\p{L}\p{N}_+]{1,40}$/u.test(text)) throw new Error('An emoji name has 1 to 40 letters, digits, _ or +.'); return text; };
export const createEmojiLibrary = context => {
  const db = context.storage.db; db.exec('CREATE TABLE IF NOT EXISTS notes_emoji(name TEXT PRIMARY KEY,icon TEXT NOT NULL,added TEXT NOT NULL) WITHOUT ROWID;');
  const list = () => db.prepare('SELECT name,icon,added FROM notes_emoji ORDER BY name').all().map(row => ({ name: row.name, icon: row.icon, added: row.added }));
  const changed = () => context.emit({ ids: ['emoji'], tree: false });
  return { methods: {
    emojiList() { return list(); },
    /** Adds an emoji, or renames or replaces the picture of the one named `previous`. */
    emojiSave({ name, icon, previous } = {}) {
      const key = emojiName(name), picture = validatePresentation({ icon }).icon; if (!picture) throw new Error('Choose a picture for the emoji.');
      const old = previous ? db.prepare('SELECT added FROM notes_emoji WHERE name=?').get(emojiName(previous)) : null;
      if (db.prepare('SELECT 1 FROM notes_emoji WHERE name=?').get(key) && emojiName(previous ?? '_') !== key) throw new Error(`There is already an emoji named :${key}:.`);
      if (old) db.prepare('DELETE FROM notes_emoji WHERE name=?').run(emojiName(previous));
      if (db.prepare('SELECT count(*) AS count FROM notes_emoji').get().count >= 2000) throw new Error('The emoji library holds at most 2000 emoji.');
      db.prepare('INSERT INTO notes_emoji VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET icon=excluded.icon').run(key, picture, old?.added || new Date().toISOString()); changed(); return list();
    },
    emojiRemove({ name } = {}) { db.prepare('DELETE FROM notes_emoji WHERE name=?').run(emojiName(name)); changed(); return list(); },
  }, reads: ['emojiList'] };
};
