import { useState } from 'react';
import type { AgentInput, AiFeatures, BoardWorker } from '../../lib/features-ai';
import { PagePicker } from './PagePicker';
import { errorText, type useNotesTree } from './ai';

export const workerNames = { claude: 'Claude Code', codex: 'Codex CLI', cursor: 'Cursor Agent' };

export function BoardWorkerFields({ draft, change, tree }: {
  draft: AgentInput; change: (next: AgentInput) => void; tree: ReturnType<typeof useNotesTree>;
}) {
  const [programs, setPrograms] = useState<ReturnType<AiFeatures['aiBoardWorkers']>>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function check() {
    setBusy(true); setError('');
    try { setPrograms(await window.localflow.notesCall('aiBoardWorkers')); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  async function pick() {
    try {
      const folder = await window.localflow.notesCall('pickFolder', { title: 'Working folder for board tasks' });
      if (folder) change({ ...draft, folder });
    } catch (e) { setError(errorText(e)); }
  }
  const pages = draft.pages === 'all' ? [] : draft.pages;
  function choose(worker?: BoardWorker) {
    const trigger = draft.trigger.type === 'task' && !worker ? { ...draft.trigger, statusProperty: undefined, working: undefined, done: undefined, failed: undefined } : draft.trigger;
    change({ ...draft, trigger, worker, folder: undefined, pages: [], engine: undefined, write: false, web: false,
      connectors: [], browser: false, helpers: [], allowed: [], mention: true });
  }
  return <fieldset className="aiScope">
    <legend>External worker for this board</legend>
    <div className="aiFormRow"><label>Worker<select value={draft.worker || ''} onChange={e => choose(e.target.value as BoardWorker || undefined)}>
      <option value="">Off</option>
      {Object.entries(workerNames).map(([id, label]) => <option key={id} value={id} disabled={!programs.some(item => item.id === id && !item.error)}>{label}</option>)}
    </select></label></div>
    <div className="aiButtons"><button type="button" disabled={busy} onClick={() => void check()}>{busy ? 'Checking…' : 'Check installed agents'}</button></div>
    {programs.map(item => item.error && <small key={item.id}>{item.error}</small>)}
    {error && <small role="alert">{error}</small>}
    {draft.worker && <>
      <small>Matching rows and enabled @mentions start {workerNames[draft.worker]} automatically. It can change files using its own permissions. Choose a trusted project.</small>
      <div className="aiButtons"><button type="button" onClick={() => void pick()}>Choose working folder…</button></div>
      <small>{draft.folder || 'No folder chosen on this computer.'}</small>
      <small>Share the task title, body and triggering comment. Select any additional pages to send with every task below.</small>
      <PagePicker label="Additional pages" kinds={['note']} entries={tree.entries} autoFocus={false} chosen={pages} choose={item => change({ ...draft, pages: pages.includes(item.id) ? pages.filter(id => id !== item.id) : [...pages, item.id] })} />
      <small>{pages.map(id => tree.byId.get(id)?.title || 'Deleted page').join(', ') || 'No additional pages.'}</small>
    </>}
  </fieldset>;
}
