// Connections with the user's own key (host/notes/connect/): services, synced databases, calendar subscriptions,
// live link previews and sending Slack messages and mail. Keys never come back to the interface: a field says only `set`.
import type { CalendarEntry } from './features-workspace';

export type ServiceId = 'github' | 'gitlab' | 'jira' | 'linear' | 'slack' | 'mail';
export type ServiceField = { key: string; label: string; secret?: boolean; optional?: boolean; placeholder?: string; options?: { value: string; label: string }[]; /** secret fields */ set?: boolean; /** other fields */ value?: string };
export type ServiceState = { name: string; help: string; sourceHelp?: string; tracker: boolean; fields: ServiceField[]; configured: boolean; ok?: boolean; account?: string; detail?: string; error?: string; testedAt?: string };
export type TaskRule = { databaseId: string; idProperty: string; statusProperty: string; linkProperty?: string; open?: string; merged?: string; closed?: string };
export type SyncKind = 'github' | 'gitlab' | 'jira' | 'linear' | 'table';
export type SyncSource = { repos?: string; projects?: string; query?: string; team?: string; url?: string; key?: string; only?: 'issues' | 'pulls' };
export type SyncedDatabase = { id: string; kind: SyncKind; label?: string; source: SyncSource; databaseId?: string; rule?: TaskRule; lastSync?: string; error?: string; nextAt?: number; counts?: { rows: number; added: number; updated: number; archived: number } };
export type CalendarSubscription = { id: string; name: string; color?: string; address: string; lastSync?: string; error?: string; count: number };
export type ConnectState = { loaded: boolean; services: Record<ServiceId, ServiceState>; syncs: SyncedDatabase[]; calendars: CalendarSubscription[] };
export type TestResult = { ok: boolean; account?: string; detail?: string; error?: string };
/** A live card of a link: an issue, pull request, repository or Slack message. tone: a note color. */
export type LiveCard = { service: 'github' | 'gitlab' | 'jira' | 'linear' | 'slack'; kind: 'issue' | 'pull' | 'repository' | 'message'; title: string; number?: string; subtitle?: string; state?: string; tone?: string; details: string[]; url: string; checkedAt: string };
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
  connectCalendarAdd(value: { url: string; name?: string; color?: string }): { id: string; ok: true; count: number; name: string; state: ConnectState };
  connectCalendarSave(value: { id: string; name?: string; color?: string }): ConnectState;
  connectCalendarRemove(value: { id: string }): ConnectState;
  connectCalendarRefresh(value: { id: string }): { ok: true; count: number; name: string };
  connectCalendar(value: { from: string; to: string }): { connected: boolean; calendars: { id: string; label: string; color?: string }[]; entries: CalendarEntry[] };
}
