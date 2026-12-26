// Database methods behind window.localflow.notesCall(name, value). Store side: host/notes/database-features.mjs.
// Every write takes the revision the caller has seen and returns the new one.
import type { ActionEffect, Condition, DatabaseAction, DatabaseRow, DatabaseTemplate, NotesDatabase, PlaceValue, Property, PropertyType, Repeat } from './database';

type Written = { revision: string };
export type FormulaCheck = { type: 'text' | 'number' | 'date' | 'checkbox' | 'person' | 'page' | 'list' | 'any'; value?: unknown; display: string; error?: string; /** character of the expression, from 0 */ position?: number; end?: number };
/** A copied range: `cells` holds the values row by row, `columns` their properties. `text` is the same as tab separated text. */
export type RowClipboard = { databaseId: string; columns: Property[]; cells: unknown[][]; rows: DatabaseRow[]; text: string };
export type DatabaseVersion = { version: number; createdAt: string; by?: string; summary: string; rows: number; properties: boolean; views: boolean };
export type ArchivedRow = { id: string; pageId?: string; label: string; deletedAt: string };

export interface DatabaseFeatures {
  /** Everything about a database except its rows. */
  databaseSource(value: { id: string }): NotesDatabase & { label: string; rowCount: number };
  /** Check an expression against the properties of a database and show its value for one row (default: the first). */
  formulaCheck(value: { id: string; expression: string; rowId?: string; /** names that exist only inside actions */ variables?: string[] }): FormulaCheck;

  databaseTemplateCreate(value: { id: string; name?: string; /** start from this row */ fromRow?: string }): { template: DatabaseTemplate; pageId: string; revision: string };
  databaseTemplateDuplicate(value: { id: string; templateId: string }): { template: DatabaseTemplate; pageId: string; revision: string };
  databaseTemplateRemove(value: { id: string; templateId: string }): Written;
  /** Next times a repeat setting fires, for a preview. */
  repeatNext(value: { repeat: Repeat; from?: string; count?: number }): string[];

  databaseRowsEdit(value: { id: string; revision: string; rowIds: string[]; values: Record<string, unknown>; /** 'add' and 'remove' change single entries of lists */ mode?: 'set' | 'add' | 'remove' }): Written;
  databaseRowsMove(value: { id: string; revision: string; rowIds: string[]; targetId: string }): Written;
  /** Move to the trash, together with their sub-items. */
  databaseRowsRemove(value: { id: string; revision: string; rowIds: string[] }): Written & { removed: string[] };
  databaseRowsDuplicate(value: { id: string; revision: string; rowIds: string[] }): Written & { rowIds: string[] };
  /** Rows of this database in the trash. */
  databaseArchived(value: { id: string }): ArchivedRow[];
  databaseRowsRestore(value: { id: string; rowIds: string[] }): Written;
  /** OpenStreetMap Nominatim, only with settings.placeSearch (host/notes/place-search.cjs). */
  placeSearch(value: { query: string }): { places: PlaceValue[]; attribution: string };
  placeReverse(value: { lat: number; lon: number }): { place: PlaceValue | null; attribution: string };

  databaseCopyRows(value: { id: string; rowIds: string[]; properties?: string[] }): RowClipboard;
  /** Paste cells or tab separated text. rowIds and properties are the target cells in view order, from the first one on: a single value fills all of them,
   *  lines beyond the last row become new rows. Without properties whole rows go to the properties of the same name. createOptions false drops unknown options. */
  databasePasteRows(value: { id: string; revision: string; clipboard?: RowClipboard; text?: string; rowIds?: string[]; properties?: string[]; /** short for one first cell */ rowId?: string; property?: string; createOptions?: boolean }): Written & { rowIds: string[]; added: string[] };
  /** Copy the first cell (or the first rows) of a range over the rest of it. */
  databaseFill(value: { id: string; revision: string; rowIds: string[]; properties: string[]; direction: 'down' | 'right' }): Written;

  /** Makes the mirror relation in the target database and fills it from the existing values. */
  databaseTwoWay(value: { id: string; revision: string; property: string; name?: string; /** false: one-way again, the mirror is deleted */ enabled?: boolean }): Written & { inverse?: string };
  databaseConvertProperty(value: { id: string; revision: string; property: string; type: PropertyType; /** database to link to, for type relation; texts are matched with page titles */ target?: string; /** only count what would be lost */ preview?: boolean }): Written & { converted: number; lost: number };
  databaseSubitems(value: { id: string; revision: string; enabled: boolean; /** use this existing relation to the same database as the parent */ parent?: string }): Written;
  databaseDependencies(value: { id: string; revision: string; enabled: boolean; blockedBy?: string; shift?: 'overlap' | 'keep' | 'none'; avoidWeekends?: boolean; dateProperty?: string }): Written;
  databaseSprints(value: { id: string; revision: string; enabled: boolean; weeks?: number; startDay?: number; unfinished?: 'next' | 'backlog' | 'stay'; automatic?: boolean; label?: string }): Written & { databaseId?: string };
  /** Finish the current sprint: unfinished tasks go to the next sprint, the backlog or stay. */
  databaseSprintComplete(value: { id: string; unfinished?: 'next' | 'backlog' | 'stay' }): Written & { finished: number; moved: number };
  /** Status, assignee and due date for a database, with their values kept on undo (enabled false). */
  databaseTasks(value: { id: string; revision: string; enabled: boolean }): Written;

  /** A database item that only shows other databases. */
  databaseLinked(value: { parentId?: string; sourceId: string; name?: string; viewId?: string }): { id: string; revision: string };
  /** Add another source: linked (existing database) or new. `view` false adds no view. */
  databaseAddSource(value: { id: string; revision: string; sourceId: string; name?: string }): Written & { viewId: string };
  /** Removes the views of one source; the source itself stays. */
  databaseRemoveSource(value: { id: string; revision: string; sourceId: string }): Written;
  databaseDuplicate(value: { id: string; parentId?: string; label?: string; content: boolean }): { id: string };
  /** A database from a simple table: rows of plain cell texts (or a TipTap table node). */
  databaseFromTable(value: { parentId?: string; label?: string; header?: boolean; table: string[][] | import('@tiptap/core').JSONContent }): { id: string; rows: number };
  /** Without id: a new database. mapping: CSV column (header or number) -> property id, 'new' or 'skip'. preview: nothing is written. `key` updates the rows whose property has the same value. */
  databaseImportCsv(value: { id?: string; revision?: string; parentId?: string; label?: string; text: string; delimiter?: string; mapping?: Record<string, string>; key?: string; preview?: boolean }): { id?: string; revision?: string; added: number; updated: number; columns: { index: number; name: string; type: PropertyType; property?: string; samples: string[] }[]; /** after a merge, for undo: the new rows, and the values of updated rows before and after */ rowIds?: string[]; before?: { id: string; values: Record<string, unknown> }[]; after?: { id: string; values: Record<string, unknown> }[] };

  /** An answer to a form view. Checks closed, required, follow-up conditions and the number of answers; then the row is added and automations run. */
  databaseFormSubmit(value: { id: string; viewId: string; values: Record<string, unknown>; pageId?: string }): Written & { rowId: string; pageId: string };

  databaseHistory(value: { id: string; limit?: number }): DatabaseVersion[];
  /** Properties, views and up to 200 rows as they were right after a version. */
  databaseVersion(value: { id: string; version: number }): NotesDatabase;
  databaseRestoreVersion(value: { id: string; version: number; revision: string }): Written;

  /** Buttons on a page: runs actions in order; `pageId` is the page that holds the button. */
  runActions(value: { pageId?: string; actions: DatabaseAction[]; confirmed?: boolean; name?: string }): { effects: ActionEffect[]; confirm?: { message: string; confirmLabel?: string; cancelLabel?: string } };
  /** How many rows an action would touch. */
  databaseCount(value: { id: string; filter?: Condition; pageId?: string }): { count: number };
  /** Repeating templates, scheduled automations and sprints that are due. The host calls it every 30 seconds. */
  /** Do due work now instead of at the next half minute (host side). */
  databaseTickNow(): void;
  databaseTick(value?: { now?: string }): { effects: { databaseId?: string; automation?: string; effect: ActionEffect }[]; nextAt?: string };
  /** The archive apart from the trash: archived rows leave every view and keep their pages (database-archive.mjs). */
  databaseArchive(value: { id: string; rowIds: string[]; /** false brings them back */ archived?: boolean }): { changed: number };
  databaseArchiveList(value: { id: string }): { id: string; pageId?: string; label: string; archivedAt: string }[];
  /** Open discussions per page, on the page and per property (database-comments.mjs). */
  rowComments(value: { pageIds: string[] }): Record<string, { all: number; page: number; properties: Record<string, number> }>;
  /** Reactions on rows themselves, by emoji: the names of the people. */
  rowReactions(value: { pageIds: string[] }): Record<string, Record<string, string[]>>;
  rowReact(value: { pageId: string; emoji: string; by?: string }): Record<string, string[]>;
}
