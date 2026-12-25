import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, ChevronRight, Square, Trash2, X } from 'lucide-react';
import type { ClaudeEntry, ClaudeStatus, ClaudeTask } from '../lib/claude';
import type { NiwaModel } from '../lib/niwa';
import { Approval } from './Approval';
import { MarkdownContent, MessageActions } from './MarkdownContent';
import '../styles/claude-tasks.css';

const accessNames = { read: 'Read only', workspace: 'Ask for approval', full: 'Full access' };
function statusText(task: ClaudeTask) {
  if (task.approvals.length) return 'Needs your answer';
  if (task.status === 'running') return 'Working';
  const seconds = Math.max(1, Math.round(((task.completedAt || task.updatedAt) - task.startedAt) / 1000));
  const duration = seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
  return { done: `Done in ${duration}`, failed: 'Failed', stopped: 'Stopped', interrupted: 'Interrupted when LocalFlow closed' }[task.status];
}
const dot = (task: ClaudeTask) => task.approvals.length ? 'waiting' : task.status;

export function ClaudeSetup({ status, check }: { status: ClaudeStatus; check: () => void }) {
  if (status.ready || status.checking) return null;
  return <div className="claudeSetup" role="status"><span>{status.message}</span><button onClick={check}>Check again</button></div>;
}

// Shown over the other LocalFlow pages: requests stay until they are answered, results until they are dismissed.
export function ClaudeNotice({ tasks, shown, open }: { tasks: ClaudeTask[]; shown: boolean; open: (id: string) => void }) {
  const running = useRef(new Set<string>());
  const [finished, setFinished] = useState<string[]>([]);
  useEffect(() => {
    const ended = tasks.filter(task => task.status !== 'running' && running.current.has(task.id));
    running.current = new Set(tasks.filter(task => task.status === 'running').map(task => task.id));
    if (shown) setFinished([]);
    else if (ended.length) setFinished(current => [...new Set([...current, ...ended.filter(task => task.status !== 'stopped').map(task => task.id)])]);
  }, [tasks, shown]);
  if (shown) return null;
  const notices = tasks.filter(task => task.approvals.length || finished.includes(task.id)).slice(0, 3);
  if (!notices.length) return null;
  return <div className="claudeNotices" role="status">{notices.map(task => <div key={task.id}>
    <span className={`claudeDot ${dot(task)}`} /><button className="claudeNoticeOpen" onClick={() => open(task.id)}><strong>{task.approvals.length ? 'Claude needs your answer' : task.status === 'done' ? 'Claude finished' : 'Claude task failed'}</strong><span>{task.title}</span></button>
    {!task.approvals.length && <button aria-label="Dismiss" title="Dismiss" onClick={() => setFinished(current => current.filter(id => id !== task.id))}><X size={13} /></button>}
  </div>)}</div>;
}

export function ClaudeTasks({ tasks, entries, models, openId, open, close, remove, run, chatLabel }: {
  tasks: ClaudeTask[]; entries: Record<string, ClaudeEntry[]>; models: NiwaModel[]; openId: string; open: (id: string) => void; close: () => void;
  remove: (id: string) => void; run: (work: () => Promise<unknown>) => void; chatLabel: (chatId: string) => string;
}) {
  const [expanded, setExpanded] = useState(false);
  const task = tasks.find(item => item.id === openId);
  if (task) return <TaskView key={task.id} task={task} entries={entries[task.id]} model={models.find(model => model.model === task.model)?.displayName || task.model} close={close} remove={() => remove(task.id)} run={run} />;
  if (!tasks.length) return null;
  const running = tasks.filter(item => item.status === 'running').length, waiting = tasks.filter(item => item.approvals.length).length;
  return <section className="claudeTasks" aria-label="Claude background tasks">
    <button className="claudeTasksHeader" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<strong>Background tasks</strong><small>{waiting ? `${waiting} waiting for you` : running ? `${running} running` : tasks.length}</small></button>
    {expanded && <div className="claudeTaskList">{tasks.map(item => <button key={item.id} onClick={() => open(item.id)}><span className={`claudeDot ${dot(item)}`} /><span className="claudeTaskTitle">{item.title}</span><small>{[chatLabel(item.chatId), statusText(item)].filter(Boolean).join(' · ')}</small></button>)}</div>}
  </section>;
}

function TaskView({ task, entries, model, close, remove, run }: { task: ClaudeTask; entries?: ClaudeEntry[]; model: string; close: () => void; remove: () => void; run: (work: () => Promise<unknown>) => void }) {
  const [text, setText] = useState('');
  const log = useRef<HTMLDivElement>(null), follow = useRef(true);
  useEffect(() => { if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight; }, [entries, task.status, task.approvals.length]);
  const running = task.status === 'running';
  const send = () => { const message = text.trim(); if (message) run(async () => { await window.localflow.claudeMessage(task.id, message); setText(''); follow.current = true; }); };
  return <section className="claudeTasks open" aria-label={`Claude task: ${task.title}`}>
    <header><span className={`claudeDot ${dot(task)}`} /><div><strong>{task.title}</strong><small title={task.cwd}>{[statusText(task), model, task.effort, accessNames[task.access]].join(' · ')}</small></div>
      {running && <button onClick={() => run(() => window.localflow.claudeStop(task.id))}><Square size={12} fill="currentColor" />Stop</button>}
      {!running && <button aria-label="Remove task" title="Remove from LocalFlow" onClick={() => { if (window.confirm('Remove this task from LocalFlow?')) remove(); }}><Trash2 size={14} /></button>}
      <button aria-label="Close task" title="Back to tasks" onClick={close}><X size={15} /></button></header>
    <div className="claudeLog" ref={log} aria-live="polite" onScroll={event => { const element = event.currentTarget; follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 60; }}>
      {!entries && <p>Loading…</p>}
      {entries?.map(entry => entry.role === 'tool'
        ? <details key={entry.id} className="agentActivity"><summary><span className={`activityDot claudeDot ${entry.status}`} /><span>{entry.title}</span><small>{entry.status}</small></summary><pre>{entry.text}</pre></details>
        : <article key={entry.id} className={`claudeMessage ${entry.role}`}><MarkdownContent content={entry.text} streaming={entry.status === 'running'} />{['queued', 'not sent'].includes(entry.status || '') && <small>{entry.status === 'queued' ? 'Sent after the current turn' : 'Not sent'}</small>}</article>)}
      {running && !task.approvals.length && <p>Working…</p>}
      {task.status === 'done' && task.result && <MessageActions content={task.result} />}
      {task.error && <div className="errorBox" role="alert">{task.error}</div>}
    </div>
    {task.approvals.map(approval => <Approval key={approval.id} approval={approval} respond={answer => run(() => window.localflow.claudeRespond(task.id, approval.id, answer))} />)}
    <form onSubmit={event => { event.preventDefault(); send(); }}><input aria-label="Follow-up for Claude" placeholder={running ? 'Add a message for the next turn' : 'Continue this task'} value={text} onChange={event => setText(event.target.value)} /><button type="submit" aria-label="Send follow-up" disabled={!text.trim()}><ArrowUp size={15} /></button></form>
  </section>;
}
