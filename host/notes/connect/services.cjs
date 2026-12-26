// The services LocalFlow reaches with the user's own key, straight from this computer. No server of LocalFlow is between.
// Issue trackers share one adapter: { match(url, settings) → reference, preview(settings, reference) → card,
// test(settings) → { ok, detail }, issues(settings, source) → { columns, items, key } }. Two-way ones also have
// writable (fields), current(settings, key) → { title, state, assignees, due } and write(settings, key, changes).
// Each further service has its own file next to this one.
const { request, ServiceError } = require('./net.cjs');

const { MAX_PAGES, MAX_ITEMS, clean, day, trimSlash, hostOf, list, issueColumns, normal } = require('./common.cjs');

// ── GitHub ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const github = {
  name: 'GitHub', kind: 'tracker', group: 'work',
  fields: [{ key: 'token', label: 'Personal access token', secret: true, optional: true, placeholder: 'github_pat_…' }, { key: 'base', label: 'GitHub Enterprise address', optional: true, placeholder: 'https://github.example.com' }],
  help: 'Save without a key to show public repositories. For private ones make a fine-grained token at github.com → Settings → Developer settings → Personal access tokens, with read access to Issues, Pull requests and Metadata of the chosen repositories.',
  api: settings => settings.base ? `${trimSlash(settings.base)}/api/v3` : 'https://api.github.com',
  web: settings => settings.base ? hostOf(settings.base) : 'github.com',
  async call(settings, path, { method, body } = {}) {
    return (await request(`${github.api(settings)}${path}`, { method, body, headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(settings.token ? { Authorization: `Bearer ${settings.token}` } : {}) }, privateOk: Boolean(settings.base), json: true }));
  },
  match(url, settings) {
    if (url.host.toLowerCase() !== github.web(settings)) return null;
    const parts = url.pathname.split('/').filter(Boolean); if (parts.length < 2 || /^(settings|orgs|users|marketplace|notifications|search|login)$/.test(parts[0])) return null;
    const [owner, repo, type, number] = parts;
    if ((type === 'issues' || type === 'pull') && /^\d+$/.test(number || '')) return { owner, repo: repo.replace(/\.git$/, ''), type: type === 'pull' ? 'pull' : 'issue', number: Number(number) };
    return parts.length === 2 ? { owner, repo: repo.replace(/\.git$/, ''), type: 'repository' } : null;
  },
  async preview(settings, ref) {
    const base = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
    if (ref.type === 'repository') {
      const { json: repo } = await github.call(settings, base);
      return { service: 'github', kind: 'repository', title: repo.full_name, subtitle: clean(repo.description, 300), state: repo.private ? 'Private' : repo.archived ? 'Archived' : 'Public', tone: repo.archived ? 'gray' : 'blue', url: repo.html_url,
        details: [repo.language, `${repo.stargazers_count ?? 0} stars`, `${repo.open_issues_count ?? 0} open issues`, repo.pushed_at && `updated ${day(repo.pushed_at)}`].filter(Boolean) };
    }
    const { json: item } = await github.call(settings, `${base}/${ref.type === 'pull' ? 'pulls' : 'issues'}/${ref.number}`);
    const state = ref.type === 'pull' ? (item.merged_at ? 'Merged' : item.state === 'closed' ? 'Closed' : item.draft ? 'Draft' : 'Open') : item.state === 'closed' ? (item.state_reason === 'not_planned' ? 'Not planned' : 'Closed') : 'Open';
    return { service: 'github', kind: ref.type, title: clean(item.title), number: `#${item.number}`, subtitle: `${ref.owner}/${ref.repo}`, state, tone: { Open: 'green', Merged: 'purple', Closed: ref.type === 'pull' ? 'red' : 'purple', Draft: 'gray', 'Not planned': 'gray' }[state], url: item.html_url,
      details: [item.user?.login && `by ${item.user.login}`, ...(item.assignees || []).slice(0, 3).map(person => `assigned to ${person.login}`), ...(item.labels || []).slice(0, 4).map(label => clean(label.name, 40)), ref.type === 'pull' && item.changed_files !== undefined && `${item.changed_files} files changed`, `updated ${day(item.updated_at)}`].filter(Boolean) };
  },
  async test(settings) {
    if (settings.token) { const { json } = await github.call(settings, '/user'); return { ok: true, account: json.login, detail: `Signed in as ${json.login}` }; }
    const { json } = await github.call(settings, '/rate_limit'); return { ok: true, detail: `Works without a key: public repositories only (${json.rate?.remaining ?? 60} requests left this hour)` };
  },
  sourceHelp: 'Repositories as owner/name, one per line or separated by commas',
  async issues(settings, source) {
    const repos = list(source.repos).slice(0, 20); if (!repos.length) throw new ServiceError('Enter at least one repository as owner/name.');
    const items = [];
    for (const full of repos) {
      const [owner, repo] = full.replace(/^https?:\/\/[^/]+\//, '').split('/'); if (!owner || !repo) throw new ServiceError(`“${full}” is not owner/name.`);
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { json } = await github.call(settings, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=all&per_page=100&page=${page}&sort=updated&direction=desc`);
        for (const item of json) {
          const pull = Boolean(item.pull_request); if (source.only === 'issues' && pull) continue; if (source.only === 'pulls' && !pull) continue;
          items.push({ title: clean(item.title), key: `${owner}/${repo}#${item.number}`, state: pull ? (item.pull_request.merged_at ? 'Merged' : item.state === 'closed' ? 'Closed' : item.draft ? 'Draft' : 'Open') : item.state === 'closed' ? 'Closed' : 'Open',
            description: item.body || '', type: pull ? 'Pull request' : 'Issue', repository: `${owner}/${repo}`, author: item.user?.login || '', assignees: (item.assignees || []).map(person => person.login).join(', '), labels: (item.labels || []).map(label => clean(label.name, 60).replace(/,/g, ' ')).join(', '),
            created: day(item.created_at), updated: day(item.updated_at), link: item.html_url, pull, owner, repo, number: item.number, updatedAt: item.updated_at });
        }
        if (json.length < 100 || items.length >= MAX_ITEMS) break;
      }
    }
    return { key: 'key', items: items.slice(0, MAX_ITEMS), columns: issueColumns([{ key: 'type', name: 'Type', type: 'select' }, { key: 'repository', name: 'Repository', type: 'select' }, { key: 'author', name: 'Author', type: 'text' }, { key: 'description', name: 'Description', type: 'text' }]) };
  },
  // Two-way: the name, Open or Closed and the people of an issue (the token needs write access to Issues).
  writable: ['state', 'title', 'assignees', 'labels', 'description'],
  destination(source, destination) {
    const repos = list(source.repos).slice(0, 20);
    const chosen = repos.length === 1 ? repos[0] : repos.find(repo => repo === destination);
    const name = chosen?.replace(/^https?:\/\/[^/]+\//, '').replace(/\/$/, '');
    if (source.only === 'pulls' || name?.split('/').some(part => part === '.' || part === '..') || !/^[\w.-]+\/[\w.-]+$/.test(name)) throw new ServiceError('Choose one repository that includes issues.');
    return name;
  },
  async create(settings, source, values, endpoints, destination) {
    const repo = github.destination(source, destination);
    const { json } = await github.call(settings, `/repos/${repo}/issues`, { method: 'POST', body: github.payload({ ...values, state: undefined }) });
    if (!json?.number) throw new ServiceError('GitHub returned no issue number.');
    return { key: `${repo}#${json.number}`, link: json.html_url };
  },
  path(key) { const match = /^([^/\s]+)\/([^#\s]+)#(\d+)$/.exec(String(key)); if (!match) throw new ServiceError(`“${key}” is not owner/name#number.`); return `/repos/${encodeURIComponent(match[1])}/${encodeURIComponent(match[2])}/issues/${match[3]}`; },
  async current(settings, key) {
    const { json: item } = await github.call(settings, github.path(key)), pull = item.pull_request;
    return { title: clean(item.title), description: item.body || '', labels: (item.labels || []).map(label => clean(label.name, 60).replace(/,/g, ' ')), state: pull ? (pull.merged_at ? 'Merged' : item.state === 'closed' ? 'Closed' : item.draft ? 'Draft' : 'Open') : item.state === 'closed' ? 'Closed' : 'Open', assignees: normal('assignees', (item.assignees || []).map(person => person.login)) };
  },
  payload(changes) {
    const body = {};
    if ('description' in changes) body.body = changes.description;
    if ('labels' in changes) body.labels = list(changes.labels);
    if ('title' in changes) { if (!changes.title) throw new ServiceError('GitHub needs a name.'); body.title = changes.title; }
    if (changes.state !== undefined) { const state = changes.state.toLowerCase(); if (!['open', 'closed'].includes(state)) throw new ServiceError(`GitHub knows only Open and Closed, not “${changes.state}”.`); body.state = state; }
    if ('assignees' in changes) body.assignees = changes.assignees ? changes.assignees.split(',').map(name => name.trim()).filter(Boolean) : [];
    return body;
  },
  async write(settings, key, changes) {
    if (!settings.token) throw new ServiceError('Changes go to GitHub only with a token that may write Issues.');
    await github.call(settings, github.path(key), { method: 'PATCH', body: github.payload(changes) });
  },
  /** What happened on a pull request: comments and reviews, oldest first. */
  async activity(settings, { owner, repo, number }) {
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const [{ json: comments }, { json: reviews }] = await Promise.all([github.call(settings, `${base}/issues/${number}/comments?per_page=100`), github.call(settings, `${base}/pulls/${number}/reviews?per_page=100`)]);
    const said = { APPROVED: 'approved', CHANGES_REQUESTED: 'asked for changes', COMMENTED: 'reviewed', DISMISSED: 'review dismissed' };
    return [...comments.map(entry => ({ id: `ghc-${entry.id}`, by: entry.user?.login || 'GitHub', text: String(entry.body || '').slice(0, 20000), at: entry.created_at, url: entry.html_url })),
      ...reviews.filter(entry => entry.state !== 'PENDING' && (entry.body || entry.state !== 'COMMENTED')).map(entry => ({ id: `ghr-${entry.id}`, by: entry.user?.login || 'GitHub', text: `${said[entry.state] || 'reviewed'}${entry.body ? `: ${String(entry.body).slice(0, 20000)}` : ''}`, at: entry.submitted_at, url: entry.html_url }))]
      .filter(entry => entry.text.trim()).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  },
};

// ── GitLab ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const gitlab = {
  name: 'GitLab', kind: 'tracker', group: 'work',
  fields: [{ key: 'token', label: 'Personal access token', secret: true, placeholder: 'glpat-…' }, { key: 'base', label: 'GitLab address', optional: true, placeholder: 'https://gitlab.com' }],
  help: 'Make a personal access token at GitLab → Preferences → Access tokens with the scope read_api. For your own GitLab server enter its address.',
  base: settings => trimSlash(settings.base) || 'https://gitlab.com',
  async call(settings, path) { return request(`${gitlab.base(settings)}/api/v4${path}`, { headers: settings.token ? { 'PRIVATE-TOKEN': settings.token } : {}, privateOk: Boolean(settings.base), json: true }); },
  match(url, settings) {
    if (url.host.toLowerCase() !== hostOf(gitlab.base(settings))) return null;
    const match = /^\/(.+?)\/-\/(issues|merge_requests)\/(\d+)/.exec(url.pathname); if (match) return { project: match[1], type: match[2] === 'issues' ? 'issue' : 'merge', number: Number(match[3]) };
    const path = url.pathname.replace(/^\/|\/$/g, ''); return /^[\w.-]+(\/[\w.-]+)+$/.test(path) && !path.includes('/-/') ? { project: path, type: 'project' } : null;
  },
  async preview(settings, ref) {
    const project = encodeURIComponent(ref.project);
    if (ref.type === 'project') { const { json } = await gitlab.call(settings, `/projects/${project}`); return { service: 'gitlab', kind: 'repository', title: json.path_with_namespace, subtitle: clean(json.description), state: json.archived ? 'Archived' : json.visibility === 'public' ? 'Public' : 'Private', tone: 'blue', url: json.web_url, details: [`${json.star_count ?? 0} stars`, json.last_activity_at && `updated ${day(json.last_activity_at)}`].filter(Boolean) }; }
    const { json } = await gitlab.call(settings, `/projects/${project}/${ref.type === 'issue' ? 'issues' : 'merge_requests'}/${ref.number}`);
    const state = json.state === 'merged' ? 'Merged' : json.state === 'closed' ? 'Closed' : json.draft || json.work_in_progress ? 'Draft' : 'Open';
    return { service: 'gitlab', kind: ref.type === 'issue' ? 'issue' : 'pull', title: clean(json.title), number: `${ref.type === 'issue' ? '#' : '!'}${json.iid}`, subtitle: ref.project, state, tone: { Open: 'green', Merged: 'purple', Closed: 'red', Draft: 'gray' }[state], url: json.web_url,
      details: [json.author?.username && `by ${json.author.username}`, ...(json.assignees || []).slice(0, 3).map(person => `assigned to ${person.username}`), ...(json.labels || []).slice(0, 4), `updated ${day(json.updated_at)}`].filter(Boolean) };
  },
  async test(settings) { const { json } = await gitlab.call(settings, '/user'); return { ok: true, account: json.username, detail: `Signed in as ${json.username}` }; },
  sourceHelp: 'Projects as group/name, one per line or separated by commas',
  async issues(settings, source) {
    const projects = list(source.projects || source.repos).slice(0, 20); if (!projects.length) throw new ServiceError('Enter at least one project as group/name.');
    const items = [];
    for (const project of projects) for (let page = 1; page <= MAX_PAGES; page++) {
      const { json } = await gitlab.call(settings, `/projects/${encodeURIComponent(project)}/issues?scope=all&per_page=100&page=${page}&order_by=updated_at&sort=desc`);
      for (const item of json) items.push({ title: clean(item.title), key: `${project}#${item.iid}`, state: item.state === 'closed' ? 'Closed' : 'Open', project, assignees: (item.assignees || []).map(person => person.username).join(', '), labels: (item.labels || []).map(label => String(label).replace(/,/g, ' ')).join(', '), due: day(item.due_date), created: day(item.created_at), updated: day(item.updated_at), link: item.web_url });
      if (json.length < 100 || items.length >= MAX_ITEMS) break;
    }
    return { key: 'key', items: items.slice(0, MAX_ITEMS), columns: issueColumns([{ key: 'project', name: 'Project', type: 'select' }, { key: 'due', name: 'Due', type: 'date' }]) };
  },
};

// ── Jira ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Cloud search returns Atlassian Document Format. Preserve paragraph and hard line breaks in the text cell.
function jiraText(node) {
  if (typeof node === 'string') return node;
  if (!node) return '';
  if (node.type === 'hardBreak') return '\n';
  return node.text ?? node.attrs?.text ?? (node.content || []).map(jiraText).join(['paragraph', 'heading', 'text'].includes(node.type) ? '' : '\n');
}
const jira = {
  name: 'Jira', kind: 'tracker', group: 'work',
  fields: [{ key: 'base', label: 'Jira address', placeholder: 'https://your-team.atlassian.net' }, { key: 'email', label: 'Mail address of the account (Jira Cloud)', optional: true, placeholder: 'name@example.org' }, { key: 'token', label: 'API token', secret: true }],
  help: 'Jira Cloud: make an API token at id.atlassian.com → Security → API tokens and enter it with the mail address of your account. Jira Server or Data Center: make a personal access token in your profile and leave the mail address empty.',
  base: settings => { const base = trimSlash(settings.base); if (!base) throw new ServiceError('Enter the address of your Jira.'); return base; },
  cloud: settings => /\.atlassian\.net$/i.test(hostOf(jira.base(settings))),
  async call(settings, path, { method, body } = {}) {
    const auth = settings.email ? `Basic ${Buffer.from(`${settings.email}:${settings.token || ''}`).toString('base64')}` : `Bearer ${settings.token || ''}`;
    return request(`${jira.base(settings)}${path}`, { method, body, headers: { Authorization: auth }, privateOk: true, json: !method || method === 'GET' });
  },
  match(url, settings) {
    if (!settings.base || url.host.toLowerCase() !== hostOf(settings.base)) return null;
    const key = /\/browse\/([A-Z][A-Z0-9_]+-\d+)/.exec(url.pathname)?.[1] || url.searchParams.get('selectedIssue'); return key && /^[A-Z][A-Z0-9_]+-\d+$/.test(key) ? { key } : null;
  },
  fields_: 'summary,status,assignee,reporter,issuetype,priority,created,updated,duedate,labels,project,description',
  async preview(settings, ref) {
    const { json } = await jira.call(settings, `/rest/api/2/issue/${encodeURIComponent(ref.key)}?fields=${jira.fields_}`), fields = json.fields || {};
    const group = fields.status?.statusCategory?.key;
    return { service: 'jira', kind: 'issue', title: clean(fields.summary), number: json.key, subtitle: [fields.project?.name, fields.issuetype?.name].filter(Boolean).join(' · '), state: fields.status?.name || '', tone: group === 'done' ? 'green' : group === 'indeterminate' ? 'blue' : 'gray', url: `${jira.base(settings)}/browse/${json.key}`,
      details: [fields.assignee?.displayName ? `assigned to ${fields.assignee.displayName}` : 'unassigned', fields.priority?.name && `${fields.priority.name} priority`, `updated ${day(fields.updated)}`].filter(Boolean) };
  },
  async test(settings) { const { json } = await jira.call(settings, '/rest/api/2/myself'); return { ok: true, account: json.displayName || json.name, detail: `Signed in as ${json.displayName || json.name}` }; },
  sourceHelp: 'A project key such as TEAM, or a JQL query',
  async issues(settings, source) {
    const text = clean(source.query, 2000); if (!text) throw new ServiceError('Enter a project key or a JQL query.');
    const jql = /^[A-Z][A-Z0-9_]+$/.test(text) ? `project = ${text} ORDER BY updated DESC` : text, items = []; let token, start = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const path = jira.cloud(settings) ? `/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=100&fields=${jira.fields_}${token ? `&nextPageToken=${encodeURIComponent(token)}` : ''}` : `/rest/api/2/search?jql=${encodeURIComponent(jql)}&maxResults=100&startAt=${start}&fields=${jira.fields_}`;
      const { json } = await jira.call(settings, path);
      for (const issue of json.issues || []) { const fields = issue.fields || {}; items.push({ title: clean(fields.summary), key: issue.key, description: jiraText(fields.description), state: fields.status?.name || '', type: fields.issuetype?.name || '', priority: fields.priority?.name || '', assignees: fields.assignee?.displayName || '', reporter: fields.reporter?.displayName || '', labels: (fields.labels || []).join(', '), due: day(fields.duedate), created: day(fields.created), updated: day(fields.updated), link: `${jira.base(settings)}/browse/${issue.key}` }); }
      start += (json.issues || []).length; token = json.nextPageToken;
      if (!(json.issues || []).length || items.length >= MAX_ITEMS || (jira.cloud(settings) ? json.isLast !== false || !token : start >= (json.total ?? 0))) break;
    }
    return { key: 'key', items: items.slice(0, MAX_ITEMS), columns: issueColumns([{ key: 'type', name: 'Type', type: 'select' }, { key: 'priority', name: 'Priority', type: 'select' }, { key: 'reporter', name: 'Reporter', type: 'text' }, { key: 'due', name: 'Due', type: 'date' }, { key: 'description', name: 'Description', type: 'text' }]) };
  },
  // Two-way: the status goes through the transitions of the workflow, the other fields are edited.
  writable: ['state', 'title', 'assignees', 'due', 'priority', 'labels', 'description'],
  destination(source, destination) {
    const key = /^[A-Z][A-Z0-9_]+$/;
    if (key.test(source.query)) return source.query;
    if (!destination || !key.test(destination)) throw new ServiceError('Choose a Jira project key for creation.');
    return destination;
  },
  issuePath: settings => jira.cloud(settings) ? '/rest/api/3/issue' : '/rest/api/2/issue',
  async create(settings, source, values, endpoints, destination) {
    const project = jira.destination(source, destination);
    const fields = { ...jira.payload(settings, values), project: { key: project }, issuetype: { name: values.type || 'Task' } };
    if (values.assignees) fields.assignee = await jira.assignee(settings, values.assignees, project, 'project');
    const { json } = await jira.call(settings, jira.issuePath(settings), { method: 'POST', body: { fields } });
    if (!json?.key) throw new ServiceError('Jira returned no issue key.');
    return { key: json.key, link: `${jira.base(settings)}/browse/${json.key}` };
  },
  async current(settings, key) {
    const { json } = await jira.call(settings, `${jira.issuePath(settings)}/${encodeURIComponent(key)}?fields=summary,status,assignee,duedate,description,priority,labels`), fields = json.fields || {};
    return { title: clean(fields.summary), description: jiraText(fields.description), priority: fields.priority?.name || '', labels: fields.labels || [], state: fields.status?.name || '', assignees: normal('assignees', fields.assignee?.displayName || ''), due: day(fields.duedate) };
  },
  payload(settings, changes) {
    const fields = {};
    if ('labels' in changes) fields.labels = list(changes.labels);
    if ('priority' in changes) fields.priority = changes.priority ? { name: changes.priority } : null;
    if ('description' in changes) {
      const text = changes.description;
      fields.description = !text ? null : jira.cloud(settings) ? { type: 'doc', version: 1, content: text.split('\n').map(line => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) } : text;
    }
    if ('title' in changes) { if (!changes.title) throw new ServiceError('Jira needs a summary.'); fields.summary = changes.title; }
    if ('due' in changes) { if (changes.due && !/^\d{4}-\d{2}-\d{2}$/.test(changes.due)) throw new ServiceError('Jira takes a due date as a day.'); fields.duedate = changes.due || null; }
    return fields;
  },
  async assignee(settings, value, key, param = 'issueKey') {
      const name = value.split(',').map(part => part.trim()).filter(Boolean); if (name.length > 1) throw new ServiceError('A Jira issue has one assignee.');
      let body = jira.cloud(settings) ? { accountId: null } : { name: null };
      if (name.length) {
        const { json: people } = await jira.call(settings, `/rest/api/2/user/assignable/search?${param}=${encodeURIComponent(key)}&${jira.cloud(settings) ? 'query' : 'username'}=${encodeURIComponent(name[0])}&maxResults=20`);
        const wanted = name[0].toLowerCase(), person = (people || []).find(entry => [entry.displayName, entry.emailAddress, entry.name].some(value => String(value || '').toLowerCase() === wanted)) || (people?.length === 1 ? people[0] : null);
        if (!person) throw new ServiceError(`Jira has nobody called “${name[0]}” who may work on ${key}.`);
        body = person.accountId ? { accountId: person.accountId } : { name: person.name };
      }
      return body;
  },
  async write(settings, key, changes) {
    const issue = `${jira.issuePath(settings)}/${encodeURIComponent(key)}`, fields = jira.payload(settings, changes);
    if (Object.keys(fields).length) await jira.call(settings, issue, { method: 'PUT', body: { fields } });
    if ('assignees' in changes) {
      const body = await jira.assignee(settings, changes.assignees, key);
      await jira.call(settings, `${issue}/assignee`, { method: 'PUT', body });
    }
    if ('state' in changes) {
      const { json } = await jira.call(settings, `${issue}/transitions`), wanted = changes.state.toLowerCase();
      const step = (json.transitions || []).find(entry => String(entry.to?.name || '').toLowerCase() === wanted) || (json.transitions || []).find(entry => String(entry.name || '').toLowerCase() === wanted);
      if (!step) throw new ServiceError(`Jira offers no step to “${changes.state}” for ${key} now${json.transitions?.length ? ` (possible: ${json.transitions.map(entry => entry.to?.name || entry.name).join(', ')})` : ''}.`);
      await jira.call(settings, `${issue}/transitions`, { method: 'POST', body: { transition: { id: step.id } } });
    }
  },
};

// ── Linear ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const linearIssue = 'identifier title url priorityLabel createdAt updatedAt dueDate state { name type } assignee { name } team { key name } labels(first: 20) { nodes { name } }';
const linear = {
  name: 'Linear', kind: 'tracker', group: 'work',
  fields: [{ key: 'token', label: 'Personal API key', secret: true, placeholder: 'lin_api_…' }],
  help: 'Make a personal API key in Linear → Settings → Security & access → Personal API keys, with read access.',
  endpoint: 'https://api.linear.app/graphql',
  async call(settings, query, variables = {}, endpoints = {}) {
    const { json } = await request(endpoints.linear || linear.endpoint, { method: 'POST', headers: { Authorization: settings.token || '' }, body: { query, variables }, privateOk: Boolean(endpoints.linear), json: true });
    if (json.errors?.length) throw new ServiceError(/auth/i.test(json.errors[0].message) ? 'The key was not accepted. Check it or make a new one.' : clean(json.errors[0].message, 200));
    return json.data;
  },
  match(url) { if (url.host.toLowerCase() !== 'linear.app') return null; const key = /^\/[^/]+\/issue\/([A-Z][A-Z0-9]*-\d+)/i.exec(url.pathname)?.[1]; return key ? { key: key.toUpperCase() } : null; },
  async preview(settings, ref, endpoints) {
    const { issue } = await linear.call(settings, `query($id: String!) { issue(id: $id) { ${linearIssue} } }`, { id: ref.key }, endpoints);
    const type = issue.state?.type; return { service: 'linear', kind: 'issue', title: clean(issue.title), number: issue.identifier, subtitle: issue.team?.name || '', state: issue.state?.name || '', tone: type === 'completed' ? 'green' : type === 'started' ? 'blue' : type === 'canceled' ? 'gray' : 'gray', url: issue.url,
      details: [issue.assignee?.name ? `assigned to ${issue.assignee.name}` : 'unassigned', issue.priorityLabel, `updated ${day(issue.updatedAt)}`].filter(Boolean) };
  },
  async test(settings, endpoints) { const { viewer } = await linear.call(settings, '{ viewer { name } }', {}, endpoints); return { ok: true, account: viewer.name, detail: `Signed in as ${viewer.name}` }; },
  sourceHelp: 'The key of a team, such as ENG',
  async issues(settings, source, endpoints) {
    const team = clean(source.team || source.query, 20).toUpperCase(); if (!/^[A-Z0-9]{1,10}$/.test(team)) throw new ServiceError('Enter the key of a team, such as ENG.');
    const items = []; let after = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const { issues } = await linear.call(settings, `query($team: String!, $after: String) { issues(first: 100, after: $after, orderBy: updatedAt, filter: { team: { key: { eq: $team } } }) { nodes { ${linearIssue} } pageInfo { hasNextPage endCursor } } }`, { team, after }, endpoints);
      for (const issue of issues.nodes) items.push({ title: clean(issue.title), key: issue.identifier, state: issue.state?.name || '', priority: issue.priorityLabel || '', team: issue.team?.name || team, assignees: issue.assignee?.name || '', labels: (issue.labels?.nodes || []).map(label => label.name.replace(/,/g, ' ')).join(', '), due: day(issue.dueDate), created: day(issue.createdAt), updated: day(issue.updatedAt), link: issue.url });
      if (!issues.pageInfo?.hasNextPage || items.length >= MAX_ITEMS) break; after = issues.pageInfo.endCursor;
    }
    return { key: 'key', items: items.slice(0, MAX_ITEMS), columns: issueColumns([{ key: 'priority', name: 'Priority', type: 'select' }, { key: 'team', name: 'Team', type: 'select' }, { key: 'due', name: 'Due', type: 'date' }]) };
  },
};

// ── Slack ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const slack = {
  name: 'Slack', kind: 'messages',
  fields: [{ key: 'webhook', label: 'Incoming webhook address', secret: true, optional: true, placeholder: 'https://hooks.slack.com/services/…' }, { key: 'token', label: 'Bot token', secret: true, optional: true, placeholder: 'xoxb-…' }, { key: 'channel', label: 'Channel for messages', optional: true, placeholder: '#general or C0123456789' }],
  help: 'Either an incoming webhook (api.slack.com/apps → your app → Incoming Webhooks → Add New Webhook) to post into one channel, or a bot token (OAuth & Permissions, scopes chat:write, channels:history, users:read) to post into any channel the bot is in and to show previews of message links. Test with only a webhook posts a short test message.',
  api: (endpoints = {}) => endpoints.slack || 'https://slack.com/api',
  async call(settings, method, body, endpoints) {
    const { json } = await request(`${slack.api(endpoints)}/${method}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${settings.token}`, ...(body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}) }, body, privateOk: Boolean(endpoints?.slack), json: true });
    if (!json.ok) throw new ServiceError({ invalid_auth: 'The bot token was not accepted.', not_authed: 'The bot token was not accepted.', channel_not_found: 'Slack does not know this channel, or the bot is not in it.', not_in_channel: 'Invite the bot into the channel first (/invite @your-bot).', missing_scope: `The bot lacks a permission (${json.needed || 'scope'}).`, ratelimited: 'Slack asks to wait before the next message.' }[json.error] || `Slack answered: ${json.error}`);
    return json;
  },
  async send(settings, { text, channel }, endpoints) {
    const message = String(text || '').slice(0, 39000); if (!message.trim()) throw new ServiceError('The Slack message is empty.');
    const target = clean(channel || settings.channel, 100).replace(/^#/, '');
    if (settings.token && (target || !settings.webhook)) { if (!target) throw new ServiceError('Choose a channel for the message.'); await slack.call(settings, 'chat.postMessage', { channel: target, text: message, unfurl_links: true }, endpoints); return { sent: true, via: 'bot' }; }
    if (!settings.webhook) throw new ServiceError('Slack is not set up: add a webhook address or a bot token in Settings → Connections.');
    const answer = await request(settings.webhook, { method: 'POST', body: { text: message }, privateOk: true, json: false });
    if (!/^ok$/i.test(answer.text.trim()) && answer.status !== 200) throw new ServiceError(`Slack answered: ${clean(answer.text, 100)}`);
    return { sent: true, via: 'webhook' };
  },
  async test(settings, endpoints) {
    if (settings.token) { const json = await slack.call(settings, 'auth.test', undefined, endpoints); return { ok: true, account: json.team, detail: `Connected to ${json.team} as ${json.user}` }; }
    if (settings.webhook) { await slack.send(settings, { text: 'LocalFlow is connected. This is a test message.' }, endpoints); return { ok: true, detail: 'The test message was posted.' }; }
    throw new ServiceError('Enter a webhook address or a bot token.');
  },
  match(url, settings) {
    if (!settings.token || !/(^|\.)slack\.com$/i.test(url.hostname)) return null;
    const match = /^\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})/.exec(url.pathname); return match ? { channel: match[1], ts: `${match[2]}.${match[3]}`, thread: url.searchParams.get('thread_ts') || '' } : null;
  },
  async preview(settings, ref, endpoints) {
    const query = new URLSearchParams({ channel: ref.channel, latest: ref.ts, inclusive: 'true', limit: '1', ...(ref.thread ? { ts: ref.thread } : {}) });
    const json = await slack.call(settings, `${ref.thread ? 'conversations.replies' : 'conversations.history'}?${query}`, undefined, endpoints), message = (json.messages || []).find(item => item.ts === ref.ts) || json.messages?.[0];
    if (!message) throw new ServiceError('This message is gone or the bot cannot see it.');
    const [user, channel] = await Promise.all([message.user ? slack.call(settings, `users.info?user=${encodeURIComponent(message.user)}`, undefined, endpoints).then(value => value.user?.real_name || value.user?.name, () => '') : message.username || '', slack.call(settings, `conversations.info?channel=${encodeURIComponent(ref.channel)}`, undefined, endpoints).then(value => value.channel?.name, () => '')]);
    const text = clean(String(message.text || '').replace(/<([^|>]+)\|([^>]+)>/g, '$2').replace(/<([^>]+)>/g, '$1'), 400);
    return { service: 'slack', kind: 'message', title: text || 'Message', subtitle: channel ? `#${channel}` : '', state: message.reply_count ? `${message.reply_count} replies` : '', tone: 'gray', details: [user && `by ${user}`, new Date(Number(ref.ts) * 1000).toISOString().slice(0, 16).replace('T', ' ')].filter(Boolean) };
  },
};

// ── Mail (SMTP) ─────────────────────────────────────────────────────────────────────────────────────────────────────
const mail = {
  name: 'Mail', kind: 'mail',
  fields: [{ key: 'host', label: 'Mail server (SMTP)', placeholder: 'smtp.example.org' }, { key: 'port', label: 'Port', optional: true, placeholder: '465' }, { key: 'security', label: 'Encryption', optional: true, options: [{ value: '', label: 'By port (465 TLS, else STARTTLS)' }, { value: 'tls', label: 'TLS' }, { value: 'starttls', label: 'STARTTLS' }] }, { key: 'user', label: 'User name', placeholder: 'name@example.org' }, { key: 'password', label: 'Password or app password', secret: true }, { key: 'from', label: 'Sender address', optional: true, placeholder: 'Same as the user name' }, { key: 'senderName', label: 'Sender name', optional: true }],
  help: 'Automations and buttons send mail by themselves through your own mail server; without this they open a draft in the mail program. Port 465 uses TLS, 587 STARTTLS. For Gmail, iCloud, Outlook or Yahoo make an app password in the security settings of the account (it needs two-step sign-in) and use smtp.gmail.com, smtp.mail.me.com, smtp-mail.outlook.com or smtp.mail.yahoo.com.',
  test: settings => require('./smtp.cjs').testMail(settings),
};

// ── Tables from an address (CSV or JSON) ────────────────────────────────────────────────────────────────────────────
/** Rows of a CSV or JSON address: { columns, items, key }. */
async function tableFrom(source) {
  const answer = await request(source.url, { headers: { Accept: 'text/csv,application/json;q=0.9,*/*;q=0.5' }, privateOk: true, limit: 20_000_000 });
  const { parseTable, guessType } = await import('../database-transfer.mjs');
  let headers, lines; const text = answer.text.replace(/^\uFEFF/, '');
  if (/json/i.test(String(answer.headers['content-type'])) || /^\s*[[{]/.test(text)) {
    let data; try { data = JSON.parse(text); } catch { throw new ServiceError('This address does not give valid JSON.'); }
    const rows = Array.isArray(data) ? data : [data.items, data.data, data.results, data.rows, data.records, ...Object.values(data)].find(Array.isArray);
    if (!rows?.length) throw new ServiceError('The JSON has no list of rows.');
    const flat = rows.slice(0, 20000).map(row => { const out = {}; const walk = (value, prefix) => { if (value && typeof value === 'object' && !Array.isArray(value) && prefix.split('.').length < 3) for (const [key, inner] of Object.entries(value)) walk(inner, prefix ? `${prefix}.${key}` : key); else out[prefix || 'value'] = Array.isArray(value) ? value.map(item => typeof item === 'object' ? JSON.stringify(item) : String(item)).join(', ') : value == null ? '' : String(value); }; walk(row, ''); return out; });
    headers = [...new Set(flat.flatMap(row => Object.keys(row)))].slice(0, 100); lines = flat.map(row => headers.map(name => row[name] ?? ''));
  } else { [headers = [], ...lines] = parseTable(text); if (!headers.length) throw new ServiceError('The table at this address is empty.'); headers = headers.slice(0, 100); }
  const names = headers.map((name, index) => clean(name, 100) || `Column ${index + 1}`), wantedKey = clean(source.key, 100).toLowerCase();
  const titleIndex = Math.max(0, names.findIndex(name => /^(name|title)$/i.test(name))), keyIndex = wantedKey ? names.findIndex(name => name.toLowerCase() === wantedKey) : names.findIndex(name => /^(id|key|uuid)$/i.test(name));
  if (wantedKey && keyIndex < 0) throw new ServiceError(`The table has no column “${source.key}”.`);
  const columns = names.map((name, index) => ({ key: `c${index}`, name, type: index === titleIndex ? 'title' : ['select', 'multi_select', 'person', 'files'].includes(guessType(lines.slice(0, 2000).map(line => line[index]))) ? 'text' : guessType(lines.slice(0, 2000).map(line => line[index])) }));
  const items = lines.filter(line => line.some(cell => String(cell ?? '').trim())).map(line => Object.fromEntries(columns.map((column, index) => [column.key, String(line[index] ?? '')])));
  return { columns, items, key: `c${keyIndex >= 0 ? keyIndex : titleIndex}` };
}

const services = { github, gitlab, jira, linear, ...require('./asana.cjs'), ...require('./trello.cjs'), ...require('./zendesk.cjs'), ...require('./salesforce.cjs'), ...require('./figma.cjs'), ...require('./cloud-files.cjs'), ...require('./confluence.cjs'), ...require('./monday.cjs'), ...require('./clickup.cjs'), ...require('./granola.cjs'), slack, mail };
/** Services with synced databases. */
const trackers = Object.keys(services).filter(id => services[id].issues);
/** Links LocalFlow recognises without a key and without a request. */
const recognisers = { ...require('./zoom.cjs') };
module.exports = { services, trackers, recognisers, tableFrom, issueColumns };
