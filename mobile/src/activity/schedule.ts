import type { Reminder, InboxItem } from '@/core/activity';

export type Alarm = { identifier: string; host: string; pageId: string; title: string; body: string; at: number };
export const prefix = 'lf-reminder-';
type Plan = { host: string; items: InboxItem[]; reminders: Reminder[] };

export function plan({ host, items, reminders }: Plan, known: (id: string) => boolean, now: number) {
  const alarms: Alarm[] = [];
  const add = (key: string, pageId: string, title: string, body: string, at: number) => {
    if (host && at > now && known(pageId)) alarms.push({ identifier: prefix + host + '-' + key + '-' + at, host, pageId, title, body, at });
  };
  for (const row of reminders) add(String(row.id ?? [row.pageId, row.property, row.blockId].join('-')), row.pageId, row.title, row.text, row.at);
  for (const item of items) if (item.pageId && item.snoozedUntil && !item.archived) add('inbox-' + item.id, item.pageId, item.title, item.text, item.snoozedUntil);
  // Leave room for Later under the iOS limit on pending notifications.
  return alarms.sort((a, b) => a.at - b.at).slice(0, 56);
}

export type Scheduler = {
  pending(): Promise<{ identifier: string; title?: string | null; body?: string | null }[]>;
  cancel(id: string): Promise<void>;
  allow(): Promise<boolean>;
  schedule(alarm: Alarm): Promise<void>;
};
export async function reconcile(host: string, alarms: Alarm[], scheduler: Scheduler) {
  const wanted = new Map(alarms.map(item => [item.identifier, item]));
  for (const saved of await scheduler.pending()) {
    const id = saved.identifier;
    if (!id.startsWith(prefix) || (host && id.startsWith(prefix + 'later-' + host + '-'))) continue;
    const next = wanted.get(id);
    if (next && next.title === saved.title && next.body === saved.body) wanted.delete(id);
    else await scheduler.cancel(id);
  }
  if (wanted.size && await scheduler.allow()) for (const alarm of wanted.values()) await scheduler.schedule(alarm);
}

export function later(alarm: Alarm, now: number): Alarm {
  const at = now + 3600000;
  return { ...alarm, identifier: prefix + 'later-' + alarm.host + '-' + alarm.pageId + '-' + at, at };
}

export async function answerAlarm(alarm: Alarm, action: string, now: number, device: {
  open(page: string): void;
  schedule(alarm: Alarm): Promise<void>;
  dismiss(identifier: string): Promise<void>;
}) {
  if (action === 'Later') await device.schedule(later(alarm, now));
  else if (action === 'Open') device.open(alarm.pageId);
  else if (action !== 'Done') return;
  await device.dismiss(alarm.identifier);
}
