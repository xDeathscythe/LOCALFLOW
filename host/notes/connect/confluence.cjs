// Confluence with the own Atlassian key (the same API token as Jira Cloud works; Server and Data Center take a personal
// access token): live page links and a whole space, or one page with everything below it, as a page tree for the
// importer (host/notes/import/services.mjs). Cloud: REST v2 (/wiki/api/v2, cursor in _links.next); Server and Data
// Center: /rest/api/content with start and limit. https://developer.atlassian.com/cloud/confluence/rest/v2/
const { request, ServiceError } = require('./net.cjs');
const { clean, day, hostOf, trimSlash, basic } = require('./common.cjs');

const MAX_PAGES = 3000;
const confluence = {
  name: 'Confluence', kind: 'pages', group: 'work',
  fields: [{ key: 'base', label: 'Confluence address', placeholder: 'https://your-team.atlassian.net/wiki' }, { key: 'email', label: 'Mail address of the account (Cloud)', optional: true, placeholder: 'name@example.org' }, { key: 'token', label: 'API token', secret: true }],
  help: 'Confluence Cloud: an API token from id.atlassian.com → Security → API tokens with the mail address of your account (the token of the Jira connection works too). Server or Data Center: a personal access token from your profile, without a mail address. Used for live page links and to import spaces.',
  cloud: settings => /\.atlassian\.net$/i.test(hostOf(trimSlash(settings.base))),
  /** Cloud pages and the API are below /wiki; a server may have its own context path. */
  wiki(settings) { const base = trimSlash(settings.base); if (!base) throw new ServiceError('Enter the address of your Confluence.'); return confluence.cloud(settings) ? `${new URL(base).origin}/wiki` : base; },
  async call(settings, path, { raw = false, limit } = {}) {
    const wiki = confluence.wiki(settings), address = /^https?:/.test(path) ? path : path.startsWith('/wiki/') && confluence.cloud(settings) ? `${new URL(wiki).origin}${path}` : `${wiki}${path}`;
    if (new URL(address).origin !== new URL(wiki).origin) throw new ServiceError('Confluence pointed to another address.');
    const answer = await request(address, { headers: { Authorization: settings.email ? basic(settings.email, settings.token) : `Bearer ${settings.token || ''}`, ...(raw ? { Accept: '*/*' } : {}) }, privateOk: true, json: !raw, ...(limit ? { limit } : {}) });
    return raw ? answer : answer.json;
  },
  match(url, settings) {
    let wiki; try { wiki = confluence.wiki(settings); } catch { return null; }
    if (url.host.toLowerCase() !== hostOf(wiki)) return null;
    const id = /\/spaces\/[^/]+\/pages\/(\d+)/.exec(url.pathname)?.[1] || (/viewpage\.action$/.test(url.pathname) && url.searchParams.get('pageId'));
    return id && /^\d+$/.test(id) ? { id } : null;
  },
  async preview(settings, ref) {
    if (confluence.cloud(settings)) {
      const page = await confluence.call(settings, `/api/v2/pages/${ref.id}`), space = await confluence.call(settings, `/api/v2/spaces/${page.spaceId}`).catch(() => null);
      return { service: 'confluence', kind: 'page', title: clean(page.title), subtitle: space?.name || '', state: page.status === 'current' ? 'Published' : page.status === 'draft' ? 'Draft' : clean(page.status, 30), tone: page.status === 'current' ? 'blue' : 'gray', url: `${confluence.wiki(settings)}${page._links?.webui || `/pages/viewpage.action?pageId=${ref.id}`}`, details: [page.version?.number && `version ${page.version.number}`, page.version?.createdAt && `updated ${day(page.version.createdAt)}`].filter(Boolean) };
    }
    const page = await confluence.call(settings, `/rest/api/content/${ref.id}?expand=space,version`);
    return { service: 'confluence', kind: 'page', title: clean(page.title), subtitle: page.space?.name || '', state: page.status === 'current' ? 'Published' : clean(page.status, 30), tone: 'blue', url: `${confluence.wiki(settings)}${page._links?.webui || ''}`, details: [page.version?.by?.displayName && `edited by ${page.version.by.displayName}`, page.version?.when && `updated ${day(page.version.when)}`].filter(Boolean) };
  },
  async test(settings) { const me = await confluence.call(settings, '/rest/api/user/current'); if (me.type === 'anonymous') throw new ServiceError('The key was not accepted. Check it or make a new one.'); return { ok: true, account: me.displayName, detail: `Signed in as ${me.displayName}` }; },
  /** source: a space key, or the link of a page (that page and everything below it). */
  parse(source) {
    const text = clean(source.space || source.query, 500); if (!text) throw new ServiceError('Enter a space key or the link of a page.');
    const page = /\/pages\/(\d+)/.exec(text)?.[1] || (/[?&]pageId=(\d+)/.exec(text)?.[1]), space = /\/spaces\/([^/?#]+)/.exec(text)?.[1] || (/^~?[A-Za-z0-9_-]{1,255}$/.test(text) ? text : '');
    if (!page && !space) throw new ServiceError('Enter a space key such as TEAM or the link of a page.'); return { page, space: space && decodeURIComponent(space) };
  },
  /** { space: { key, name }, pages: [{ id, parentId, title, storage, createdAt, updatedAt, author, url }], comments(id), attachments(id) } */
  async exportSpace(settings, source, progress = () => {}) {
    const { page: rootPage, space: key } = confluence.parse(source), cloud = confluence.cloud(settings), wiki = confluence.wiki(settings), pages = [];
    let space;
    if (cloud) {
      if (rootPage) { const root = await confluence.call(settings, `/api/v2/pages/${rootPage}?body-format=storage`); space = await confluence.call(settings, `/api/v2/spaces/${root.spaceId}`); }
      else { const found = await confluence.call(settings, `/api/v2/spaces?keys=${encodeURIComponent(key)}`); space = found.results?.[0]; if (!space) throw new ServiceError(`Confluence has no space “${key}”, or the key cannot see it.`); }
      let next = `/api/v2/spaces/${space.id}/pages?limit=250&status=current&body-format=storage`;
      while (next && pages.length < MAX_PAGES) {
        const json = await confluence.call(settings, next);
        for (const entry of json.results || []) pages.push({ id: String(entry.id), parentId: entry.parentType === 'page' && entry.parentId ? String(entry.parentId) : '', title: clean(entry.title, 300) || 'Untitled', storage: entry.body?.storage?.value || '', createdAt: entry.createdAt, updatedAt: entry.version?.createdAt || entry.createdAt, url: `${wiki}${entry._links?.webui || ''}` });
        progress({ phase: 'Reading pages from Confluence', done: pages.length, total: pages.length + (json._links?.next ? 250 : 0) });
        next = json._links?.next ? `${new URL(wiki).origin}${json._links.next.startsWith('/wiki/') ? '' : '/wiki'}${json._links.next}` : '';
      }
      space = { key: space.key, name: space.name };
    } else {
      if (rootPage) { const root = await confluence.call(settings, `/rest/api/content/${rootPage}?expand=space`); space = root.space; } else space = await confluence.call(settings, `/rest/api/space/${encodeURIComponent(key)}`);
      for (let start = 0; pages.length < MAX_PAGES; start += 50) {
        const json = await confluence.call(settings, `/rest/api/content?spaceKey=${encodeURIComponent(space.key)}&type=page&status=current&expand=body.storage,ancestors,version,history&limit=50&start=${start}`);
        for (const entry of json.results || []) pages.push({ id: String(entry.id), parentId: entry.ancestors?.length ? String(entry.ancestors.at(-1).id) : '', title: clean(entry.title, 300) || 'Untitled', storage: entry.body?.storage?.value || '', createdAt: entry.history?.createdDate, updatedAt: entry.version?.when, author: entry.history?.createdBy?.displayName, url: `${wiki}${entry._links?.webui || ''}` });
        progress({ phase: 'Reading pages from Confluence', done: pages.length, total: pages.length + 50 });
        if ((json.results || []).length < 50 || !json._links?.next) break;
      }
      space = { key: space.key, name: space.name };
    }
    // One page and what is below it.
    let chosen = pages;
    if (rootPage) { const keep = new Set([rootPage]); let grew = true; while (grew) { grew = false; for (const entry of pages) if (!keep.has(entry.id) && keep.has(entry.parentId)) { keep.add(entry.id); grew = true; } } chosen = pages.filter(entry => keep.has(entry.id)); const root = chosen.find(entry => entry.id === rootPage); if (root) root.parentId = ''; }
    return {
      space, pages: chosen,
      async comments(id) {
        if (cloud) return ((await confluence.call(settings, `/api/v2/pages/${id}/footer-comments?body-format=storage&limit=100`)).results || []).map(entry => ({ storage: entry.body?.storage?.value || '', time: entry.version?.createdAt, authorId: entry.version?.authorId }));
        return ((await confluence.call(settings, `/rest/api/content/${id}/child/comment?expand=body.storage,history&limit=100`)).results || []).map(entry => ({ storage: entry.body?.storage?.value || '', time: entry.history?.createdDate, author: entry.history?.createdBy?.displayName }));
      },
      async attachments(id) {
        const files = [];
        let path = cloud ? `/api/v2/pages/${id}/attachments?limit=250` : `/rest/api/content/${id}/child/attachment?limit=250`;
        while (path && files.length < 400) {
          const json = await confluence.call(settings, path);
          for (const file of json.results || []) {
            const download = file.downloadLink || file._links?.download;
            const address = download && (/^https?:/i.test(download) ? download : download.startsWith(new URL(wiki).pathname + '/') ? new URL(wiki).origin + download : wiki + '/' + download.replace(/^\//, ''));
            files.push({ title: file.title, fileSize: file.fileSize || file.extensions?.fileSize, address });
          }
          path = json.results?.length && json._links?.next;
          if (path && path.startsWith(new URL(wiki).pathname + '/')) path = new URL(wiki).origin + path;
        }
        return files;
      },
      people: new Map(),
      async person(accountId) { if (!cloud || !accountId) return ''; if (!this.people.has(accountId)) this.people.set(accountId, await confluence.call(settings, `/rest/api/user?accountId=${encodeURIComponent(accountId)}`).then(user => user.displayName, () => '')); return this.people.get(accountId); },
    };
  },
};

module.exports = { confluence };
