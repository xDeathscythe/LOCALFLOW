// Asana with a personal access token: live task and project links, a project as a synced database, two-way changes of
// name, done, assignee and due date. API: https://developers.asana.com/reference (base app.asana.com/api/1.0, Bearer).
const { request, ServiceError } = require('./net.cjs');
const { MAX_PAGES, MAX_ITEMS, clean, day, issueColumns, names, normal } = require('./common.cjs');

const TASK = 'notes,name,completed,completed_at,assignee.name,due_on,due_at,projects.name,memberships.section.name,memberships.project.gid,permalink_url,created_at,modified_at,num_subtasks,tags.name,workspace.gid';
const asana = {
  name: 'Asana', kind: 'tracker', group: 'work',
  fields: [{ key: 'token', label: 'Personal access token', secret: true, placeholder: '2/1200…' }],
  help: 'Make a personal access token in Asana → Settings → Apps → Developer apps → Create new token. It can read and change everything your account can.',
  sourceHelp: 'The link or the ID of a project',
  api: (endpoints = {}) => endpoints.asana || 'https://app.asana.com/api/1.0',
  async call(settings, path, endpoints, { method, body } = {}) {
    const { json } = await request(`${asana.api(endpoints)}${path}`, { method, body: body && { data: body }, headers: { Authorization: `Bearer ${settings.token || ''}` }, privateOk: Boolean(endpoints?.asana), json: true });
    return json;
  },
  /** app.asana.com/0/<project>/<task>, /0/0/<task>, /1/<workspace>/project/<project>/task/<task>, /1/<workspace>/task/<task>. */
  match(url) {
    if (url.host.toLowerCase() !== 'app.asana.com') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === '1') { const task = parts.indexOf('task'), project = parts.indexOf('project'); if (task > 0 && /^\d+$/.test(parts[task + 1] || '')) return { type: 'task', gid: parts[task + 1] }; if (project > 0 && /^\d+$/.test(parts[project + 1] || '')) return { type: 'project', gid: parts[project + 1] }; return null; }
    if (parts[0] === '0' && /^\d+$/.test(parts[1] || '')) { if (/^\d+$/.test(parts[2] || '') && parts[2] !== parts[1]) return { type: 'task', gid: parts[2] }; if (parts[1] !== '0') return { type: 'project', gid: parts[1] }; }
    return null;
  },
  async preview(settings, ref, endpoints) {
    if (ref.type === 'project') {
      const { data } = await asana.call(settings, `/projects/${ref.gid}?opt_fields=name,archived,completed,owner.name,team.name,due_on,permalink_url,modified_at,current_status_update.status_type`, endpoints);
      const status = data.current_status_update?.status_type, state = data.archived ? 'Archived' : data.completed ? 'Completed' : { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track', on_hold: 'On hold', complete: 'Complete' }[status] || 'Active';
      return { service: 'asana', kind: 'project', title: clean(data.name), subtitle: data.team?.name || '', state, tone: { 'On track': 'green', 'At risk': 'orange', 'Off track': 'red', Completed: 'green', Complete: 'green' }[state] || 'blue', url: data.permalink_url, details: [data.owner?.name && `owner ${data.owner.name}`, data.due_on && `due ${data.due_on}`, data.modified_at && `updated ${day(data.modified_at)}`].filter(Boolean) };
    }
    const { data } = await asana.call(settings, `/tasks/${ref.gid}?opt_fields=${TASK}`, endpoints), section = data.memberships?.find(entry => entry.section?.name)?.section?.name;
    return { service: 'asana', kind: 'task', title: clean(data.name), subtitle: (data.projects || []).map(project => project.name).slice(0, 2).join(', '), state: data.completed ? 'Completed' : section || 'Open', tone: data.completed ? 'green' : 'blue', url: data.permalink_url,
      details: [data.assignee?.name ? `assigned to ${data.assignee.name}` : 'unassigned', data.due_on && `due ${data.due_on}`, data.num_subtasks ? `${data.num_subtasks} subtasks` : '', ...(data.tags || []).slice(0, 3).map(tag => clean(tag.name, 40)), data.modified_at && `updated ${day(data.modified_at)}`].filter(Boolean) };
  },
  async test(settings, endpoints) { const { data } = await asana.call(settings, '/users/me?opt_fields=name,email', endpoints); return { ok: true, account: data.name, detail: `Signed in as ${data.name}` }; },
  project(source) { const text = clean(source.project || source.query, 300), found = /\/project\/(\d+)/.exec(text)?.[1] || /^https?:\/\/app\.asana\.com\/0\/(\d+)/.exec(text)?.[1] || (/^\d+$/.test(text) ? text : ''); if (!found) throw new ServiceError('Enter the link or the ID of an Asana project.'); return found; },
  row(task) {
    const section = task.memberships?.find(entry => entry.section?.name)?.section?.name || '';
    return { description: task.notes || '', title: clean(task.name) || 'Untitled', key: task.gid, state: task.completed ? 'Completed' : 'Open', section, assignees: task.assignee?.name || '', labels: names((task.tags || []).map(tag => tag.name)), due: day(task.due_on || task.due_at), created: day(task.created_at), updated: day(task.modified_at), link: task.permalink_url || `https://app.asana.com/0/0/${task.gid}` };
  },
  async issues(settings, source, endpoints) {
    const project = asana.project(source), items = []; let offset = '';
    for (let page = 0; page < MAX_PAGES; page++) {
      const json = await asana.call(settings, `/projects/${project}/tasks?opt_fields=${TASK}&limit=100${offset ? `&offset=${encodeURIComponent(offset)}` : ''}`, endpoints);
      for (const task of json.data || []) items.push(asana.row(task));
      offset = json.next_page?.offset; if (!offset || items.length >= MAX_ITEMS) break;
    }
    return { key: 'key', items: items.slice(0, MAX_ITEMS), columns: issueColumns([{ key: 'section', name: 'Section', type: 'select' }, { key: 'due', name: 'Due', type: 'date' }, { key: 'description', name: 'Description', type: 'text' }]) };
  },
  // Two-way: name, Completed or Open, assignee (by name or mail address), due date.
  writable: ['state', 'title', 'assignees', 'due', 'description', 'labels'],
  destination: source => asana.project(source),
  async create(settings, source, values, endpoints) {
    const project = asana.project(source);
    const body = await asana.payload(settings, `/projects/${project}`, values, endpoints);
    const { data } = await asana.call(settings, '/tasks?opt_fields=permalink_url', endpoints, { method: 'POST', body: { ...body, projects: [project] } });
    if (!data?.gid) throw new ServiceError('Asana returned no task ID.');
    return { key: data.gid, link: data.permalink_url || `https://app.asana.com/0/0/${data.gid}` };
  },
  async current(settings, key, endpoints) {
    const { data } = await asana.call(settings, `/tasks/${encodeURIComponent(key)}?opt_fields=${TASK}`, endpoints);
    return { title: clean(data.name), description: data.notes || '', labels: names((data.tags || []).map(tag => tag.name)), state: data.completed ? 'Completed' : 'Open', assignees: normal('assignees', data.assignee?.name || ''), due: day(data.due_on || data.due_at) };
  },
  async payload(settings, path, changes, endpoints) {
    const body = {};
    if ('description' in changes) body.notes = changes.description;
    let parent;
    if ('labels' in changes || (changes.assignees && !changes.assignees.includes('@'))) {
      const task = path.startsWith('/tasks/');
      ({ data: parent } = await asana.call(settings, `${path}?opt_fields=workspace.gid${task ? ',tags.name' : ''}`, endpoints));
      if ('labels' in changes) {
        const known = new Map((parent.tags || []).map(tag => [tag.name, tag.gid]));
        const wanted = changes.labels.split(',').map(tag => tag.trim()).filter(Boolean);
        let offset;
        for (let page = 0; page < MAX_PAGES && wanted.some(name => !known.has(name)); page++) {
          const tags = await asana.call(settings, `/workspaces/${parent.workspace.gid}/tags?opt_fields=name&limit=100${offset ? '&offset=' + encodeURIComponent(offset) : ''}`, endpoints);
          for (const tag of tags.data) known.set(tag.name, tag.gid);
          offset = tags.next_page?.offset; if (!offset) break;
        }
        const ids = wanted.map(name => known.get(name));
        if (ids.some(id => !id)) throw new ServiceError('Choose existing Asana tags from this workspace.');
        if (!task) body.tags = ids;
        else {
          const old = (parent.tags || []).map(tag => tag.gid);
          for (const tag of ids.filter(id => !old.includes(id))) await asana.call(settings, `${path}/addTag`, endpoints, { method: 'POST', body: { tag } });
          for (const tag of old.filter(id => !ids.includes(id))) await asana.call(settings, `${path}/removeTag`, endpoints, { method: 'POST', body: { tag } });
        }
      }
    }
    if ('title' in changes) { if (!changes.title) throw new ServiceError('Asana needs a task name.'); body.name = changes.title; }
    if ('state' in changes) { if (!['completed', 'open'].includes(changes.state.toLowerCase())) throw new ServiceError(`An Asana task is Completed or Open, not “${changes.state}”.`); body.completed = changes.state.toLowerCase() === 'completed'; }
    if ('due' in changes) body.due_on = changes.due || null;
    if ('assignees' in changes) {
      const name = changes.assignees.split(',').map(part => part.trim()).filter(Boolean); if (name.length > 1) throw new ServiceError('An Asana task has one assignee.');
      if (!name.length) body.assignee = null;
      else if (name[0].includes('@')) body.assignee = name[0];
      else {
        const { data: people } = await asana.call(settings, `/workspaces/${parent.workspace.gid}/typeahead?resource_type=user&count=20&query=${encodeURIComponent(name[0])}&opt_fields=name,email`, endpoints);
        const person = (people || []).find(entry => String(entry.name).toLowerCase() === name[0].toLowerCase()) || (people?.length === 1 ? people[0] : null);
        if (!person) throw new ServiceError(`Asana has nobody called “${name[0]}” in this workspace.`); body.assignee = person.gid;
      }
    }
    return body;
  },
  async write(settings, key, changes, endpoints) {
    const path = `/tasks/${encodeURIComponent(key)}`;
    const body = await asana.payload(settings, path, changes, endpoints);
    if (Object.keys(body).length) await asana.call(settings, path, endpoints, { method: 'PUT', body });
  },
};

module.exports = { asana };
