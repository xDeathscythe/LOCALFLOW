// https://developer.clickup.com/reference/gettask
const { request, ServiceError } = require('./net.cjs');
const { clean } = require('./common.cjs');

const clickup = {
  name: 'ClickUp', group: 'work',
  fields: [{ key: 'token', label: 'Personal API token', secret: true }],
  help: 'In ClickUp, open Settings → Apps and generate a personal API token to preview task links.',
  async call(settings, path, endpoints = {}) {
    if (!settings.token) throw new ServiceError('Enter a ClickUp token.');
    const base = endpoints.clickup || 'https://api.clickup.com/api/v2';
    return (await request(base + path, { privateOk: Boolean(endpoints.clickup), json: true, headers: { Authorization: settings.token } })).json;
  },
  async test(settings, endpoints) {
    const { user } = await clickup.call(settings, '/user', endpoints);
    return { ok: true, account: user.username, detail: `Signed in as ${user.username}` };
  },
  match(url) {
    const match = url.hostname === 'app.clickup.com' && /^\/t\/(?:(\d+)\/)?([\w-]+)\/?$/.exec(url.pathname);
    return match ? { team: match[1], id: match[2] } : null;
  },
  async preview(settings, { team, id }, endpoints) {
    try {
      const task = await clickup.call(settings, `/task/${id}${team ? '?custom_task_ids=true&team_id=' + team : ''}`, endpoints);
      return { service: 'clickup', kind: 'task', title: clean(task.name), subtitle: clean(task.list?.name), state: clean(task.status?.status),
        tone: ['closed', 'done'].includes(task.status?.type) ? 'green' : 'blue',
        details: [task.priority?.priority, ...(task.assignees || []).slice(0, 3).map(person => person.username), task.due_date && `due ${new Date(Number(task.due_date)).toISOString().slice(0, 10)}`].filter(Boolean) };
    } catch (error) {
      if (![403, 404].includes(error.status) || error.retryAfter) throw error;
      return { service: 'clickup', kind: 'task', title: 'This ClickUp task is private or unavailable to your account.', state: 'Unavailable', tone: 'gray', details: [] };
    }
  },
};
module.exports = { clickup };
