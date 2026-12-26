// Figma with a personal access token: live file links (design, FigJam, slides; also in table cells) and the files of a
// project as a synced database. API: https://developers.figma.com/docs/rest-api/ (X-Figma-Token; 429 with Retry-After,
// which net.cjs keeps for the backoff). File links read the light /files/:key/meta, never the whole document.
const { request, ServiceError } = require('./net.cjs');
const { clean, day } = require('./common.cjs');

const KINDS = { file: 'Design', design: 'Design', board: 'FigJam', proto: 'Prototype', slides: 'Slides', deck: 'Slides', make: 'Make', site: 'Site', buzz: 'Buzz' };
const EDITORS = { figma: 'Design', figjam: 'FigJam', slides: 'Slides', sites: 'Site', buzz: 'Buzz', make: 'Make' };
const figma = {
  name: 'Figma', kind: 'tracker', group: 'files',
  fields: [{ key: 'token', label: 'Personal access token', secret: true, placeholder: 'figd_…' }],
  help: 'Make a token in Figma → Settings → Security → Personal access tokens with read access to file content and metadata (and projects, for synced databases).',
  sourceHelp: 'The link or the ID of a project (figma.com/files/…/project/123)',
  api: (endpoints = {}) => endpoints.figma || 'https://api.figma.com/v1',
  async call(settings, path, endpoints) { return (await request(`${figma.api(endpoints)}${path}`, { headers: { 'X-Figma-Token': settings.token || '' }, privateOk: Boolean(endpoints?.figma), json: true })).json; },
  match(url) {
    if (!/^(www\.)?figma\.com$/i.test(url.host)) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (KINDS[parts[0]] && /^[a-zA-Z0-9]{10,64}$/.test(parts[1] || '')) return { type: 'file', key: parts[1], kind: KINDS[parts[0]], node: url.searchParams.get('node-id') || '' };
    const project = parts.indexOf('project'); if (project >= 0 && /^\d+$/.test(parts[project + 1] || '')) return { type: 'project', id: parts[project + 1] };
    return null;
  },
  async preview(settings, ref, endpoints) {
    if (ref.type === 'project') {
      const json = await figma.call(settings, `/projects/${ref.id}/files`, endpoints), files = json.files || [];
      const newest = files.map(file => file.last_modified).filter(Boolean).sort().at(-1);
      return { service: 'figma', kind: 'project', title: clean(json.name) || 'Figma project', state: `${files.length} files`, tone: 'purple', url: `https://www.figma.com/files/project/${ref.id}`, details: [newest && `updated ${day(newest)}`].filter(Boolean) };
    }
    let file;
    try { file = (await figma.call(settings, `/files/${ref.key}/meta`, endpoints)).file; }
    catch (error) { if (error.status !== 404 && error.status !== 400) throw error; const whole = await figma.call(settings, `/files/${ref.key}?depth=1`, endpoints); file = { name: whole.name, last_touched_at: whole.lastModified, editorType: whole.editorType, thumbnail_url: whole.thumbnailUrl }; }
    const kind = EDITORS[file.editorType] || ref.kind || 'Design';
    return { service: 'figma', kind: 'file', title: clean(file.name), subtitle: [file.folder_name, ref.node && 'a frame inside'].filter(Boolean).join(' · '), state: kind, tone: kind === 'FigJam' ? 'orange' : kind === 'Slides' ? 'blue' : 'purple', url: `https://www.figma.com/${ref.kind === 'FigJam' ? 'board' : 'design'}/${ref.key}`,
      details: [file.last_touched_by?.handle && `edited by ${file.last_touched_by.handle}`, file.last_touched_at && `updated ${day(file.last_touched_at)}`, file.creator?.handle && `made by ${file.creator.handle}`].filter(Boolean) };
  },
  async test(settings, endpoints) { const me = await figma.call(settings, '/me', endpoints); return { ok: true, account: me.handle, detail: `Signed in as ${me.handle}` }; },
  async issues(settings, source, endpoints) {
    const text = clean(source.project || source.query, 300), id = /project\/(\d+)/.exec(text)?.[1] || (/^\d+$/.test(text) ? text : '');
    if (!id) throw new ServiceError('Enter the link or the ID of a Figma project.');
    const json = await figma.call(settings, `/projects/${id}/files`, endpoints);
    const items = (json.files || []).slice(0, 5000).map(file => ({ title: clean(file.name) || 'Untitled', key: file.key, project: clean(json.name), updated: day(file.last_modified), link: `https://www.figma.com/design/${file.key}` }));
    return { key: 'key', items, columns: [{ key: 'title', name: 'Name', type: 'title' }, { key: 'key', name: 'ID', type: 'text' }, { key: 'project', name: 'Project', type: 'select' }, { key: 'updated', name: 'Updated', type: 'date' }, { key: 'link', name: 'Link', type: 'url' }] };
  },
};

module.exports = { figma };
