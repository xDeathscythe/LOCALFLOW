import type { DatabaseProperty, DatabaseRow, DatabaseView } from '../types';

export type SampleDatabase = { id: string; revision: string; templates?: { id: string; name: string }[]; properties: DatabaseProperty[]; views: DatabaseView[]; rows: DatabaseRow[] };
const day = (offset: number): string => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const people = ['Aleksandar', 'Mila', 'Ana', 'Haruto', 'Layla'].map(name => ({ name }));
const tasks: [string, string, string, number | null, number | null, boolean, number, string[]][] = [
  ['Test the link on the train', 'In progress', 'High', 0, null, false, 3, ['Phone']],
  ['Write the pairing help page', 'In progress', 'Medium', 1, null, false, 2, ['Writing']],
  ['Ask Ana for the logo files', 'Not started', 'High', 2, null, false, 1, ['Client']],
  ['Pregledati prevod', 'Not started', 'Low', 4, null, false, 2, ['Writing', 'Client']],
  ['Recording list, empty state', 'Not started', 'Medium', 5, 8, false, 4, ['Phone', 'Design']],
  ['Проверити ћирилицу у претрази', 'In review', 'Medium', -1, null, false, 1, ['Search']],
  ['日本語の検索を確認する', 'In review', 'Low', -1, null, false, 1, ['Search']],
  ['Battery use during a long recording', 'Not started', 'High', 9, 12, false, 5, ['Phone']],
  ['Send the second offer', 'Done', 'High', -3, null, true, 2, ['Client']],
  ['Renew the certificate', 'Done', 'Low', -12, null, true, 1, []],
  ['Microphone permission text', 'Done', 'Medium', -6, null, true, 1, ['Phone', 'Writing']],
  ['Colours for the night theme', 'Done', 'Medium', -20, -15, true, 6, ['Design']],
  ['Page order after a move', 'Blocked', 'High', 3, null, false, 3, ['Phone']],
  ['Invoice for December', 'Not started', 'High', 7, null, false, 1, ['Client']],
];
const books: [string, string, string, number, number | null, boolean][] = [
  ['The Order of Time', 'Carlo Rovelli', 'Reading', 0, 224, true],
  ['Проклета авлија', 'Иво Андрић', 'Finished', 5, 144, false],
  ['陰翳礼讃', '谷崎潤一郎', 'Reading', 0, 96, true],
  ['موسم الهجرة إلى الشمال', 'الطيب صالح', 'Wanted', 0, 169, false],
  ['A Pattern Language', 'Christopher Alexander', 'Wanted', 0, 1171, true],
  ['Na Drini ćuprija', 'Ivo Andrić', 'Finished', 5, 318, false],
  ['The Craftsman', 'Richard Sennett', 'Finished', 4, 336, false],
];

export const sampleDatabases = (): SampleDatabase[] => [
  {
    id: 'tasks-0001', revision: '1', templates: [{ id: 'review', name: 'Weekly review' }],
    properties: [
      { id: 'title', name: 'Task', type: 'title' },
      { id: 'status', name: 'Status', type: 'status', options: [{ name: 'Not started', color: 'gray' }, { name: 'In progress', color: 'blue' }, { name: 'In review', color: 'yellow' }, { name: 'Blocked', color: 'red' }, { name: 'Done', color: 'green' }] },
      { id: 'priority', name: 'Priority', type: 'select', options: [{ name: 'High', color: 'red' }, { name: 'Medium', color: 'orange' }, { name: 'Low', color: 'gray' }] },
      { id: 'due', name: 'Due', type: 'date' },
      { id: 'done', name: 'Finished', type: 'checkbox' },
      { id: 'hours', name: 'Hours', type: 'number' },
      { id: 'tags', name: 'Tags', type: 'multi_select', options: [{ name: 'Phone', color: 'purple' }, { name: 'Writing', color: 'brown' }, { name: 'Client', color: 'pink' }, { name: 'Design', color: 'blue' }, { name: 'Search', color: 'green' }] },
      { id: 'who', name: 'Person', type: 'person' },
      { id: 'link', name: 'Link', type: 'url' },
    ],
    views: [
      { id: 'tasks-all', name: 'All tasks', type: 'table', sorts: [{ property: 'due', direction: 'asc' }], colors: [] },
      { id: 'tasks-board', name: 'Board', type: 'board', groupBy: 'status', sorts: [], colors: [] },
      { id: 'tasks-calendar', name: 'Calendar', type: 'calendar', dateProperty: 'due', sorts: [], colors: [] },
      { id: 'tasks-open', name: 'Open', type: 'list', filter: { property: 'done', operator: 'is', value: false }, sorts: [], colors: [] },
    ],
    rows: tasks.map(([title, status, priority, start, end, done, hours, tags], i) => ({
      id: `task-${String(i + 1).padStart(4, '0')}`, pageId: `task-${String(i + 1).padStart(4, '0')}`,
      values: { title, status, priority, due: start === null ? null : { start: day(start), end: end === null ? null : day(end) }, done, hours, tags, who: [people[i % people.length]], link: i % 5 ? '' : 'https://example.com/task' },
    })),
  },
  {
    id: 'work-0010', revision: '1',
    properties: [
      { id: 'title', name: 'Book', type: 'title' }, { id: 'author', name: 'Author', type: 'text' },
      { id: 'status', name: 'Status', type: 'select', options: [{ name: 'Wanted', color: 'gray' }, { name: 'Reading', color: 'blue' }, { name: 'Finished', color: 'green' }] },
      { id: 'rating', name: 'Rating', type: 'number' }, { id: 'pages', name: 'Pages', type: 'number' }, { id: 'owned', name: 'On the shelf', type: 'checkbox' },
    ],
    views: [
      { id: 'books-gallery', name: 'Shelf', type: 'gallery', sorts: [], colors: [] },
      { id: 'books-table', name: 'Table', type: 'table', sorts: [{ property: 'title', direction: 'asc' }], colors: [] },
      { id: 'books-status', name: 'By status', type: 'board', groupBy: 'status', sorts: [], colors: [] },
    ],
    rows: books.map(([title, author, status, rating, pages, owned], i) => ({ id: `book-${String(i + 1).padStart(4, '0')}`, pageId: `book-${String(i + 1).padStart(4, '0')}`, values: { title, author, status, rating: rating || null, pages, owned } })),
  },
];
