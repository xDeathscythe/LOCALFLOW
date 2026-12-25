import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import type { AiSettings } from '../../lib/features-ai';
import { PagePicker } from './PagePicker';
import { Toggle } from './Toggle';
import { FaceSetting } from './AssistantFace';
import { errorText, useAi, useNotesTree } from './ai';
import '../../styles/ai.css';

type Backup = { enabled: boolean; folder: string; count: number };
type Page = { font?: 'default' | 'serif' | 'mono'; small?: boolean; wide?: boolean };
type Workspace = { user: { name: string; color: string }; weekStart: 0 | 1 | 6; startPage: string; trashDays: number; notifications: boolean; backup: Backup; page?: Page; spellcheck?: boolean; dateFormat?: string; timeFormat?: string };
type Patch = Omit<Partial<Workspace>, 'user' | 'backup'> & { user?: Partial<Workspace['user']>; backup?: Partial<Backup> };
// The workspace module keeps these settings; its types belong to that area.
const notes = window.localflow.notesCall as unknown as (method: string, value?: unknown) => Promise<{ settings: Workspace }>;

/** A text that is saved when the field is left. */
function TextSetting({ label, hint, value, save, rows }: { label: string; hint?: string; value: string; save: (value: string) => void; rows?: number }) {
  const [text, setText] = useState(value); useEffect(() => setText(value), [value]);
  const done = () => { if (text !== value) save(text); };
  return <label className="settingField"><span>{label}{hint && <small>{hint}</small>}</span>{rows ? <textarea rows={rows} maxLength={20_000} value={text} onChange={event => setText(event.target.value)} onBlur={done} /> : <input maxLength={100} value={text} onChange={event => setText(event.target.value)} onBlur={done} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />}</label>;
}

export function NotesSettings() {
  const ai = useAi(), tree = useNotesTree(), [workspace, setWorkspace] = useState<Workspace | null>(null), [error, setError] = useState(''), [saved, setSaved] = useState(false), [picking, setPicking] = useState<'' | 'instructionPages' | 'stylePages'>('');
  useEffect(() => { void notes('workspaceRead').then(value => setWorkspace(value.settings)).catch(failure => setError(errorText(failure))); }, []);
  const done = () => { setSaved(true); setTimeout(() => setSaved(false), 1500); };
  const change = async (patch: Patch) => { try { setWorkspace((await notes('workspaceSave', { settings: patch })).settings); setError(''); if (patch.spellcheck !== undefined) document.documentElement.spellcheck = patch.spellcheck; done(); return true; } catch (failure) { setError(errorText(failure)); return false; } };
  const save = async (patch: Partial<AiSettings>) => { await ai.save(patch); done(); };
  const { settings, status } = ai, look = workspace?.page || {}, model = status?.models.find(item => item.model === settings?.model) || status?.models.find(item => item.isDefault);
  const pages = (key: 'instructionPages' | 'stylePages', label: string) => settings && <div className="settingField"><span>{label}</span><div className="settingPages">{settings[key].map(id => <span key={id}>{tree.byId.get(id)?.title || 'Deleted page'}<button aria-label={`Remove ${tree.byId.get(id)?.title || 'page'}`} onClick={() => void save({ [key]: settings[key].filter(item => item !== id) })}>×</button></span>)}<button onClick={() => setPicking(picking === key ? '' : key)} aria-expanded={picking === key}>Choose pages…</button></div>{picking === key && <PagePicker entries={tree.entries} kinds={['note']} chosen={settings[key]} label={label} close={() => setPicking('')} choose={entry => void save({ [key]: settings[key].includes(entry.id) ? settings[key].filter(id => id !== entry.id) : [...settings[key], entry.id].slice(0, 20) })} />}</div>;
  return <>
    {workspace && <div className="settingsGroup"><div className="settingsGroupHeading"><strong>Pages</strong></div>
      <TextSetting label="Your name" hint="Shown with comments, mentions and changes" value={workspace.user.name} save={name => void change({ user: { name } })} />
      <label className="settingField"><span>When Notes opens</span><select value={['home', 'inbox'].includes(workspace.startPage) ? workspace.startPage : 'last'} onChange={event => void change({ startPage: event.target.value })}><option value="last">Continue where I stopped</option><option value="home">Home</option><option value="inbox">The inbox</option></select></label>
      <label className="settingField"><span>Week starts on</span><select value={workspace.weekStart} onChange={event => void change({ weekStart: Number(event.target.value) as Workspace['weekStart'] })}><option value={1}>Monday</option><option value={0}>Sunday</option><option value={6}>Saturday</option></select></label>
      <label className="settingField"><span>Dates<small>For dates without a format of their own</small></span><select value={workspace.dateFormat || ''} onChange={event => void change({ dateFormat: event.target.value })}>{([['', 'As each place shows them'], ['long', 'Full: March 12, 2026'], ['mdy', 'Month/day/year: 03/12/2026'], ['dmy', 'Day/month/year: 12/03/2026'], ['ymd', 'Year, month, day: 2026-03-12']] as const).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="settingField"><span>Times</span><select value={workspace.timeFormat || ''} onChange={event => void change({ timeFormat: event.target.value })}><option value="">As the system</option><option value="12">12 hours: 5:30 PM</option><option value="24">24 hours: 17:30</option></select></label>
      <label className="settingField"><span>Font of new pages</span><select value={look.font || 'default'} onChange={event => void change({ page: { font: event.target.value as Page['font'] } })}><option value="default">Default</option><option value="serif">Serif</option><option value="mono">Mono</option></select></label>
      <Toggle label="Small text on new pages" checked={Boolean(look.small)} change={small => change({ page: { small } })} /><Toggle label="Full width on new pages" checked={Boolean(look.wide)} change={wide => change({ page: { wide } })} />
      <Toggle label="Check spelling while typing" hint="Uses the languages of your system" checked={workspace.spellcheck !== false} change={spellcheck => change({ spellcheck })} />
      <Toggle label="Notifications for reminders" checked={workspace.notifications !== false} change={notifications => change({ notifications })} />
      <label className="settingField"><span>Empty the trash</span><select value={workspace.trashDays} onChange={event => void change({ trashDays: Number(event.target.value) })}><option value={0}>Never by itself</option><option value={7}>After 7 days</option><option value={30}>After 30 days</option><option value={90}>After 90 days</option><option value={365}>After a year</option></select></label>
    </div>}
    {workspace && <div className="settingsGroup"><div className="settingsGroupHeading"><strong>Automatic backup</strong><span>A daily copy of all notes and files in a folder you choose. Pick a synced or external folder to be safe from a broken disk.</span></div>
      <Toggle label="Back up every day" checked={workspace.backup.enabled} disabled={!workspace.backup.folder} change={enabled => change({ backup: { enabled } })} />
      <div className="settingField"><span>Folder<small>{workspace.backup.folder || 'Not chosen yet'}</small></span><button onClick={() => void window.localflow.notesCall('pickFolder', { title: 'Choose a folder for backups' }).then(folder => folder ? change({ backup: { folder, enabled: true } }) : undefined).catch(failure => setError(errorText(failure)))}>Choose folder…</button></div>
      <label className="settingField"><span>Keep</span><select value={workspace.backup.count} onChange={event => void change({ backup: { count: Number(event.target.value) } })}>{[3, 7, 14, 30].map(count => <option key={count} value={count}>{count} copies</option>)}</select></label>
    </div>}
    {settings && <div className="settingsGroup"><div className="settingsGroupHeading"><strong>AI in Notes</strong><span>Sends the text you use it on to your connected account. Agents read only the pages you give them.</span></div>
      <Toggle label="Use AI in Notes" checked={settings.enabled} change={enabled => save({ enabled })} />
      {settings.enabled && <>
        <div className="settingField"><span>Account<small role="status">{!status ? 'Reading the account…' : status.connected ? 'Connected' : status.error || 'Not connected. Connect it under Niwa & AI.'}</small></span><button onClick={() => void ai.refresh(true)}><RefreshCw size={13} />Check again</button></div>
        <label className="settingField"><span>Model</span><select value={settings.model} disabled={!status?.models.length} onChange={event => void save({ model: event.target.value, effort: '' })}><option value="">Auto</option>{status?.models.map(item => <option key={item.model} value={item.model}>{item.label}</option>)}</select></label>
        {Boolean(model?.efforts.length) && <label className="settingField"><span>Effort<small>More effort takes longer and uses more of your plan</small></span><select value={settings.effort} onChange={event => void save({ effort: event.target.value })}><option value="">Auto</option>{model!.efforts.map(effort => <option key={effort} value={effort}>{effort[0].toUpperCase() + effort.slice(1)}</option>)}</select></label>}
        <Toggle label="Ask before AI changes a page" hint="Every change can be undone in the chat" checked={settings.approval === 'ask'} change={value => save({ approval: value ? 'ask' : 'auto' })} />
        <Toggle label="Search the web by default" checked={settings.web} change={web => save({ web })} />
        <Toggle label="Use what Niwa remembers about me" hint="See and delete memories in the chat settings of Niwa" checked={settings.memory} change={memory => save({ memory })} />
        <TextSetting label="Name of the assistant" hint="Signs its comments" value={settings.name} save={name => void save({ name })} />
        <FaceSetting value={settings.icon} save={icon => void save({ icon })} />
        <TextSetting label="Standing instructions" hint="Used in every chat, draft and rewrite" rows={4} value={settings.instructions} save={instructions => void save({ instructions })} />{pages('instructionPages', 'Pages with instructions')}
        <TextSetting label="My writing style" hint="Paste a text you wrote. Drafts follow its style, not its content" rows={4} value={settings.style} save={style => void save({ style })} />{pages('stylePages', 'Pages in my style')}
      </>}
    </div>}
    {saved && <p className="settingSaved" role="status"><Check size={13} />Saved</p>}{(error || ai.error) && <div className="errorBox" role="alert">{error || ai.error}</div>}
  </>;
}
