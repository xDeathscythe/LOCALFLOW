import { useEffect, useState } from 'react';
import type { NiwaApproval } from './niwa';

export type ClaudeStatus = { ready: boolean; checking?: boolean; message: string };
export type ClaudeEntry = { id: string; role: 'user' | 'assistant' | 'tool'; text: string; title?: string; status?: string; timestamp: number };
export type ClaudeTask = {
  id: string; chatId: string; cwd: string; access: 'read' | 'workspace' | 'full'; model: string; effort: string; title: string; source: 'user' | 'niwa';
  status: 'running' | 'done' | 'failed' | 'stopped' | 'interrupted'; error?: string; result?: string; activity: string; approvals: NiwaApproval[];
  startedAt: number; completedAt?: number; updatedAt: number; createdAt: number;
};

export function useClaudeTasks(enabled: boolean, onError: (error: unknown) => void) {
  const [tasks, setTasks] = useState<ClaudeTask[]>([]);
  // Entries are loaded when a task is opened and kept current by its events.
  const [entries, setEntries] = useState<Record<string, ClaudeEntry[]>>({});
  useEffect(() => {
    if (!enabled) return;
    const unsubscribe = window.localflow.onNiwaEvent(event => {
      if (event.type !== 'claude-task' || !event.task) return;
      const task = event.task, changed = event.entries || [];
      setTasks(current => [task, ...current.filter(item => item.id !== task.id)].sort((left, right) => right.createdAt - left.createdAt));
      setEntries(current => {
        const known = current[task.id];
        if (!known || !changed.length) return current;
        const updates = new Map(changed.map(entry => [entry.id, entry]));
        const next = known.map(entry => { const update = updates.get(entry.id); updates.delete(entry.id); return update || entry; });
        return { ...current, [task.id]: [...next, ...updates.values()] };
      });
    });
    void window.localflow.claudeTasks().then(loaded => setTasks(current => [...current, ...loaded.filter(task => !current.some(item => item.id === task.id))].sort((left, right) => right.createdAt - left.createdAt))).catch(onError);
    return unsubscribe;
  }, [enabled]);
  const load = async (id: string) => {
    try { const task = await window.localflow.claudeTask(id); setEntries(current => ({ ...current, [id]: task.entries })); } catch (error) { onError(error); }
  };
  const remove = async (id: string) => {
    try { await window.localflow.claudeRemove(id); setTasks(current => current.filter(task => task.id !== id)); } catch (error) { onError(error); }
  };
  return { tasks, entries, load, remove };
}
