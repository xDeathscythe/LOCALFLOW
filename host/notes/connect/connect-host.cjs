// Connections with the user's own keys: GitHub, GitLab, Jira, Linear, Asana, Trello, Zendesk, Salesforce, Figma,
// Dropbox, Box, Confluence, monday.com, Slack, mail (SMTP), calendar subscriptions (ICS) and tables from an address.
// Zoom links are recognised without a key and without a request. Everything is off until a key or an address is entered; no server of LocalFlow is used.
// Keys, calendar addresses and table addresses live encrypted in <profile>/connections/keys.json through
// host/account/secure-store.mjs (DPAPI on Windows, the Keychain on macOS); never in the notes, logs, backups or sync.
// <profile>/connections/state.json keeps what is not secret: results of the last test, refresh times, calendar events.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createHash } = require('node:crypto');
const { services, trackers, recognisers, tableFrom } = require('./services.cjs');
const { normal } = require('./common.cjs');
const { icsEvents } = require('./ics.cjs');
const { sendMail } = require('./smtp.cjs');
const { checkUrl } = require('./net.cjs');

const IMPORTS = ['asana', 'trello', 'jira', 'monday', 'confluence', 'granola'];
const REFRESH = 15 * 60_000, PREVIEW_CACHE = 3 * 60_000, MAX_BACKOFF = 4 * 3600_000, DAY = 86_400_000;
const COLORS = ['blue', 'green', 'orange', 'purple', 'pink', 'red', 'yellow', 'brown', 'gray'];
const text = (value, limit = 2000) => String(value ?? '').trim().slice(0, limit);

/**
 * options (tests): vault { read, write }, endpoints { slack, linear, asana, trello, figma, dropbox, box, monday } for
 * stand-in servers, ca for a stand-in mail server, now(), interval (ms of the refresh check, 0 = none), pushDelay (ms
 * from a change in a two-way synced database to sending it, default 2500).
 */
function createConnectHost(context, options = {}) {
  const { directory, getNotes, report = () => {} } = context, folder = path.join(directory, 'connections'), stateFile = path.join(folder, 'state.json');
  const now = options.now || Date.now, endpoints = options.endpoints || {};
  let vaultReady;
  const vault = () => vaultReady ||= (options.vault ? Promise.resolve(options.vault) : import('../../account/secure-store.mjs').then(({ createAccountVault }) => createAccountVault(folder, undefined, path.join(folder, 'keys.json'))));
  let secrets = null, state = (() => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } })();
  state = { services: {}, syncs: {}, calendars: {}, ...state };
  const saveState = () => { fs.mkdirSync(folder, { recursive: true, mode: 0o700 }); const temporary = `${stateFile}.${randomUUID()}.tmp`; fs.writeFileSync(temporary, JSON.stringify(state), { mode: 0o600 }); fs.renameSync(temporary, stateFile); };
  const changed = () => saveState();
  async function read() { if (!secrets) { const value = await (await vault()).read(); secrets = { services: {}, syncs: [], calendars: [], ...(value || {}) }; } return secrets; }
  let writing = Promise.resolve();
  const write = () => { const copy = JSON.parse(JSON.stringify(secrets)); writing = writing.then(async () => (await vault()).write(copy)); return writing; };

  // ── What the interface may see: never a key, never a full private address. ──
  const masked = address => { try { const url = new URL(address); return `${url.protocol}//${url.host}${url.pathname.length > 24 ? `${url.pathname.slice(0, 12)}…` : url.pathname}`; } catch { return ''; } };
  function publicState() {
    const saved = secrets || { services: {}, syncs: [], calendars: [] };
    return {
      loaded: Boolean(secrets),
      services: Object.fromEntries(Object.entries(services).map(([id, service]) => { const values = saved.services[id] || {}, status = state.services[id] || {}; return [id, {
        name: service.name, help: service.help, sourceHelp: service.sourceHelp, tracker: trackers.includes(id), group: service.group || 'messages', writable: service.writable, importable: IMPORTS.includes(id),
        fields: service.fields.map(field => ({ ...field, ...(field.secret ? { set: Boolean(values[field.key]) } : { value: values[field.key] || '' }) })),
        configured: Boolean(saved.services[id]) /* GitHub may be saved without a key: public repositories only */, ok: status.ok, account: status.account, detail: status.detail, error: status.error, testedAt: status.testedAt }]; })),
      syncs: saved.syncs.map(sync => ({ id: sync.id, kind: sync.kind, label: sync.label, source: sync.kind === 'table' ? { url: masked(sync.source.url), key: sync.source.key } : sync.source, databaseId: sync.databaseId, rule: sync.rule, writeBack: sync.writeBack, ...state.syncs[sync.id] && (({ lastSync, error, nextAt, counts, writeError, sentAt, sent }) => ({ lastSync, error, nextAt, counts, writeError, sentAt, sent }))(state.syncs[sync.id]) })),
      calendars: saved.calendars.map(calendar => ({ id: calendar.id, name: calendar.name || state.calendars[calendar.id]?.name || 'Calendar', color: calendar.color, address: masked(calendar.url), lastSync: state.calendars[calendar.id]?.lastSync, error: state.calendars[calendar.id]?.error, count: state.calendars[calendar.id]?.events?.length || 0 })),
    };
  }
  const settingsOf = async id => (await read()).services[id] || {};
  const serviceOf = id => { if (!Object.hasOwn(services, id)) throw new Error('Unknown service.'); return services[id]; };

  async function test(id) {
    const service = serviceOf(id), settings = await settingsOf(id); let result;
    if (!secrets.services[id] || service.fields.some(field => field.secret && !field.optional && !settings[field.key])) return { ok: false, error: 'Set up the connection first.' };
    try { result = id === 'mail' ? await service.test({ ...settings, ...(options.ca ? { ca: options.ca } : {}) }) : await service.test(settings, endpoints); state.services[id] = { ok: true, account: result.account, detail: result.detail, testedAt: new Date(now()).toISOString() }; }
    catch (error) { state.services[id] = { ok: false, error: error.message, testedAt: new Date(now()).toISOString() }; result = { ok: false, error: error.message }; }
    changed(); return result;
  }

  // ── Live link previews ──
  const previews = new Map(), retryPreview = new Map();
  async function preview({ url }) {
    let address; try { address = new URL(String(url)); } catch { return null; }
    // Links that need no key (Zoom): read from the address alone, no request.
    for (const [id, recogniser] of Object.entries(recognisers)) { const ref = recogniser.match(address); if (ref) return { ...recogniser.preview(address, ref), service: id, checkedAt: new Date(now()).toISOString() }; }
    const saved = (await read()).services; let failure = null;
    for (const id of Object.keys(services)) {
      const settings = saved[id]; if (!settings || !services[id].match || !services[id].preview) continue; // Off until set up: no address leaves before.
      const ref = services[id].match(address, settings); if (!ref) continue;
      if (retryPreview.get(id) > now()) throw new Error('The service asks to wait before the next preview.');
      const key = `${id}\n${address.href}`, cached = previews.get(key); if (cached && cached.at > now() - PREVIEW_CACHE) return cached.card;
      // Two services on one server (a GitLab and a Jira of the same company): the next one may know the link.
      try {
        const card = { ...await services[id].preview(settings, ref, endpoints), url: address.href, checkedAt: new Date(now()).toISOString() };
        previews.set(key, { at: now(), card }); if (previews.size > 500) previews.delete(previews.keys().next().value); return card;
      } catch (error) { if (error.retryAfter) retryPreview.set(id, error.retryAfter); failure ||= error; }
    }
    if (failure) throw failure;
    return null;
  }

  // ── Sending ──
  async function mailSend(mail) {
    const settings = await settingsOf('mail'); if (!settings.host || !settings.password) throw Object.assign(new Error('Mail is not set up in Settings → Connections.'), { code: 'NOT_SET_UP' });
    return sendMail({ ...settings, ...(options.ca ? { ca: options.ca } : {}) }, mail);
  }
  async function slackSend({ text: message, channel }) {
    const settings = await settingsOf('slack'); if (!settings.webhook && !settings.token) throw new Error('Slack is not set up in Settings → Connections.');
    return services.slack.send(settings, { text: message, channel }, endpoints);
  }

  // ── Synced databases ──
  const syncing = new Map();
  const due = (record, base = now()) => {
    if (!record.failures) return base + REFRESH;
    return Math.max(record.retryAfter || 0, base + Math.min(MAX_BACKOFF, 60_000 * 2 ** Math.min(record.failures, 10)));
  };
  async function rowsOf(sync) {
    if (sync.kind === 'table') return tableFrom(sync.source);
    const service = serviceOf(sync.kind); if (!service.issues) throw new Error('This service has no synced databases.');
    const settings = await settingsOf(sync.kind); if (!(await read()).services[sync.kind]) throw new Error(`${service.name} is not set up in Settings → Connections.`);
    return service.issues(settings, sync.source, endpoints);
  }
  async function runSync(sync) {
    if (syncing.has(sync.id)) return syncing.get(sync.id);
    const job = (async () => {
      const record = state.syncs[sync.id] ||= {};
      try {
        if (sync.writeBack) {
          await pushChanges(sync);
          if (record.retryAfter > now()) throw Object.assign(new Error(record.writeError || 'The service asks to wait.'), { retryAfter: record.retryAfter });
        }
        const { columns, items, key } = await rowsOf(sync), notes = await getNotes();
        // Search indexes may lag behind a successful create. Keep the original row visible in the meantime.
        const awaiting = record.awaiting ||= {};
        for (const item of items) delete awaiting[item.key];
        for (const [key, at] of Object.entries(awaiting)) if (now() - at > DAY) delete awaiting[key];
        // Two-way: what the service holds is the new common ground; a change here that could not be sent stays here.
        if (sync.writeBack && services[sync.kind].writable) {
          const fields = services[sync.kind].writable, previous = record.base;
          record.base = Object.fromEntries(items.map(item => [String(item.key), Object.fromEntries(fields.map(field => [field, normal(field, item[field])]))]));
          for (const key of Object.keys(awaiting)) if (previous?.[key]) record.base[key] = previous[key];
          for (const item of items) { const kept = record.pending?.[item.key]; if (kept) Object.assign(item, kept); }
        }
        const label = sync.label || (sync.kind === 'table' ? 'Synced table' : `${services[sync.kind].name} ${{ asana: 'tasks', trello: 'cards', zendesk: 'tickets', salesforce: 'records', figma: 'files' }[sync.kind] || 'issues'}`);
        const result = await notes.call('connectSyncApply', { databaseId: sync.databaseId, parentId: sync.parentId, label, columns: columns.map(({ key: column, name, type }) => ({ key: column, name, type })), items, key, mapping: sync.mapping || {}, clearFields: services[sync.kind]?.writable, awaiting: Object.keys(awaiting),
          description: `Synced from ${sync.kind === 'table' ? 'a table address' : services[sync.kind].name} every 15 minutes while LocalFlow runs. Rows removed there are archived; properties you add stay yours.` });
        if (result.id !== sync.databaseId || JSON.stringify(result.mapping) !== JSON.stringify(sync.mapping)) { sync.databaseId = result.id; sync.mapping = result.mapping; await write(); }
        if (sync.writeBack?.create && record.seenRows) for (const row of result.keyedRows) record.seenRows[row] = true;
        if (sync.rule && sync.kind === 'github') await moveTasks(sync, items, record, notes);
        if (sync.writeBack && !record.base) record.base = {};
        Object.assign(record, { lastSync: new Date(now()).toISOString(), error: undefined, failures: 0, retryAfter: undefined, counts: { rows: items.length, added: result.added, updated: result.updated, archived: result.archived } });
        record.nextAt = due(record); changed(); return { ok: true, ...record.counts, databaseId: result.id };
      } catch (error) {
        record.failures = (record.failures || 0) + 1; record.error = error.message; if (error.retryAfter) record.retryAfter = error.retryAfter; record.nextAt = due(record); changed(); throw error;
      }
    })().finally(() => syncing.delete(sync.id));
    syncing.set(sync.id, job); return job;
  }
  /** Pull requests naming a task ID in their title move that task: open → rule.open, merged → rule.merged, closed → rule.closed. */
  async function moveTasks(sync, items, record, notes) {
    const rule = sync.rule, seen = record.pulls ||= {}, updates = [];
    for (const item of items.filter(entry => entry.pull)) {
      const state = item.state === 'Merged' ? 'merged' : item.state === 'Closed' ? 'closed' : 'open', status = rule[state];
      if (seen[item.key] === state) continue; seen[item.key] = state; if (!status) continue;
      const ids = [...new Set((item.title.match(/\b[A-Za-z][A-Za-z0-9]{0,9}-\d{1,7}\b/g) || []).map(id => id.toUpperCase()))];
      for (const taskId of ids) updates.push({ taskId, status, url: item.link });
    }
    if (updates.length) { const { moved } = await notes.call('connectTaskStatus', { databaseId: rule.databaseId, idProperty: rule.idProperty, statusProperty: rule.statusProperty, linkProperty: rule.linkProperty, updates }); record.moved = moved.length; }
    if (rule.activity) await pullActivity(sync, items, record, notes);
  }
  /** Comments and reviews of a pull request become comments on the task it names, once each, newest pull requests first. */
  async function pullActivity(sync, items, record, notes) {
    const settings = await settingsOf('github'), read = record.activity ||= {}, entries = []; let asked = 0;
    for (const item of items.filter(entry => entry.pull).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))) {
      const ids = [...new Set((item.title.match(/\b[A-Za-z][A-Za-z0-9]{0,9}-\d{1,7}\b/g) || []).map(id => id.toUpperCase()))]; if (!ids.length || read[item.key] === item.updatedAt) continue;
      if (++asked > 20) break; // The next refresh reads the rest.
      const said = await services.github.activity(settings, item);
      for (const taskId of ids) {
        entries.push({ taskId, id: `gh-${createHash('sha256').update(`${item.key}\0state\0${item.state}`).digest('hex').slice(0, 24)}`, by: 'GitHub', text: `Pull request ${item.key} ${{ Open: 'is open', Draft: 'is a draft', Merged: 'was merged', Closed: 'was closed without merging' }[item.state] || item.state}: ${item.title}\n${item.link}`, createdAt: item.updatedAt, resolved: true });
        for (const entry of said) entries.push({ taskId, id: `${entry.id}-${taskId}`, by: `${entry.by} (GitHub)`, text: `On ${item.key}: ${entry.text}${entry.url ? `\n${entry.url}` : ''}`, createdAt: entry.at });
      }
      read[item.key] = item.updatedAt;
    }
    if (entries.length) { const { added } = await notes.call('connectRowNotes', { databaseId: sync.rule.databaseId, idProperty: sync.rule.idProperty, entries }); record.comments = (record.comments || 0) + added; }
  }

  // ── Two-way syncs (Jira, GitHub, Asana): changes made in LocalFlow go back to the service. ──
  // record.base holds what the service had at the last refresh. A field that differs here was changed here: if the
  // service still has the old value it is sent; if the service changed it too, the service wins, the value from here is
  // kept as a comment on the row and a notice says so. A change that cannot be sent stays here, with a notice once.
  const pushes = new Map(), pushTimers = new Map();
  async function notice(sync, text, pageId) {
    const value = { kind: 'automation', title: `${services[sync.kind].name} sync`, text, ...(pageId ? { pageId } : {}) };
    try { if (context.inbox) await context.inbox(value); else await (await getNotes()).call('inboxAdd', value); } catch (error) { report(error); }
  }
  async function pushChanges(sync) {
    const service = services[sync.kind]; if (!sync.writeBack || !service.write || !sync.databaseId || !sync.mapping) return { sent: 0, conflicts: 0, failed: 0 };
    if (pushes.has(sync.id)) return pushes.get(sync.id);
    const job = (async () => {
      const record = state.syncs[sync.id] ||= {}, base = record.base || {}, pending = record.pending ||= {}, told = record.told ||= {}, notes = await getNotes(), settings = await settingsOf(sync.kind);
      const fields = (sync.writeBack.fields || []).filter(field => service.writable.includes(field)), result = { sent: 0, conflicts: 0, failed: 0 }; if (!fields.length) return result;
      if (record.retryAfter > now() || !settings.token) return result;
      const config = sync.writeBack, create = config.create && record.seenRows;
      const rows = await notes.call('connectSyncLocal', { databaseId: sync.databaseId, mapping: sync.mapping, fields: create ? [...new Set([...fields, 'title', 'type'])] : fields, includeNew: Boolean(create) }), restore = [];
      const paused = error => {
        if (error.status !== 429 && !error.retryAfter) return false;
        record.retryAfter = error.retryAfter || now() + 60_000;
        record.nextAt = Math.max(record.nextAt || 0, record.retryAfter);
        return true;
      };
      for (const row of rows) {
        if (sync.writeBack !== config || !secrets.syncs.includes(sync) || secrets.services[sync.kind] !== settings) break;
        if (!row.key) {
          if (!create || create[row.rowId] || !row.values.title || row.values.title === 'Untitled') continue;
          const values = { title: row.values.title, type: row.values.type };
          for (const field of fields) if (row.values[field]) values[field] = normal(field, row.values[field]);
          // Persist BEFORE the POST. A lost response, process exit or failed local bind must never resend it.
          create[row.rowId] = true; saveState();
          let remote;
          try {
            remote = await service.create(settings, sync.source, values, endpoints, config.destination);
            await notes.call('connectSyncBind', { databaseId: sync.databaseId, mapping: sync.mapping, rowId: row.rowId, ...remote });
            (record.awaiting ||= {})[remote.key] = now();
            base[remote.key] = Object.fromEntries(service.writable.map(field => [field, normal(field, row.values[field])]));
            result.sent++; record.sentAt = new Date(now()).toISOString(); record.sent = (record.sent || 0) + 1;
            if (values.state && sync.kind !== 'asana' && !(sync.kind === 'github' && values.state === 'Open')) {
              const current = await service.current(settings, remote.key, endpoints);
              if (current.state !== values.state) await service.write(settings, remote.key, { state: values.state }, endpoints);
            }
          } catch (error) {
            result.failed++;
            if (remote && values.state) pending[remote.key] = { state: values.state };
            record.writeError = [remote?.key || row.values.title, error.message, 'Check the service before creating another row. Creation will not be retried.'].join(' ');
            await notice(sync, record.writeError, row.pageId);
            if (paused(error)) break;
          }
          continue;
        }
        if (create) create[row.rowId] = true;
        const before = base[row.key]; if (!before) continue;
        const changed = fields.filter(field => Object.hasOwn(row.values, field) && Object.hasOwn(before, field) && normal(field, row.values[field]) !== before[field]); if (!changed.length) { delete pending[row.key]; continue; }
        let remote; try { remote = await service.current(settings, row.key, endpoints); } catch (error) { result.failed++; record.writeError = `${row.key}: ${error.message}`; if (paused(error)) break; continue; }
        const send = {}, clashes = [];
        for (const field of changed) {
          const mine = normal(field, row.values[field]), theirs = normal(field, remote[field]);
          if (theirs === mine) before[field] = mine; else if (theirs !== before[field]) { clashes.push({ field, mine, theirs }); before[field] = theirs; } else send[field] = mine;
        }
        if (clashes.length) {
          result.conflicts++; const names = { state: 'State', title: 'Name', assignees: 'Assignees', due: 'Due', priority: 'Priority', labels: 'Labels', description: 'Description' }, words = clashes.map(clash => `${names[clash.field]}: ${service.name} has “${clash.theirs || 'empty'}”, here it was “${clash.mine || 'empty'}”`).join('; ');
          restore.push({ key: row.key, ...Object.fromEntries(clashes.map(clash => [clash.field, clash.theirs])) });
          await notes.call('connectRowNotes', { databaseId: sync.databaseId, mapping: sync.mapping, entries: [{ key: row.key, id: `wb-${createHash('sha256').update(`${row.key}\0${JSON.stringify(clashes)}`).digest('hex').slice(0, 24)}`, by: 'LocalFlow', text: `Changed in ${service.name} and here at the same time. ${service.name}'s value was kept. ${words}.`, createdAt: new Date(now()).toISOString() }] });
          await notice(sync, `${row.key} was changed in ${service.name} and here at the same time; ${service.name}'s value was kept. ${words}.`, row.pageId);
        }
        if (!Object.keys(send).length) { if (!clashes.length) delete pending[row.key]; continue; }
        try { await service.write(settings, row.key, send, endpoints); Object.assign(before, send); delete pending[row.key]; result.sent++; record.sentAt = new Date(now()).toISOString(); record.sent = (record.sent || 0) + 1; }
        catch (error) {
          result.failed++; pending[row.key] = { ...pending[row.key], ...send }; record.writeError = `${row.key}: ${error.message}`;
          const signature = createHash('sha256').update(`${row.key}\0${JSON.stringify(send)}\0${error.message}`).digest('hex').slice(0, 16);
          if (!told[signature]) { told[signature] = now(); await notice(sync, `Not sent to ${service.name}: ${row.key}. ${error.message} The change stays here.`, row.pageId); }
          if (paused(error)) break;
        }
      }
      if (restore.length) await notes.call('connectSyncPatch', { databaseId: sync.databaseId, mapping: sync.mapping, columns: fields, items: restore });
      if (!result.failed) record.writeError = undefined;
      for (const [signature, at] of Object.entries(told)) if (at < now() - 7 * DAY) delete told[signature];
      record.base = base; changed(); return result;
    })().finally(() => pushes.delete(sync.id));
    pushes.set(sync.id, job); return job;
  }
  // A change in a two-way synced database is sent a moment later, not at the next refresh.
  const pushDelay = options.pushDelay ?? 2500;
  context.onNotesChanged?.(change => {
    if (!secrets || stopped) return;
    for (const sync of secrets.syncs) if (sync.writeBack && sync.databaseId && change.ids?.includes(sync.databaseId) && !syncing.has(sync.id)) {
      clearTimeout(pushTimers.get(sync.id)); const timer = setTimeout(() => { pushTimers.delete(sync.id); void pushChanges(sync).catch(error => report(error)); }, pushDelay); timer.unref?.(); pushTimers.set(sync.id, timer);
    }
  });

  // ── Calendar subscriptions ──
  const calendarJobs = new Map();
  async function refreshCalendar(calendar) {
    if (calendarJobs.has(calendar.id)) return calendarJobs.get(calendar.id);
    const job = (async () => {
      const record = state.calendars[calendar.id] ||= {};
      try {
        const { request } = require('./net.cjs'), answer = await request(calendar.url, { headers: { Accept: 'text/calendar,*/*;q=0.5' }, privateOk: true, limit: 15_000_000 });
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, parsed = icsEvents(answer.text, { from: now() - 60 * DAY, to: now() + 400 * DAY, zone });
        Object.assign(record, { name: parsed.name, events: parsed.events.slice(0, 5000).map(({ uid, title, start, end, allDay, location, link, free, occurrence }) => ({ uid, title, start, end, allDay, location, link, free, occurrence })), lastSync: new Date(now()).toISOString(), error: undefined, failures: 0 });
        record.nextAt = due(record); changed(); return { ok: true, count: record.events.length, name: parsed.name };
      } catch (error) { record.failures = (record.failures || 0) + 1; record.error = error.message; record.nextAt = due(record); changed(); throw error; }
    })().finally(() => calendarJobs.delete(calendar.id));
    calendarJobs.set(calendar.id, job); return job;
  }
  const calendarUrl = value => { const address = text(value, 4000).replace(/^webcals?:\/\//i, 'https://'); checkUrl(address, { privateOk: true }); return address; };

  // ── The clock: refresh at start and every 15 minutes, with backoff after failures. ──
  let timer, stopped = false, ticking = false;
  async function tick() {
    if (stopped || ticking) return; ticking = true;
    try {
      const saved = await read(), time = now();
      for (const sync of saved.syncs) if (!stopped && (state.syncs[sync.id]?.nextAt || 0) <= time) await runSync(sync).catch(() => {});
      for (const calendar of saved.calendars) if (!stopped && (state.calendars[calendar.id]?.nextAt || 0) <= time) await refreshCalendar(calendar).catch(() => {});
    } catch (error) { if (!/closed|closing/i.test(error.message)) report(error); } finally { ticking = false; }
  }
  const interval = options.interval ?? 60_000;
  context.onReady?.(() => { if (stopped || !interval) return; const start = setTimeout(() => void tick(), 8000); start.unref?.(); timer = setInterval(() => void tick(), interval); timer.unref?.(); });
  context.onClose?.(() => { stopped = true; clearInterval(timer); for (const pending of pushTimers.values()) clearTimeout(pending); });
  // For the importer (import-host.cjs): the saved settings of a service, or null. Not a method: the keys never reach the interface.
  context.connectSettings = async id => Object.hasOwn(services, id) ? (await read()).services[id] || null : null;
  context.connectEndpoints = endpoints;

  const methods = {
    async connectState() { await read().catch(error => { report(error); }); return publicState(); },
    /** values: the fields of the service; an empty secret keeps the saved one, `clear` lists fields to empty. */
    async connectSave({ service: id, values = {}, clear = [] }) {
      const service = serviceOf(id), saved = await read(), next = { ...(saved.services[id] || {}) };
      for (const field of service.fields) { const value = text(values[field.key], 4000); if (clear.includes(field.key)) delete next[field.key]; else if (value) next[field.key] = value; else if (!field.secret && field.key in values) delete next[field.key]; }
      if (next.base) checkUrl(next.base, { privateOk: true }); if (next.webhook) checkUrl(next.webhook, { privateOk: true }); if (/^https?:/i.test(next.subdomain || '')) checkUrl(next.subdomain, { privateOk: true });
      if (next.port && !/^\d{1,5}$/.test(next.port)) throw new Error('The port is a number such as 465 or 587.'); if (next.security && !['tls', 'starttls'].includes(next.security)) throw new Error('Choose TLS or STARTTLS.');
      if (service.fields.some(field => field.secret && !field.optional && !next[field.key])) throw new Error('Enter the required connection key first.');
      saved.services[id] = next; previews.clear(); await write(); const result = await test(id); return { state: publicState(), test: result };
    },
    async connectTest({ service: id }) { serviceOf(id); return test(id); },
    async connectRemove({ service: id }) { serviceOf(id); const saved = await read(); delete saved.services[id]; delete state.services[id]; previews.clear(); await write(); changed(); return publicState(); },
    connectPreview: preview,
    async connectMailSend(mail) { return mailSend(mail); },
    async connectSlackSend(value) { return slackSend(value); },
    /** Effects queued by automations and buttons (host/notes/database-host.cjs): a Slack message or a mail to send. */
    async connectDeliver(effect) {
      if (effect.type === 'slack') return slackSend(effect);
      if (effect.type === 'mail-send') return mailSend(effect.mail);
      throw new Error('Unknown effect.');
    },
    async connectSyncAdd({ kind, source = {}, label, parentId }) {
      if (kind !== 'table') { serviceOf(kind); if (!trackers.includes(kind)) throw new Error('This service has no synced databases.'); }
      const clean = Object.fromEntries(Object.entries(source).map(([key, value]) => [key, text(value)]).filter(([, value]) => value));
      if (kind === 'table') { if (!clean.url) throw new Error('Enter the address of a CSV or JSON file.'); checkUrl(clean.url, { privateOk: true }); }
      const saved = await read(); if (saved.syncs.length >= 50) throw new Error('At most 50 synced databases.');
      const sync = { id: randomUUID(), kind, source: clean, label: text(label, 200) || undefined, parentId: parentId || undefined };
      await rowsOf(sync); // A wrong key or address shows now, not in a quarter of an hour.
      saved.syncs.push(sync); await write(); const result = await runSync(sync); return { id: sync.id, ...result, state: publicState() };
    },
    async connectSyncRun({ id }) { const sync = (await read()).syncs.find(item => item.id === id); if (!sync) throw new Error('This synced database is gone.'); return runSync(sync); },
    async connectSyncRemove({ id }) { const saved = await read(); saved.syncs = saved.syncs.filter(item => item.id !== id); delete state.syncs[id]; await write(); changed(); return publicState(); },
    /** Two-way: selected fields changed here go back to Jira, GitHub or Asana. fields [] or null switches it off. */
    async connectSyncWriteBack({ id, fields, create = false, destination }) {
      const saved = await read(), sync = saved.syncs.find(item => item.id === id); if (!sync) throw new Error('This synced database is gone.');
      const writable = services[sync.kind]?.writable; if (!writable) throw new Error(`${sync.kind === 'table' ? 'A table address' : services[sync.kind].name} takes no changes from LocalFlow.`);
      const chosen = (Array.isArray(fields) ? fields : []).filter(field => writable.includes(field));
      if (chosen.length && create === true) {
        if (!saved.services[sync.kind]?.token) throw new Error('Enter a token before enabling creation.');
        destination = text(destination, 300);
        services[sync.kind].destination(sync.source, destination);
        if (!sync.writeBack?.create) {
          const rows = await (await getNotes()).call('connectSyncLocal', { databaseId: sync.databaseId, mapping: sync.mapping, fields: [], baseline: true });
          // Only future rows qualify, even if an old ID is later cleared.
          const record = state.syncs[id] ||= {};
          record.seenRows = { ...record.seenRows, ...Object.fromEntries(rows.map(row => [row.rowId, true])) };
          changed();
        }
      }
      sync.writeBack = chosen.length ? { fields: [...new Set(chosen)], ...(create === true ? { create: true, ...(destination ? { destination } : {}) } : {}) } : undefined;
      const record = state.syncs[id] ||= {}; delete record.pending; delete record.told; record.writeError = undefined; if (!sync.writeBack) delete record.base;
      await write(); changed(); if (sync.writeBack) await runSync(sync); return publicState();
    },
    /** Sends the changes of a two-way synced database now. */
    async connectSyncPush({ id }) { const sync = (await read()).syncs.find(item => item.id === id); if (!sync) throw new Error('This synced database is gone.'); return pushChanges(sync); },
    /** GitHub: pull requests that name a task ID move the status of that task. rule null switches it off. */
    async connectSyncRule({ id, rule }) {
      const saved = await read(), sync = saved.syncs.find(item => item.id === id); if (!sync || sync.kind !== 'github') throw new Error('Choose a synced GitHub database.');
      if (rule && (!rule.databaseId || !rule.idProperty || !rule.statusProperty)) throw new Error('Choose the task database, its ID and its status.');
      sync.rule = rule ? { databaseId: rule.databaseId, idProperty: rule.idProperty, statusProperty: rule.statusProperty, linkProperty: rule.linkProperty || undefined, open: text(rule.open, 100) || undefined, merged: text(rule.merged, 100) || undefined, closed: text(rule.closed, 100) || undefined, activity: rule.activity ? true : undefined } : undefined;
      if (state.syncs[id]) { delete state.syncs[id].pulls; delete state.syncs[id].activity; } await write(); changed(); if (sync.rule) await runSync(sync); return publicState();
    },
    async connectCalendarAdd({ url, name, color }) {
      const saved = await read(); if (saved.calendars.length >= 30) throw new Error('At most 30 calendar subscriptions.');
      const calendar = { id: randomUUID(), url: calendarUrl(url), name: text(name, 100) || undefined, color: COLORS.includes(color) ? color : COLORS[saved.calendars.length % COLORS.length] };
      const result = await refreshCalendar(calendar).catch(error => { delete state.calendars[calendar.id]; throw error; });
      saved.calendars.push(calendar); await write(); changed(); return { id: calendar.id, ...result, state: publicState() };
    },
    async connectCalendarSave({ id, name, color }) { const saved = await read(), calendar = saved.calendars.find(item => item.id === id); if (!calendar) throw new Error('This calendar is gone.'); if (name !== undefined) calendar.name = text(name, 100) || undefined; if (COLORS.includes(color)) calendar.color = color; await write(); changed(); return publicState(); },
    async connectCalendarRemove({ id }) { const saved = await read(); saved.calendars = saved.calendars.filter(item => item.id !== id); delete state.calendars[id]; await write(); changed(); return publicState(); },
    async connectCalendarRefresh({ id }) { const calendar = (await read()).calendars.find(item => item.id === id); if (!calendar) throw new Error('This calendar is gone.'); return refreshCalendar(calendar); },
    /** Events of the subscribed calendars in the shape of the Notes calendar (CalendarEntry). */
    async connectCalendar({ from, to }) {
      const saved = await read().catch(() => null); if (!saved?.calendars.length) return { connected: false, calendars: [], entries: [] };
      const first = Date.parse(`${from}T00:00`), last = Date.parse(`${to}T23:59:59`), entries = [];
      for (const calendar of saved.calendars) {
        const record = state.calendars[calendar.id]; if (!record?.events) continue; const id = `ics:${calendar.id}`;
        for (const event of record.events) {
          const starts = Date.parse(event.allDay ? `${event.start}T00:00` : event.start), stops = event.end ? Date.parse(event.allDay ? `${event.end}T23:59` : event.end) : starts; if (starts > last || stops < first) continue;
          entries.push({ kind: 'event', id: `${id}:${event.uid}:${event.occurrence}`, title: event.title, start: event.start, end: event.end, allDay: event.allDay, color: calendar.color || 'blue', editable: false, ...(event.location ? { location: event.location } : {}), ...(event.link ? { link: event.link } : {}), calendar: id });
        }
      }
      if (interval) void tick();
      return { connected: true, calendars: saved.calendars.map(calendar => ({ id: `ics:${calendar.id}`, label: calendar.name || state.calendars[calendar.id]?.name || 'Calendar', color: calendar.color })), entries };
    },
  };
  return methods;
}

/** The module for host-features.cjs. */
exports.createConnectHost = context => createConnectHost(context);
exports.createConnect = createConnectHost;
