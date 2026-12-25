// The list of workspaces for the interface (host/notes/workspaces.mjs): switch, create, rename, delete, find a page.
exports.createWorkspacesHost = context => {
  const { getNotes, native } = context, all = async () => { const { workspaces } = await getNotes(); if (!workspaces) throw new Error('Workspaces are not available here.'); return workspaces; };
  const free = () => { const reason = (context.busy || []).map(check => check()).find(Boolean); if (reason) throw new Error(`Please wait: ${reason}.`); };
  // Windows with a page of the workspace that was left close; their text is saved first.
  const moved = async workspaces => { await native('notes-windows-close').catch(() => {}); return workspaces.list(); };
  return {
    async workspacesList({ sizes } = {}) { return (await all()).list({ sizes }); },
    async workspaceSwitch({ id }) { const workspaces = await all(); if (id !== workspaces.active()) { free(); await workspaces.switchTo(id); return moved(workspaces); } return workspaces.list(); },
    async workspaceCreate(value) { const workspaces = await all(); free(); await workspaces.switchTo(await workspaces.create(value)); return moved(workspaces); },
    async workspaceRename({ id, ...value }) { const workspaces = await all(); await workspaces.rename(id, value); return workspaces.list(); },
    async workspacesOrder({ ids }) { const workspaces = await all(); workspaces.order(ids); return workspaces.list(); },
    async workspaceRemove({ id }) { const workspaces = await all(), open = id === workspaces.active(); if (open) free(); await workspaces.remove(id); return open ? moved(workspaces) : workspaces.list(); },
    async workspaceReturn({ id }) { const workspaces = await all(); workspaces.restore(id); return workspaces.list(); },
    /** For good, with the files only it used. The name is asked for once more. */
    async workspaceDelete({ id, name }) { const workspaces = await all(); if (String(name || '').trim() !== workspaces.name(id)) throw new Error('The name does not match.'); free(); await context.forgetWorkspace(id, () => workspaces.destroy(id)); return workspaces.list(); },
    async workspaceOf({ page }) { const workspaces = await all(), id = workspaces.elsewhere(String(page)); return id ? { id, name: workspaces.name(id) } : null; },
    /** Copies a page with everything inside into another workspace; with `move` it goes to the Trash here. */
    async workspaceSend({ id, workspace, move = false }) {
      const workspaces = await all(), notes = await getNotes(); if (workspace === workspaces.active()) throw new Error('The page is already in this workspace.'); const bundle = await notes.call('pageBundle', { id });
      const made = await workspaces.within(workspace, other => other.call('pageUnbundle', bundle)); if (move) await notes.call('pagesRemove', { ids: [id] }); return { id: made.id, workspace, name: workspaces.name(workspace) };
    },
  };
};
