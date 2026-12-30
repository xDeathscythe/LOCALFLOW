// Methods of the workspace area: import, export, backup, search, links, sidebar, home, calendar, reminders, inbox, Trash.
// Store side: host/notes/{import,workspace,export}/*.mjs, host side: the *-host.cjs files beside them.
import type { DateValue } from './database';
import type { NoteNode, PagePresentation } from './workspace';

type Kind = NoteNode['kind'];
type Look = { icon?: string; iconText?: string };
export type PathEntry = { id: string; label: string };
export type SearchFilters = { title?: boolean; /** only inside this page */ in?: string; /** only rows of this database */ database?: string; kind?: Kind[]; createdFrom?: string; createdTo?: string; editedFrom?: string; editedTo?: string; archived?: boolean; /** made, changed, assigned, mentioned or commented by one of them */ people?: string[] };
export type SearchSort = 'best' | 'edited' | 'edited_old' | 'created' | 'created_old';
export type SearchResult = Look & { id: string; kind: Kind; title: string; titleMarks: [number, number][]; path: PathEntry[]; snippet: string; marks: [number, number][]; blockId?: string; updatedAt?: string; createdAt?: string; archived?: boolean; verified?: boolean; databaseId?: string };
export type PageBacklink = Look & { id: string; title: string; blockId?: string; text: string; kind: 'link' | 'mention' | 'relation'; path: PathEntry[] };
export type SidebarSection = Look & { id: string; kind: 'favorites' | 'recents' | 'private' | 'group' | 'links'; name?: string; collapsed?: boolean; hidden?: boolean; sort?: 'edited' | 'title' | 'created'; limit?: 5 | 10 | 15 | 20 | 50; /** top-level pages of a group, or the pages and views of a list of shortcuts */ ids?: string[] };
export type SidebarTab = Look & { id: string; name?: string; /** entries at the top: "view:home", "view:search" …, a page or "id?view=x"; missing shows all */ nav?: string[]; /** the first tab uses Workspace.sections */ sections?: SidebarSection[] };
export type NotesWorkspace = Look & { id: string; name: string; first: boolean; active: boolean; createdAt?: string; deletedAt?: string; pages?: number; databases?: number; bytes?: number };
export type WorkspacesState = { active: string; items: NotesWorkspace[]; deleted: NotesWorkspace[] };
export type PageUpdate = Look & { id: number; pageId: string; page?: string; exists: boolean; at: number; since: number; count: number; by: string; kind: 'created' | 'edited' | 'look' | 'renamed' | 'moved' | 'trashed' | 'returned' | 'duplicated' | 'restored' | 'merged' | 'archived' | 'unarchived' | 'locked' | 'unlocked' | 'commented' | 'replied' | 'resolved' | 'reopened' | 'uncommented' | 'values' | 'structure'; from?: string | null; to?: string | null; names?: string[]; text?: string; version?: string; name?: string; blockId?: string };
export type HomeWidget = { id: string; kind: 'recents' | 'reminders' | 'tasks' | 'favorites' | 'calendar' | 'view' | 'page' | 'stats'; databaseId?: string; viewId?: string; pageId?: string; wide?: boolean };
export type CalendarSource = { id: string; property: string; color: string; hidden?: boolean };
export type CalendarSettings = { sources: CalendarSource[]; reminders: boolean; google: boolean; hiddenCalendars?: string[]; view?: 'month' | 'week' | 'day' | 'agenda' | 'days'; /** number of days of the view 'days', 2–14 */ days?: number; weekends?: boolean; weekNumbers?: boolean; zone?: string; /** a second hour column in week and day views */ zone2?: string; /** events the user declined; hidden when missing */ declined?: boolean; /** colors of Google calendars and of 'reminders', by id */ colors?: Record<string, string>; /** hours for free times, [from, to] */ workHours?: [number, number]; hour12?: boolean };
export type WorkspaceSettings = { user: { name: string; color: string; image?: string }; weekStart: 0 | 1 | 6; /** or the ID of a page */ startPage: 'last' | 'home' | 'inbox' | 'calendar' | 'library' | 'sidebar' | 'ai' | string; newTab: 'search' | 'page' | 'home'; /** 0 keeps deleted pages until they are deleted by hand */ trashDays: number; notifications: boolean; /** kinds of notices that stay in the inbox without a system notification */ quietKinds?: InboxItem['kind'][]; zoom: number; /** missing follows the system */ contrast?: 'system' | 'standard' | 'high'; spellcheck?: boolean; name?: string; iconText?: string; icon?: string; developer?: boolean; /** missing follows the system */ timeFormat?: '12' | '24'; dateFormat?: 'dmy' | 'mdy' | 'ymd' | 'long'; timeZone?: string; recordViews?: boolean; /** page previews on hover; missing is on */ hoverPreview?: boolean; previewDelay?: number; smartQuotes?: boolean; /** address search of place properties through OpenStreetMap Nominatim; off when missing */ placeSearch?: boolean; /** 0 to 5 */ skinTone?: number; iconColor?: string; backup: { enabled: boolean; folder: string; count: number; last?: string } };
export type Workspace = { favorites: string[]; recents: { id: string; at: string }[]; sections: SidebarSection[]; tabs: SidebarTab[]; home: { widgets: HomeWidget[]; greeting?: boolean; taskSources?: string[]; allTasks?: boolean }; calendar: CalendarSettings; settings: WorkspaceSettings; unread: number };
export type WorkspacePatch = Partial<Pick<Workspace, 'favorites' | 'recents' | 'sections' | 'tabs' | 'home' | 'calendar'>> & { settings?: Omit<Partial<WorkspaceSettings>, 'backup' | 'user'> & { backup?: Partial<WorkspaceSettings['backup']>; user?: Partial<WorkspaceSettings['user']> } };
export type ReminderRepeat = { every: number; unit: 'day' | 'week' | 'month' | 'year' };
export type ReminderEntry = Look & { /** missing when the reminder belongs to a date */ id?: number; pageId: string; blockId?: string; property?: string; at: number; text: string; date?: string; title: string; repeat?: ReminderRepeat };
export type InboxItem = Look & { id: number; at: number; kind: 'reminder' | 'mention' | 'comment' | 'automation' | 'import' | 'backup' | 'update' | 'verification'; pageId?: string; blockId?: string; title: string; text: string; url?: string; read: boolean; archived: boolean; snoozedUntil?: number; page?: string; path?: PathEntry[] };
export type InboxFilter = 'open' | 'unread' | 'archived' | 'snoozed' | 'all';
type InboxChoice = { ids?: number[]; all?: boolean };
export type PagePlace = { id: string; parentId?: string; beforeId?: string };
export type TrashEntry = Look & { id: string; label: string; kind: Kind; deletedAt: string; deletesAt?: string; count: number; parent: (PathEntry & { exists: boolean }) | null };
export type HomeTask = Look & { id: string; rowId: string; databaseId: string; database: string; title: string; status: string | null; color?: string; due: DateValue | null; statusProperty: string; /** value that finishes the task */ complete: string | true | null };
export type CalendarEntry = Look & { kind: 'page' | 'reminder' | 'event'; id: string; rowId?: string; databaseId?: string; property?: string; reminderId?: number; blockId?: string; title: string; start: string; end: string | null; timeZone?: string; color: string; editable: boolean; done?: boolean; location?: string; link?: string; calendar?: string; allDay?: boolean; declined?: boolean;
  /** database rows: details from the properties Location, Description, Guests and Color (calendar-events.mjs) */ description?: string; guests?: string; tint?: string; /** minutes before the start; 0 at the start */ reminder?: number;
  /** repeating rows: the day of this occurrence, the rule and the start of the first one */ occurrence?: string; repeat?: { every: number; unit: 'day' | 'week' | 'month' | 'year'; until?: string }; seriesStart?: string };
export type ImportReport = { pages: number; databases: number; rows: number; assets: number; links: number; comments: number; warnings: string[]; /** What could not be taken over, in plain words. */ lost?: string[]; missingLinks: { page: string; target: string }[]; added: number; updated: number; unchanged: number; kept: string[]; rowsKept: number; roots: { id: string; label: string; known: boolean }[] };
export type JobProgress = { phase: string; done: number; total: number; label?: string };
export type ImportJob = { id: string; status: 'running' | 'question' | 'saving' | 'done' | 'failed' | 'cancelled'; label: string; progress?: JobProgress; question?: { pages: number; databases: number; rows: number; assets: number; existing: number; edited: string[] }; report?: ImportReport; error?: string };
export type ExportOptions = { format: 'html' | 'markdown' | 'pdf' | 'pptx' | 'site'; title?: string; /** everything when missing */ ids?: string[]; subpages?: boolean; folders?: boolean; files?: boolean; content?: boolean; databases?: 'all' | 'view'; comments?: boolean; paper?: 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal' | 'Tabloid'; landscape?: boolean; scale?: number; margin?: number; theme?: 'system' | 'light' | 'dark'; description?: string; index?: boolean; /** website: own links at the top of every page */ links?: { label: string; url: string }[]; /** website: picture for link previews, from exportPickPicture */ image?: string; /** website: where it will be put, for share links and the sitemap */ siteUrl?: string; /** website: 'web' makes lowercase addresses (default), 'title' keeps the titles */ slugs?: 'web' | 'title'; /** website: own address per page id */ addresses?: Record<string, string> };
export type ExportJob = { id: string; kind: ExportOptions['format'] | 'backup' | 'restore' | 'reset'; status: 'running' | 'done' | 'failed' | 'cancelled'; progress?: JobProgress; result?: { path: string; pages?: number; files?: number; bytes?: number; warnings?: string[] }; error?: string };
export type BackupInfo = { path: string; bytes: number; app: string; createdAt: string; counts: { pages: number; databases: number; rows: number; files: number } };
export type NotesEvent = { type: 'import'; job: ImportJob } | { type: 'export'; job: ExportJob } | { type: 'clip'; id: string; title: string } | { type: 'open'; id: string } | { type: 'clipper' };
export type InboxEvent = { unread: number; items: { id?: number; title: string; text: string; pageId?: string }[] };

export interface WorkspaceFeatures {
  importPick(value?: { kind?: 'files' | 'folder' }): { path: string; name: string; size: number; directory: boolean }[];
  importPickStorage(): string | null;
  importStart(value: { paths: string[]; parentId?: string; storage?: string; label?: string }): ImportJob;
  /** With the key of Settings → Connections: an Asana project, a Trello or monday.com board, Jira issues (key or JQL), a Confluence space or page. */
  importService(value: { service: 'asana' | 'trello' | 'jira' | 'monday' | 'confluence' | 'granola'; source: { query?: string; project?: string; board?: string; space?: string }; parentId?: string; label?: string }): ImportJob;
  importDecide(value: { job: string; mode: 'update' | 'copy'; replaceEdited?: boolean }): ImportJob;
  importCancel(value: { job: string }): ImportJob | null;
  importState(): ImportJob | null;
  importLog(): { id: number; at: string; label: string; report: ImportReport }[];

  exportStart(value: ExportOptions): ExportJob | null;
  exportCancel(value: { job: string }): ExportJob | null;
  exportState(): ExportJob | null;
  exportReveal(value: { path: string }): boolean;
  exportPickPicture(): { path: string; name: string; size: number } | null;
  backupCreate(): ExportJob | null;
  backupFolder(): string | null;
  backupPick(): BackupInfo | null;
  backupApply(value: { path: string }): ExportJob;

  search(value: { query: string; scope?: string; filters?: SearchFilters; sort?: SearchSort; limit?: number }): { results: SearchResult[]; total: number; /** pages still to be indexed */ left: number };
  searchPreviewRead(value: { id: string }): string;
  backlinks(value: { id: string }): PageBacklink[];

  workspaceRead(): Workspace;
  workspaceSave(value: WorkspacePatch): Workspace;
  workspaceStats(): { pages: number; databases: number; folders: number; rows: number; trash: number; databaseBytes: number };
  pageVisit(value: { id: string }): boolean;
  pagesMove(value: { ids: string[]; parentId?: string; beforeId?: string }): { undo: PagePlace[] };
  pagesPlace(value: { places: PagePlace[] }): boolean;
  pagesRemove(value: { ids: string[] }): { ids: string[] };
  pagesRestore(value: { ids: string[] }): boolean;
  pagesLook(value: { ids: string[]; presentation: PagePresentation }): boolean;
  pagesMerge(value: { id: string; from: string }): import('./workspace').MarkdownNote;
  pageArchive(value: { id: string; archived: boolean }): PagePresentation;
  pageLock(value: { id: string; locked: boolean }): boolean;
  pageInfo(value: { id: string }): { id: string; label: string; kind: Kind; createdAt?: string; updatedAt?: string; sourceUrl?: string; subpages: number; versions: number; views: number; lastViewed?: string; /** openings of the last four weeks */ days: { day: string; count: number }[]; characters?: number; bytes?: number; words?: number; rows?: number; backlinks: number; path: PathEntry[] };

  trashList(value?: { query?: string; limit?: number }): TrashEntry[];
  trashPreview(value: { id: string }): { id: string; label: string; kind: Kind; presentation?: PagePresentation; content: string; children: { id: string; label: string; kind: Kind }[] };
  trashDelete(value: { ids?: string[]; all?: boolean }): { deleted: number };

  homeTasks(value?: { all?: boolean; limit?: number }): { tasks: HomeTask[]; total: number; sources: { id: string; label: string; selected: boolean }[] };
  calendarSources(): (Look & { id: string; label: string; properties: { id: string; name: string; type: string }[] })[];
  calendarRead(value: { from: string; to: string }): CalendarEntry[];
  calendarGoogle(value: { from: string; to: string }): { connected: boolean; calendars: { id: string; label: string; color?: string }[]; entries: CalendarEntry[] };

  reminderList(value?: { from?: number; to?: number; pageId?: string; limit?: number }): ReminderEntry[];
  reminderSave(value: { id?: number; pageId: string; blockId?: string; property?: string; at: number | string; text?: string; repeat?: ReminderRepeat }): { id: number };
  reminderRemove(value: { id: number }): boolean;
  inboxAdd(value: { kind?: InboxItem['kind']; pageId?: string; blockId?: string; title?: string; text?: string; url?: string }): { id: number; unread: number };
  inboxList(value?: { filter?: InboxFilter; kinds?: InboxItem['kind'][]; limit?: number }): { items: InboxItem[]; unread: number };
  inboxRead(value: InboxChoice & { read?: boolean }): { unread: number };
  inboxArchive(value: InboxChoice & { archived?: boolean; onlyRead?: boolean }): { unread: number };
  inboxSnooze(value: InboxChoice & { until: number | string }): { unread: number };

  clipperStatus(): { listening: boolean; paired: boolean; error?: string; lastSeenAt?: number };
  clipperPair(): { code: string; expiresAt: number };
  clipperDisconnect(): { listening: boolean; paired: boolean };
  pageWindow(value: { id: string }): boolean;
  pageUpdates(value?: { id?: string; subpages?: boolean; before?: number; limit?: number }): { items: PageUpdate[]; more: boolean };
  storageUse(): { files: number; fileBytes: number; databaseBytes: number };
  /** Everything goes after a backup; `confirm` is "delete all notes". */
  notesClear(value: { confirm: string }): ExportJob;

  workspacesList(value?: { sizes?: boolean }): WorkspacesState;
  workspaceSwitch(value: { id: string }): WorkspacesState;
  workspaceCreate(value: Look & { name: string }): WorkspacesState;
  workspaceRename(value: Look & { id: string; name: string }): WorkspacesState;
  workspacesOrder(value: { ids: string[] }): WorkspacesState;
  workspaceRemove(value: { id: string }): WorkspacesState;
  workspaceReturn(value: { id: string }): WorkspacesState;
  workspaceDelete(value: { id: string; name: string }): WorkspacesState;
  /** The other workspace that holds this page. */
  workspaceOf(value: { page: string }): { id: string; name: string } | null;
  workspaceSend(value: { id: string; workspace: string; move?: boolean }): { id: string; workspace: string; name: string };
}
