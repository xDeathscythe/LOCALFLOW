// Store work behind single blocks: a simple table that becomes a database, and the places that show a synced block.
const dates = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
const number = text => /^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(text) ? Number(text.replaceAll(',', '')) : null;

/** The type that fits every filled cell of a column, otherwise text. */
export function guessColumn(values) {
  const filled = values.map(value => value.trim()).filter(Boolean);
  if (!filled.length) return 'text';
  if (filled.every(value => /^(yes|no|true|false|x|✓|✔|☑|☐)$/i.test(value))) return 'checkbox';
  if (filled.every(value => number(value) !== null)) return 'number';
  if (filled.every(value => dates.test(value))) return 'date';
  if (filled.every(value => /^https?:\/\/\S+$/i.test(value))) return 'url';
  if (filled.every(value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return 'email';
  return 'text';
}
const convert = (type, text) => {
  const value = text.trim();
  if (type === 'checkbox') return /^(yes|true|x|✓|✔|☑)$/i.test(value);
  if (!value) return null;
  return type === 'number' ? number(value) : type === 'date' ? { start: value } : value;
};

export function createPageBlocks({ storage, methods, find }) {
  return {
    reads: ['syncedPlaces'],
    methods: {
      tableToDatabase({ parentId, label, header = true, rows }) {
        if (!Array.isArray(rows) || !rows.length || rows.length > 5000 || rows.some(row => !Array.isArray(row) || row.length > 100 || row.some(cell => typeof cell !== 'string'))) throw new Error('This table cannot become a database.');
        const width = Math.max(...rows.map(row => row.length)), body = header ? rows.slice(1) : rows;
        const database = methods.create({ kind: 'database', label: label?.trim() || 'Table', parentId });
        const { properties, revision } = storage.database.metadata(database.id), title = properties.find(property => property.type === 'title');
        const names = new Set(), columns = Array.from({ length: width }, (_, index) => {
          const base = (header && rows[0][index]?.trim().slice(0, 200)) || (index ? `Column ${index + 1}` : 'Name');
          let name = base; for (let count = 2; names.has(name.toLowerCase()); count++) name = `${base} ${count}`;
          names.add(name.toLowerCase());
          return index ? { id: `column-${index}`, name, type: guessColumn(body.map(row => row[index] || '')) } : { ...title, name };
        });
        methods.databasePatch({ id: database.id, revision, properties: columns });
        const values = [];
        for (const row of body) {
          const page = methods.create({ label: (row[0]?.trim() || 'Untitled').slice(0, 300), parentId: database.id });
          values.push({ id: page.id, values: Object.fromEntries(columns.slice(1).map((column, index) => [column.id, convert(column.type, row[index + 1] || '')])) });
        }
        if (values.length && width > 1) methods.databasePatch({ id: database.id, revision: storage.database.metadata(database.id).revision, rows: values });
        return { id: database.id, label: database.label };
      },
      /** Pages that show this synced block, most recently edited first. */
      syncedPlaces({ sourceId }) {
        if (!/^[\w-]{1,100}$/.test(sourceId || '')) throw new Error('Invalid note ID.');
        return storage.db.prepare('SELECT id FROM documents WHERE instr(rich,?)>0').all(`"sourceId":"${sourceId}"`).map(row => find(row.id)).filter(Boolean)
          .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).map(item => ({ id: item.id, label: item.label }));
      },
    },
  };
}
