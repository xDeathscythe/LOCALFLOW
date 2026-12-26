import { useState } from 'react';
import { Download, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import type { AiPrompt } from '../../lib/features-ai';
import { PagePicker } from './PagePicker';
import { errorText, type useAi, type useNotesTree } from './ai';

type Draft = { id?: string; name: string; prompt: string; pageId?: string; icon?: string; favorite?: boolean };
export function SkillsView({ tree, ai }: { tree: ReturnType<typeof useNotesTree>; ai: ReturnType<typeof useAi> }) {
  const [draft, setDraft] = useState<Draft | null>(null), [picking, setPicking] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const act = async (work: () => Promise<unknown>) => { try { setError(''); setNotice(''); await work(); } catch (failure) { setError(errorText(failure)); } };
  const download = (item: AiPrompt) => act(async () => { const text = await window.localflow.notesCall('aiPromptText', { id: item.id }), name = item.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'skill'; const file = await window.localflow.exportText({ text: `---\nname: ${name}\ndescription: ${JSON.stringify(item.name)}\n---\n\n${text}\n`, defaultName: `${name}.md` }); if (file) setNotice(`Saved: ${file}`); });
  if (draft) return <form className="aiForm" onSubmit={event => { event.preventDefault(); void act(async () => { await window.localflow.notesCall('aiPromptSave', draft); setDraft(null); }); }}>
    <h3>{draft.id ? 'Edit skill' : 'New skill'}</h3>
    <div className="aiFormRow"><label className="narrow">Icon<input value={draft.icon || ''} maxLength={4} onChange={event => setDraft({ ...draft, icon: event.target.value })} /></label><label>Name<input required autoFocus maxLength={100} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label></div>
    <label>Instruction<textarea rows={7} maxLength={20_000} value={draft.prompt} placeholder="What should AI do with the text or page?" onChange={event => setDraft({ ...draft, prompt: event.target.value })} /></label>
    <label className="aiCheck"><input type="checkbox" checked={Boolean(draft.pageId)} onChange={event => { setDraft({ ...draft, pageId: event.target.checked ? draft.pageId : undefined }); setPicking(event.target.checked); }} />Take the instruction from a page{draft.pageId && `: ${tree.byId.get(draft.pageId)?.title || 'Deleted page'}`}</label>
    {picking && <PagePicker entries={tree.entries} kinds={['note']} choose={entry => { setDraft({ ...draft, pageId: entry.id, name: draft.name || entry.title }); setPicking(false); }} close={() => setPicking(false)} label="Page with the instruction" />}
    <label className="aiCheck"><input type="checkbox" checked={Boolean(draft.favorite)} onChange={event => setDraft({ ...draft, favorite: event.target.checked })} />Show among the suggestions</label>
    {error && <div className="errorBox" role="alert">{error}</div>}
    <div className="aiButtons"><button className="primary" disabled={!draft.name.trim() || (!draft.prompt.trim() && !draft.pageId)}>Save</button><button type="button" onClick={() => setDraft(null)}>Cancel</button></div>
  </form>;
  return <div className="aiList"><header><p>Saved instructions for a selection, a page or a chat. Type / in the chat to use one.</p><button className="primary" onClick={() => setDraft({ name: '', prompt: '' })}><Plus size={14} />New skill</button></header>
    {error && <div className="errorBox" role="alert">{error}</div>}{notice && <p className="aiNotice" role="status">{notice}</p>}
    {ai.prompts.map(item => <article key={item.id}><div><strong>{item.icon} {item.name}</strong><small>{item.pageId ? `Page: ${tree.byId.get(item.pageId)?.title || 'deleted'}` : item.prompt}</small></div><div className="aiRowActions">
      <button aria-label={`${item.favorite ? 'Remove' : 'Add'} ${item.name} ${item.favorite ? 'from' : 'to'} the suggestions`} title="Favorite" aria-pressed={Boolean(item.favorite)} onClick={() => void act(() => window.localflow.notesCall('aiPromptSave', { ...item, favorite: !item.favorite }))}><Star size={14} fill={item.favorite ? 'currentColor' : 'none'} /></button>
      <button aria-label={`Download ${item.name}`} title="Download as a skill file for other agents" onClick={() => void download(item)}><Download size={14} /></button><button aria-label={`Edit ${item.name}`} title="Edit" onClick={() => setDraft(item)}><Pencil size={14} /></button><button aria-label={`Delete ${item.name}`} title="Delete" onClick={() => { if (window.confirm(`Delete the skill “${item.name}”?`)) void act(() => window.localflow.notesCall('aiPromptRemove', { id: item.id })); }}><Trash2 size={14} /></button></div></article>)}
    {!ai.prompts.length && <p className="aiEmpty">No skills yet. A skill is an instruction you use often, such as “Turn this into a weekly report”.</p>}
  </div>;
}
