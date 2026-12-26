// The database contract shared by the store (host/notes) and the interface. Every field beyond the
// 0.3.23 ones is optional: databases written by earlier versions stay valid without a migration.
import type { PagePresentation } from './workspace';

export type PropertyType = 'title' | 'text' | 'number' | 'select' | 'multi_select' | 'status' | 'date' | 'checkbox' | 'url' | 'email' | 'phone' | 'person' | 'files' | 'relation' | 'formula' | 'rollup' | 'button'
  | 'created_time' | 'created_by' | 'last_edited_time' | 'last_edited_by' | 'unique_id' | 'place' | 'verification';
export type StatusGroup = 'todo' | 'in_progress' | 'complete';
/** Row values store the option name; use DatabasePatch.renameOption to rename one everywhere. */
export type PropertyOption = { name: string; color?: string; description?: string; group?: StatusGroup };
/** Styled text: formula results and text values. displayValue() gives the plain text. Styles: b i u s c, a colour name (gray brown orange yellow green blue purple pink red) or the same with _background. */
export type RichText = { rich: { text: string; styles?: string[]; href?: string; /** a mention of a page (href is its link too), a person or a date (local "2026-12-25"); `text` is what older versions show */ mention?: { page?: string; person?: string; personId?: string; date?: string } }[] };
/** A page as a formula result. */
export type PageValue = { page: string; name: string };
/** `id` is 'me' for the person using this computer. */
export type PersonValue = { id?: string; name: string; email?: string };
/** Local date "2026-12-25" or local date and time "2026-12-25T10:30"; an ISO value with Z or an offset is an instant. */
/** repeat: the date comes back every `every` units until `until` (a day), without the days in `skip`; shown by the Notes calendar. */
export type DateRepeat = { every: number; unit: 'day' | 'week' | 'month' | 'year'; until?: string; skip?: string[] };
export type DateValue = { start?: string | null; end?: string | null; timeZone?: string; reminder?: Reminder | null; repeat?: DateRepeat | null };
/** minutesBefore the start; a date without a time counts from `at` (default 09:00) of that day. */
export type Reminder = { minutesBefore: number; at?: string };
export type PlaceValue = { name?: string; address?: string; lat?: number; lon?: number };
export type VerificationValue = { state: 'verified' | 'unverified'; by?: string; at?: string; until?: string | null };
export type NumberDisplay = { style: 'number' | 'bar' | 'ring'; color?: string; divideBy?: number; showNumber?: boolean };
export type Property = {
  id: string; name: string; type: PropertyType; icon?: string; description?: string;
  options?: PropertyOption[]; optionSort?: 'manual' | 'asc' | 'desc'; statusDisplay?: 'select' | 'checkbox'; defaultValue?: unknown;
  /** number, formula and rollup results: plain, comma, percent or an ISO 4217 code such as EUR. */
  numberFormat?: string; decimals?: number; display?: NumberDisplay;
  dateFormat?: 'full' | 'short' | 'mdy' | 'dmy' | 'ymd' | 'relative'; timeFormat?: '12' | '24' | 'hidden';
  prefix?: string; // unique_id
  fullUrl?: boolean; // url: the whole address instead of a short one
  liveState?: false; // url: no live state from Settings → Connections in the cell
  expression?: string;
  target?: string; /** property id in `target` that mirrors this relation */ inverse?: string; limit?: 'one'; shownProperties?: string[];
  relation?: string; targetProperty?: string; aggregation?: Aggregation | string; groupValues?: string[];
  actions?: DatabaseAction[]; buttonLabel?: string; buttonColor?: string;
  /** AI fills the value from the page. */
  autofill?: { kind: 'summary' | 'key_info' | 'tags' | 'translation' | 'custom'; prompt?: string; language?: string; onCreate?: boolean; onUpdate?: boolean;
    /** Filled by an agent: several steps with search in the notes and, when allowed, the web; also again every day or week. */
    agent?: { web?: boolean; every?: 'day' | 'week' } };
  /** On the row page. */
  pageVisibility?: 'always' | 'hide_empty' | 'hidden';
  readonly?: boolean; warning?: string; source?: unknown;
};
/** Rollups, column calculations, group calculations, charts. */
export type Aggregation = 'none' | 'show' | 'show_unique' | 'count' | 'count_values' | 'count_unique' | 'empty' | 'not_empty' | 'percent_empty' | 'percent_not_empty'
  | 'checked' | 'unchecked' | 'percent_checked' | 'percent_unchecked' | 'count_per_group' | 'percent_per_group'
  | 'sum' | 'average' | 'median' | 'min' | 'max' | 'range' | 'earliest' | 'latest' | 'date_range';
/** Operators: is is_not contains not_contains starts_with ends_with empty not_empty gt gte lt lte before after on_or_before on_or_after between relative_date.
 *  `value` of is/is_not/contains/not_contains may be a list (any of them). Relative day names: {relative:'today'|'tomorrow'|'yesterday'|'week_ago'|'week_from_now'|'month_ago'|'month_from_now'}.
 *  {me:true} is the person using this computer, {thisPage:true} the page that shows the view. `part` picks an end of a date range,
 *  `quantifier` applies to rollup lists, `group` compares the status group instead of the option. */
/** `value` for relative_date: {direction:'past'|'next'|'this', unit:'day'|'week'|'month'|'year', count?}; {value:'custom'|'this',…} of earlier versions is read too.
 *  between: {start,end} for dates, {from,to} for numbers. verification: is/is_not 'verified'|'expired'|'none'. {variable:'name'} is a variable of the running action.
 *  A condition whose value is still empty does not filter. */
export type Condition = { property?: string; operator: string; value?: unknown; filters?: Condition[]; part?: 'start' | 'end'; quantifier?: 'any' | 'every' | 'none'; group?: boolean };
export type Sort = { property: string; direction: 'asc' | 'desc' };
export type Grouping = {
  property: string; /** dates */ by?: 'relative' | 'day' | 'week' | 'month' | 'year' | /** text */ 'exact' | 'letter' | /** status */ 'option' | 'group';
  range?: { from: number; to: number; step: number };
  sort?: 'manual' | 'asc' | 'desc'; order?: string[]; hidden?: string[]; collapsed?: string[]; hideEmpty?: boolean; colorColumns?: boolean;
  calculation?: { property?: string; aggregation: Aggregation };
};
export type ChartSettings = {
  type: 'bar' | 'horizontal' | 'line' | 'donut' | 'number'; x?: Grouping; xSort?: 'manual' | 'x_asc' | 'x_desc' | 'y_asc' | 'y_desc'; omitZero?: boolean;
  y?: { property?: string; aggregation: Aggregation }; min?: number; max?: number; groupBy?: Grouping; stack?: 'stacked' | 'side' | 'percent'; cumulative?: boolean;
  palette?: string; colorByValue?: boolean; height?: 'small' | 'medium' | 'large' | 'extra_large'; grid?: 'none' | 'horizontal' | 'vertical' | 'both'; axisNames?: 'none' | 'x' | 'y' | 'both';
  labels?: boolean; donutLabels?: 'none' | 'value' | 'name' | 'both'; centerValue?: boolean; smooth?: boolean; gradient?: boolean; legend?: 'off' | 'bottom' | 'side';
  references?: { value: number; label?: string; color?: string; dashed?: boolean }[]; caption?: string; showTitle?: boolean;
};
export type ChartData = { points: { key: string; label: string; value: number | null; color?: string; series?: { key: string; label: string; value: number; color?: string }[]; filter: Condition }[]; series: { key: string; label: string; color?: string }[]; total: number | null; rows: number };
export type FormQuestion = { id: string; property: string; title?: string; description?: string; required?: boolean; long?: boolean; as?: 'list' | 'dropdown'; max?: number; showIf?: Condition };
export type FormSettings = { title?: string; description?: string; icon?: string; cover?: string; questions?: FormQuestion[]; submitLabel?: string; submitColor?: string; doneTitle?: string; doneText?: string; again?: boolean; closed?: boolean; anonymous?: boolean };
/** A widget shows a view of the dashboard's own `views` list by id. */
export type DashboardSettings = { widgets: { id: string; viewId: string; title?: string; width: 1 | 2 | 3 | 4; height?: number }[]; filter?: Condition };
export type ViewType = 'table' | 'board' | 'list' | 'gallery' | 'calendar' | 'timeline' | 'form' | 'chart' | 'feed' | 'map' | 'dashboard' | 'custom';
export type DatabaseView = {
  id: string; name: string; type: ViewType; icon?: string; /** what the tab shows; default both */ tab?: 'icon' | 'text' | 'both'; description?: string; /** hidden views are only shown inside a dashboard */ hidden?: boolean;
  /** The database whose rows and properties this view shows. Omitted: the database that holds the view. Linked databases and several sources use it. */
  sourceId?: string;
  filter?: Condition; /** ids of the filters shown as chips are their index in the top level `and` group */ quickFilters?: boolean;
  sorts?: Sort[]; group?: Grouping; subgroup?: Grouping; /** 0.3.23 name of group.property; both are read, `group` wins */ groupBy?: string;
  dateProperty?: string; endProperty?: string;
  visible?: string[]; order?: string[]; widths?: Record<string, number>; wrap?: boolean; wrapped?: Record<string, boolean>; frozen?: string; verticalLines?: boolean; rowNumbers?: boolean; rowHeight?: 'small' | 'medium' | 'large';
  colors?: { color: string; filter: Condition; property?: string }[]; calculations?: Record<string, Aggregation>;
  limit?: 10 | 25 | 50 | 100; openIn?: 'side' | 'center' | 'full'; showIcon?: boolean; hideTitle?: boolean;
  card?: { cover?: 'none' | 'page_cover' | 'content' | string; size?: 'small' | 'medium' | 'large'; fit?: boolean; layout?: 'list' | 'compact'; inline?: string[] };
  calendar?: { range?: 'month' | 'week'; weekends?: boolean }; timeline?: { zoom?: 'hours' | 'day' | 'week' | 'biweek' | 'month' | 'quarter' | 'year' | 'five_years'; table?: boolean; tableProperties?: string[]; dependencies?: boolean };
  chart?: ChartSettings; form?: FormSettings; dashboard?: DashboardSettings; map?: { property?: string; height?: number; zoom?: number };
  /** HTML and script of a custom view; it runs without network in a sandbox, gets the rows and may ask to edit them. */
  custom?: { code: string; height?: number; /** edits are applied without asking each time */ edits?: boolean };
  subitems?: { display?: 'nested' | 'parents' | 'flat'; scope?: 'parents' | 'all' | 'children'; column?: string }; defaultTemplate?: string; source?: unknown;
};
export type DatabaseRow = { id: string; pageId?: string; values: Record<string, unknown>; errors?: Record<string, string>; createdAt?: string; createdBy?: string; editedAt?: string; editedBy?: string; /** computed: page picture and icon for cards */ page?: Pick<PagePresentation, 'cover' | 'icon' | 'iconText' | 'coverPosition'> & { preview?: string }; /** computed when sub-items are on */ children?: number };
/** A page template: values may hold {me:true}, {now:true} and {relative:'today'}, texts @today, @now and @me; they are filled in when a page is made. `pageId` is a hidden page (presentation.template) with the content, icon and cover. */
export type DatabaseTemplate = { id: string; pageId: string; name: string; title?: string; values: Record<string, unknown>; repeat?: Repeat };
/** weekdays: 1 Monday … 7 Sunday. Days of a week or month outside its length fall on the last day. `last` is set by the store. */
export type Repeat = { every: number; unit: 'day' | 'week' | 'month' | 'year'; weekdays?: number[]; monthDay?: number; start: string; time: string; end?: string; timeZone?: string; paused?: boolean; last?: string };
export type Automation = {
  id: string; name: string; enabled: boolean; viewId?: string; match: 'any' | 'all'; error?: string; lastRun?: string;
  triggers: ({ type: 'page_added' } | { type: 'property_edited'; property?: string } | { type: 'property_value'; condition: Condition } | { type: 'schedule'; repeat: Repeat })[];
  actions: DatabaseAction[];
};
/** Texts of actions (message, title, url, to, subject) may hold {{name}}: it is replaced by the binding values.name. Without a binding, {{name}} is a variable or a property of the trigger page.
 *  Where an action takes a value from. `formula` may use the names triggerPage, thisPage, targetPage (the page being edited) and me, the trigger row's properties, today(), now() and earlier variables. `add` and `remove` change single entries of a list (or add to a number) and take their value from value, property, expression or variable `name`. */
export type Binding = { kind: 'property' | 'now' | 'today' | 'me' | 'value' | 'formula' | 'variable' | 'add' | 'remove' | 'clear'; property?: string; value?: unknown; expression?: string; name?: string };
/** Buttons (database property and page button) and automations share these. */
export type DatabaseAction =
  | { type: 'add_row'; databaseId?: string; templateId?: string; values: Record<string, Binding>; /** variable that receives the new page */ as?: string }
  | { type: 'edit_row'; values: Record<string, Binding>; databaseId?: string }
  | { type: 'edit_pages'; databaseId: string; filter?: Condition; /** pages held by a variable instead of a filter */ variable?: string; values: Record<string, Binding> }
  | { type: 'archive_pages'; /** omitted: the trigger page */ databaseId?: string; filter?: Condition; variable?: string; values: Record<string, Binding> }
  | { type: 'define'; name: string; expression: string; values: Record<string, Binding> }
  | { type: 'notify'; message: string; values: Record<string, Binding> }
  | { type: 'webhook'; url: string; headers?: { name: string; value: string }[]; properties?: string[]; values: Record<string, Binding> }
  | { type: 'mail'; to: string; cc?: string; bcc?: string; subject?: string; message?: string; /** send through the own mail server (Settings → Connections) instead of opening a draft */ send?: boolean; senderName?: string; replyTo?: string; values: Record<string, Binding> }
  | { type: 'slack'; message: string; /** omitted: the channel of the Slack connection */ channel?: string; values: Record<string, Binding> }
  | { type: 'open'; pageId?: string; variable?: string; url?: string; values: Record<string, Binding> }
  | { type: 'confirm'; message: string; confirmLabel?: string; cancelLabel?: string; values: Record<string, Binding> }
  | { type: 'insert_blocks'; position: 'above' | 'below' | 'top' | 'bottom'; content: import('@tiptap/core').JSONContent[]; values: Record<string, Binding> }
  | { type: 'confetti'; values: Record<string, Binding> };
/** What the interface still has to do after a button ran, in order. */
export type ActionEffect = { type: 'open'; pageId?: string; url?: string } | { type: 'notify'; message: string } | { type: 'confetti' } | { type: 'insert_blocks'; position: 'above' | 'below' | 'top' | 'bottom'; content: import('@tiptap/core').JSONContent[] } | { type: 'mail'; url: string };
/** Host event 'notes-effects': effects of automations and schedules, for the interface. Webhooks are sent by the host and never reach the interface. */
export type NotesEffects = { databaseId?: string; automation?: string; effects: ActionEffect[] };
export type RowLayout = { pinned?: string[]; groups?: { id: string; name: string; properties: string[] }[]; panel?: string[]; modules?: { property: string }[]; tabs?: { id: string; name: string; /** omitted: the page content */ databaseId?: string; viewId?: string }[]; icons?: boolean; backlinks?: 'always' | 'popover' | 'off'; comments?: 'always' | 'popover' | 'off'; wide?: boolean };
export type NotesDatabase = {
  id: string; revision: string; properties: Property[]; views: DatabaseView[]; rows: DatabaseRow[]; source?: unknown;
  description?: string; locked?: boolean; nextUniqueId?: number; /** their values stay in the store: DatabasePatch.restoreProperty / purgeProperty */ deletedProperties?: { property: Property; deletedAt: string }[];
  /** shows other databases only: has no rows of its own */ linked?: boolean;
  templates?: DatabaseTemplate[]; defaultTemplate?: string; automations?: Automation[]; layout?: RowLayout;
  /** ids of the two self relations; dependencies likewise */
  subitems?: { parent: string; children: string }; dependencies?: { blockedBy: string; blocking: string; shift?: 'overlap' | 'keep' | 'none'; avoidWeekends?: boolean; /** default: the first date property */ dateProperty?: string };
  sprints?: { databaseId: string; /** relation to the sprint, in this database */ property: string; weeks: number; startDay: number; unfinished: 'next' | 'backlog' | 'stay'; automatic?: boolean };
};
/** A grouped view returns the first `limit` rows of every visible, not collapsed group (offset counts inside the group); ask for one with `group` (and `subgroup`). `limit` defaults to the load limit of the view, else 100 (grouped: 50), at most 1000. */
export type DatabasePageRequest = { id: string; viewId?: string; search?: string; offset?: number; limit?: number; metadataOnly?: boolean; month?: string; /** calendar and timeline window, wins over month: first day, and the day after the last */ from?: string; to?: string; /** page that shows the view, for {thisPage:true} */ pageId?: string; /** unsaved view changes to preview */ view?: Partial<DatabaseView>; /** only this group, for loading more of one column */ group?: string; subgroup?: string; /** rows below this parent row */ parentRow?: string; /** only the archived rows instead of the others */ archived?: boolean };
export type GroupSummary = { key: string; label: string; color?: string; count: number; calculation?: unknown; /** column calculations of this group */ calculations?: Record<string, unknown>; hidden?: boolean; /** loaded rows of this group (or subgroup) in order; empty for hidden and collapsed groups until asked for with `group` */ rowIds?: string[]; subgroups?: GroupSummary[] };
/** `database` describes the source of the active view, `container` the opened database when it differs. Row order follows the groups. */
export type DatabasePageResult = { database: NotesDatabase; container?: Pick<NotesDatabase, 'id' | 'revision' | 'views' | 'description' | 'locked'>; sources?: { id: string; label: string }[]; rows: DatabaseRow[]; related: NotesDatabase[]; dependencies?: string[]; total: number; offset: number; viewId?: string; earliestDate?: string; queryError?: string; neighbors?: Record<string, { before?: string; after?: string }>;
  /** over all rows of the view, not only the loaded ones */
  groups?: GroupSummary[]; rowGroups?: Record<string, { group: string; subgroup?: string }[]>; calculations?: Record<string, unknown>; chart?: ChartData; result?: Record<string, 'text' | 'number' | 'date' | 'checkbox' | 'person' | 'page' | 'list'> };
/** Percentages are fractions (0.25), date_range is a number of days: formatCalculation(aggregation, value, property) in host/notes/database-values.mjs shows them. */
export type DatabasePatch = { id: string; revision: string; /** answer with `undo`: the change and what automations did after it */ journal?: boolean; /** false: undo or redo, which starts no automation */ automations?: false; properties?: Property[]; views?: DatabaseView[]; rows?: { id: string; values: Record<string, unknown> }[]; deleteRows?: string[]; copyProperty?: { from: string; to: string }; reorder?: { id: string; beforeId?: string; afterId?: string };
  renameOption?: { property: string; from: string; to: string }; restoreProperty?: string; purgeProperty?: string;
  metadata?: Partial<Pick<NotesDatabase, 'description' | 'locked' | 'linked' | 'templates' | 'defaultTemplate' | 'automations' | 'layout' | 'subitems' | 'dependencies' | 'sprints'>> };
/** templateId: a DatabaseTemplate id, a page id to copy, 'none' for a blank page; omitted: the default template of the view or database. */
export type DatabasePageAction = { id: string; revision?: string; action: 'add' | 'duplicate' | 'remove' | 'move' | 'run'; rowId?: string; label?: string; values?: Record<string, unknown>; templateId?: string; targetId?: string; propertyId?: string; viewId?: string; group?: string; subgroup?: string; pageId?: string; /** the database that holds the view `viewId`, when it is not `id` */ containerId?: string; /** unsaved view changes, so that a new row matches what is shown */ view?: Partial<DatabaseView>; /** adds a sub-item below this row */ parentRow?: string; /** place of the new row */ beforeId?: string; afterId?: string; /** answers given to `confirm` actions */ confirmed?: boolean; /** with action add: many rows in one write, such as lines pasted from a spreadsheet */ rows?: { label?: string; values?: Record<string, unknown> }[] };
/** Row changes of one step, with what automations did after it: values before and after, rows added and removed. */
export type DatabaseChange = { edits: { id: string; rowId: string; before: Record<string, unknown>; after: Record<string, unknown> }[]; added: { id: string; rowIds: string[] }[]; removed: { id: string; rowIds: string[] }[] };
export type DatabasePageActionResult = { revision: string; rowId?: string; pageId?: string; /** the rows made from `rows` */ rowIds?: string[]; /** after a button: its row changes, to undo and redo them as one step */ undo?: DatabaseChange; effects?: ActionEffect[]; /** nothing ran yet: ask, then repeat with confirmed */ confirm?: { message: string; confirmLabel?: string; cancelLabel?: string } };
