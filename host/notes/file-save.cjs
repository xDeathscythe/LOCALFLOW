// Saves something the interface made (a chart, a CSV file) where the user wants it.
const { writeFile } = require('node:fs/promises');
const allowed = { png: 'base64', svg: 'utf8', csv: 'utf8' };
exports.createFileSave = ({ native }) => ({
  async fileSave({ name, extension, content }) {
    const encoding = allowed[extension]; if (!encoding || typeof content !== 'string' || content.length > 100_000_000) throw new Error('This file cannot be saved.');
    const defaultName = `${String(name || 'LocalFlow').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/[. ]+$/, '').slice(0, 120) || 'LocalFlow'}.${extension}`;
    const target = await native('save-dialog', { title: `Save ${extension.toUpperCase()} file`, defaultName, extensions: [extension] }); if (!target) return null;
    // Excel on Windows reads a CSV file as UTF-8 only with this mark.
    await writeFile(target, encoding === 'base64' ? Buffer.from(content, 'base64') : (extension === 'csv' ? '\uFEFF' : '') + content, encoding === 'base64' ? undefined : 'utf8'); return target;
  },
});
