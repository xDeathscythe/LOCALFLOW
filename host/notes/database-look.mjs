// Icon and cover of a database page. Notes save theirs together with the text; a database has none.
import { validatePresentation } from './presentation.mjs';
const keys = ['icon', 'iconText', 'cover', 'coverPosition'];
export const createDatabaseLook = ({ find, commit }) => ({ methods: {
  databaseLook({ id, look }) {
    const item = find(id); if (item?.kind !== 'database') throw new Error('Database not found.');
    if (look) { const next = { ...item.presentation }; for (const key of keys) if (key in look) { if (look[key] == null || look[key] === '') delete next[key]; else next[key] = look[key]; } item.presentation = validatePresentation(next); item.updatedAt = new Date().toISOString(); commit([id], false, true); }
    const value = item.presentation || {}; return { label: item.label, look: Object.fromEntries(keys.filter(key => value[key] !== undefined).map(key => [key, value[key]])) };
  },
} });
