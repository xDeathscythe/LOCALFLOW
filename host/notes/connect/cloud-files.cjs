// Shared links of files and folders in Dropbox and Box, read with the own token: name, kind, size, owner, last change.
// Dropbox: https://www.dropbox.com/developers/documentation/http/documentation (sharing/get_shared_link_metadata).
// Box: https://developer.box.com/reference/get-shared-items (the link goes in the BoxApi header).
const { request, ServiceError } = require('./net.cjs');
const { clean, day, size } = require('./common.cjs');

const dropbox = {
  name: 'Dropbox', kind: 'files', group: 'files',
  fields: [{ key: 'token', label: 'Access token', secret: true, placeholder: 'sl.…' }],
  help: 'Make an app at dropbox.com/developers/apps (scoped access, permission sharing.read and account_info.read) and press Generate under Generated access token. Such a token lasts a few hours; enter a new one when it has expired.',
  api: (endpoints = {}) => endpoints.dropbox || 'https://api.dropboxapi.com/2',
  async call(settings, path, body, endpoints) {
    return (await request(`${dropbox.api(endpoints)}${path}`, { method: 'POST', body: body === null ? 'null' : body, headers: { Authorization: `Bearer ${settings.token || ''}`, 'Content-Type': 'application/json' }, privateOk: Boolean(endpoints?.dropbox), json: true })).json;
  },
  match(url) {
    if (!/^(www\.)?dropbox\.com$/i.test(url.host)) return null;
    return /^\/(s|sh|scl\/fi|scl\/fo|l\/scl)\//.test(url.pathname) ? { url: url.href } : null;
  },
  async preview(settings, ref, endpoints) {
    const item = await dropbox.call(settings, '/sharing/get_shared_link_metadata', { url: ref.url }, endpoints), folder = item['.tag'] === 'folder';
    return { service: 'dropbox', kind: folder ? 'folder' : 'file', title: clean(item.name), subtitle: item.path_lower ? clean(item.path_lower.replace(/\/[^/]*$/, ''), 120) : '', state: folder ? 'Folder' : 'File', tone: 'blue', url: ref.url,
      details: [!folder && size(item.size), item.server_modified && `updated ${day(item.server_modified)}`, item.link_permissions?.resolved_visibility?.['.tag'] && `link: ${item.link_permissions.resolved_visibility['.tag'].replace(/_/g, ' ')}`, item.expires && `expires ${day(item.expires)}`].filter(Boolean) };
  },
  async test(settings, endpoints) { const me = await dropbox.call(settings, '/users/get_current_account', null, endpoints); return { ok: true, account: me.name?.display_name, detail: `Signed in as ${me.name?.display_name || me.email}` }; },
};

const box = {
  name: 'Box', kind: 'files', group: 'files',
  fields: [{ key: 'token', label: 'Access token', secret: true }],
  help: 'Make a custom app in the Box Developer Console and copy its developer token (it lasts 60 minutes), or use an access token of your own app. LocalFlow only reads.',
  api: (endpoints = {}) => endpoints.box || 'https://api.box.com/2.0',
  async call(settings, path, endpoints, headers = {}) { return (await request(`${box.api(endpoints)}${path}`, { headers: { Authorization: `Bearer ${settings.token || ''}`, ...headers }, privateOk: Boolean(endpoints?.box), json: true })).json; },
  match(url) {
    if (!/(^|\.)box\.com$/i.test(url.hostname)) return null;
    const shared = /^\/(s|v)\/[\w-]+/.exec(url.pathname); if (shared) return { link: `${url.origin}${url.pathname}` };
    const item = /^\/(file|folder)\/(\d+)/.exec(url.pathname); return item ? { type: item[1], id: item[2] } : null;
  },
  async preview(settings, ref, endpoints) {
    const fields = 'name,size,modified_at,modified_by,owned_by,path_collection,item_collection,type';
    if (ref.link && /[\r\n&]/.test(ref.link)) throw new ServiceError('This Box link cannot be read.');
    const item = ref.link ? await box.call(settings, `/shared_items?fields=${fields}`, endpoints, { BoxApi: `shared_link=${ref.link}` }) : await box.call(settings, `/${ref.type === 'file' ? 'files' : 'folders'}/${ref.id}?fields=${fields}`, endpoints);
    const folder = item.type === 'folder', path = (item.path_collection?.entries || []).map(entry => entry.name).filter(name => name !== 'All Files').join(' / ');
    return { service: 'box', kind: folder ? 'folder' : 'file', title: clean(item.name), subtitle: clean(path, 120), state: folder ? 'Folder' : 'File', tone: 'blue', url: ref.link || `https://app.box.com/${ref.type}/${ref.id}`,
      details: [!folder && size(item.size), folder && item.item_collection?.total_count !== undefined && `${item.item_collection.total_count} items`, item.owned_by?.name && `owner ${item.owned_by.name}`, item.modified_by?.name && `edited by ${item.modified_by.name}`, item.modified_at && `updated ${day(item.modified_at)}`].filter(Boolean) };
  },
  async test(settings, endpoints) { const me = await box.call(settings, '/users/me?fields=name,login', endpoints); return { ok: true, account: me.name, detail: `Signed in as ${me.name}` }; },
};

module.exports = { dropbox, box };
