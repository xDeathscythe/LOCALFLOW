// Connections with the user's own key (host/notes/connect/): services, synced databases, calendar subscriptions,
// live link previews and sending Slack messages and mail. Keys never come back to the interface: a field says only `set`.
import type { CalendarEntry } from './features-workspace';

export type ServiceId = 'github' | 'gitlab' | 'jira' | 'linear' | 'asana' | 'trello' | 'zendesk' | 'salesforce' | 'figma' | 'dropbox' | 'box' | 'confluence' | 'monday' | 'clickup' | 'granola' | 'slack' | 'mail';
/** Fields a two-way synced database can send back. */
export type WritableField = 'state' | 'title' | 'assignees' | 'due' | 'description' | 'priority' | 'labels';
export type ServiceField = { key: string; label: string; secret?: boolean; optional?: boolean; placeholder?: string; options?: { value: string; label: string }[]; /** secret fields */ set?: boolean; /** other fields */ value?: string };
export type ServiceState = { name: string; help: string; sourceHelp?: string; tracker: boolean; /** where the card lists it */ group: 'work' | 'files' | 'messages'; /** two-way: the fields it can take back */ writable?: WritableField[]; /** Import → From a service */ importable: boolean; fields: ServiceField[]; configured: boolean; ok?: boolean; account?: string; detail?: string; error?: string; testedAt?: string };
export type TaskRule = { databaseId: string; idProperty: string; statusProperty: string; linkProperty?: string; open?: string; merged?: string; closed?: string; /** comments and reviews of the pull request as comments on the task */ activity?: boolean };
export type SyncKind = 'github' | 'gitlab' | 'jira' | 'linear' | 'asana' | 'trello' | 'zendesk' | 'salesforce' | 'figma' | 'table';
export type SyncSource = { repos?: string; projects?: string; query?: string; team?: string; url?: string; key?: string; only?: 'issues' | 'pulls'; project?: string; board?: string };
export type SyncedDatabase = { id: string; kind: SyncKind; label?: string; source: SyncSource; databaseId?: string; rule?: TaskRule; writeBack?: { fields: WritableField[]; create?: boolean; destination?: string }; lastSync?: string; error?: string; nextAt?: number; counts?: { rows: number; added: number; updated: number; archived: number }; /** the last change that could not be sent */ writeError?: string; sentAt?: string; sent?: number };
export type CalendarSubscription = { id: string; name: string; color?: string; address: string; lastSync?: string; error?: string; count: number };
export type ConnectState = { loaded: boolean; services: Record<ServiceId, ServiceState>; syncs: SyncedDatabase[]; calendars: CalendarSubscription[] };
export type TestResult = { ok: boolean; account?: string; detail?: string; error?: string };
/** A live card of a link: an issue, pull request, repository, task, card, ticket, file, record, page, meeting or Slack message. tone: a note color. */
export type LiveCard = { service: ServiceId | 'zoom'; kind: 'issue' | 'pull' | 'repository' | 'message' | 'task' | 'project' | 'card' | 'board' | 'ticket' | 'file' | 'folder' | 'record' | 'page' | 'meeting'; title: string; number?: string; subtitle?: string; state?: string; tone?: string; details: string[]; url: string; checkedAt: string };
export type MailMessage = { to: string; cc?: string; bcc?: string; replyTo?: string; senderName?: string; subject?: string; message?: string };

export interface ConnectFeatures {
  connectState(): ConnectState;
  /** An empty secret keeps the saved one; `clear` empties fields. Tests the connection at once. */
  connectSave(value: { service: ServiceId; values: Record<string, string>; clear?: string[] }): { state: ConnectState; test: TestResult };
  connectTest(value: { service: ServiceId }): TestResult;
  connectRemove(value: { service: ServiceId }): ConnectState;
  /** null: no connected service knows this address. */
  connectPreview(value: { url: string }): LiveCard | null;
  connectMailSend(value: MailMessage): { sent: true; recipients: number };
  connectSlackSend(value: { text: string; channel?: string }): { sent: true; via: 'bot' | 'webhook' };
  connectSyncAdd(value: { kind: SyncKind; source: SyncSource; label?: string; parentId?: string }): { id: string; ok: true; rows: number; databaseId: string; state: ConnectState };
  connectSyncRun(value: { id: string }): { ok: true; rows: number; added: number; updated: number; archived: number; databaseId: string };
  connectSyncRemove(value: { id: string }): ConnectState;
  connectSyncRule(value: { id: string; rule: TaskRule | null }): ConnectState;
  /** Two-way (Jira, GitHub, Asana): the fields to send back; [] switches it off. */
  connectSyncWriteBack(value: { id: string; fields: WritableField[]; create?: boolean; destination?: string }): ConnectState;
  connectSyncPush(value: { id: string }): { sent: number; conflicts: number; failed: number };
  connectCalendarAdd(value: { url: string; name?: string; color?: string }): { id: string; ok: true; count: number; name: string; state: ConnectState };
  connectCalendarSave(value: { id: string; name?: string; color?: string }): ConnectState;
  connectCalendarRemove(value: { id: string }): ConnectState;
  connectCalendarRefresh(value: { id: string }): { ok: true; count: number; name: string };
  connectCalendar(value: { from: string; to: string }): { connected: boolean; calendars: { id: string; label: string; color?: string }[]; entries: CalendarEntry[] };
}
