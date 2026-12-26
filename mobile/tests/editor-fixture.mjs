// One page with every block, mark and attribute the desktop editor knows. The test fails when the desktop learns a new one.
const text = (value, ...marks) => ({ type: 'text', text: value, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content: content.map(item => typeof item === 'string' ? text(item) : item) } : {}) });
const cell = (type, value, attrs) => ({ type, ...(attrs ? { attrs } : {}), content: [p(value)] });
const comment = { id: 'comment-1', text: 'Is this still true?', createdAt: '2026-12-20T10:00:00.000Z', resolved: false };

export const everything = { type: 'doc', content: [
  { type: 'heading', attrs: { level: 1, textAlign: 'center', tone: 'blue', textTone: 'purple', blockId: 'heading-1' }, content: [text('Све на једној страни')] },
  ...[2, 3, 4, 5, 6].map(level => ({ type: 'heading', attrs: { level }, content: [text(`Heading ${level}`)] })),
  { ...p('Plain, ', text('bold', { type: 'bold' }), ' ', text('italic', { type: 'italic' }), ' ', text('underline', { type: 'underline' }), ' ', text('strike', { type: 'strike' }), ' ', text('code()', { type: 'code' }), ' ',
    text('both', { type: 'bold' }, { type: 'italic' }), ' ', text('site', { type: 'link', attrs: { href: 'https://example.com/a?b=c', title: 'Example' } }), ' ', text('page', { type: 'link', attrs: { href: 'localflow-note://trip-0001#block-abc' } }), ' ',
    text('styled', { type: 'textStyle', attrs: { color: '#b45309', backgroundColor: '#fef3c7', fontFamily: 'Georgia', fontSize: '20px', lineHeight: '1.8' } }), { type: 'hardBreak' }, 'second line ',
    { type: 'pageIcon', attrs: { src: 'localflow-asset://icons/leaf.png', alt: '🌿' } }, ' ', { type: 'inlineMath', attrs: { latex: 'e^{i\\pi}+1=0' } }), attrs: { textAlign: 'right', tone: 'gray', blockId: 'text-1', comments: [comment] } },
  p('日本語の段落。句読点「」も含む。'), p('فقرة عربية قصيرة مع 123 رقما.'), p(),
  { type: 'bulletList', attrs: { listStyle: 'square', tone: 'green' }, content: [
    { type: 'listItem', attrs: { tone: 'yellow', blockId: 'item-1' }, content: [p('One'), { type: 'bulletList', content: [{ type: 'listItem', content: [p('Nested'), { type: 'orderedList', attrs: { start: 3, type: 'a', listStyle: 'lower-alpha' }, content: [{ type: 'listItem', content: [p('Deep')] }] }] }] }] },
    { type: 'listItem', content: [p('Two'), { type: 'codeBlock', attrs: { language: 'js' }, content: [text('const a = `b`;')] }] },
  ] },
  { type: 'orderedList', attrs: { start: 4 }, content: [{ type: 'listItem', content: [p('Four')] }, { type: 'listItem', content: [p('Five')] }] },
  { type: 'taskList', attrs: { blockId: 'tasks-1' }, content: [
    { type: 'taskItem', attrs: { checked: true, tone: 'pink' }, content: [p('Done'), { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [p('Not done')] }] }] },
    { type: 'taskItem', attrs: { checked: false, comments: [{ ...comment, resolved: true }] }, content: [p()] },
  ] },
  { type: 'blockquote', attrs: { tone: 'purple', size: 'large' }, content: [p('A quote'), { type: 'blockquote', content: [p('inside a quote')] }] },
  { type: 'codeBlock', attrs: { language: 'rust', caption: 'Rust example', lineNumbers: true, wrap: true, view: 'code', tone: 'brown', blockId: 'code-1' }, content: [text('fn main() {\n    println!("<b>&amp;</b>");\n}\n')] },
  { type: 'codeBlock' },
  { type: 'details', attrs: { open: true, tone: 'orange', blockId: 'toggle-1' }, content: [{ type: 'detailsSummary', attrs: { level: 2 }, content: [text('Open toggle')] }, { type: 'detailsContent', content: [p('Inside'), { type: 'details', attrs: { open: false }, content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [p('Hidden')] }] }] }] },
  { type: 'callout', attrs: { tone: 'red', icon: '💡', blockId: 'callout-1' }, content: [p({ type: 'pageIcon', attrs: { src: 'https://example.com/i.png', alt: '💡' } }), p('Careful'), { type: 'bulletList', content: [{ type: 'listItem', content: [p('in a callout')] }] }] },
  { type: 'columns', attrs: { blockId: 'columns-1', spreadLeft: .25, spreadRight: 1 }, content: [{ type: 'column', attrs: { width: 30, tone: 'gray' }, content: [p('Left')] }, { type: 'column', attrs: { width: 70 }, content: [p('Right'), { type: 'image', attrs: { src: 'localflow-asset://a/b.png' } }] }] },
  { type: 'image', attrs: { src: 'localflow-asset://photos/%D0%B2%D1%80%D1%82.png', alt: 'Врт', title: 'Garden', caption: 'Garden', align: 'left', link: 'https://example.com', mask: 'arch', crop: { x: 0, y: .1, width: 1, height: .7 }, width: 640, height: 480, blockId: 'image-1', comments: [comment] } },
  { type: 'image', attrs: { src: 'https://example.com/picture.jpg' } },
  { type: 'table', attrs: { blockId: 'table-1' }, content: [
    { type: 'tableRow', content: [cell('tableHeader', 'Night', { colwidth: [120], align: 'left' }), cell('tableHeader', 'Where', { colspan: 1, rowspan: 1 }), cell('tableHeader', 'Price', { align: 'right' })] },
    { type: 'tableRow', content: [cell('tableCell', '1', { align: 'center' }), cell('tableCell', 'Žabljak | north', { colspan: 2, rowspan: 1, colwidth: [80, 90] })] },
  ] },
  { type: 'blockMath', attrs: { latex: '\\int_0^1 x^2\\,dx = \\frac{1}{3}', blockId: 'math-1' } },
  { type: 'attachment', attrs: { href: 'localflow-asset://files/offer.pdf', title: 'Offer [final].pdf', kind: 'pdf', size: 1024, width: 320, height: 128, align: 'center', caption: 'Offer' } },
  { type: 'databaseEmbed', attrs: { id: 'tasks-0001', label: 'Задаци' } },
  { type: 'syncedBlock', attrs: { sourceId: 'home-0002', blockId: 'synced-1' } },
  { type: 'syncedBlock', attrs: { sourceId: 'home-0003' }, content: [p('Synced words')] },
  { type: 'tableOfContents' }, { type: 'breadcrumb' }, { type: 'pageLink', attrs: { id: 'trip-0001', label: 'Trip' } },
  { type: 'tabs', content: ['Summary', 'Plan'].map(title => ({ type: 'tab', attrs: { title, icon: '⭐' }, content: [p(title)] })) },
  { type: 'buttonBlock', attrs: { label: 'Add', icon: '➕', color: 'blue', actions: [{ type: 'open', pageId: 'trip-0001' }], fresh: false } },
  { type: 'aiBlock', attrs: { prompt: 'Summarize', at: '2026-12-25' }, content: [p('Summary')] },
  { type: 'meetingBlock', attrs: { meetingId: 'meeting-1' }, content: [p('Minutes')] },
  { type: 'bookmark', attrs: { url: 'https://example.com', title: 'Website', description: 'Description', site: 'Site', image: 'poster', icon: 'icon', caption: 'Web', align: 'right', width: 300 } },
  { type: 'embed', attrs: { url: 'https://example.com', caption: 'Embed', align: 'left', width: 300, height: 200 } },
  { type: 'htmlBlock', attrs: { src: 'localflow-asset://a/page.html', caption: 'Demo', align: 'left', width: 300, height: 200 } },
  p(...[{ kind: 'page', id: 'trip-0001', label: 'Trip' }, { kind: 'date', value: { start: '2026-12-26T10:00', reminder: { minutesBefore: 30 }, format: 'ymd' } },
    { kind: 'person', label: 'Ava' }, { kind: 'date', template: 'today' }, { kind: 'agent', id: 'a1', label: 'Helper' },
    { kind: 'link', url: 'https://example.com', label: 'Web', icon: '🌎' }].map(attrs => ({ type: 'mention', attrs }))),
  p(text('thread', { type: 'comment', attrs: { thread: 'thread-1' } }), ...['insertion', 'deletion'].map(type => text(type, { type, attrs: { id: type, by: 'Author', at: '2026-12-25' } }))),
  { type: 'horizontalRule' }, p('The end.'),
] };

export const markdown = `Intro with **bold**, *italic*, \`code\` and [a page](localflow-note://trip-0001).

## Tasks

- [x] Done
- [ ] Not done

1. One
2. Two
   - nested

> Quote

| A | B |
| --- | ---: |
| 1 | 2 |

\`\`\`js
const a = 1;
\`\`\`

$$
x^2
$$

---

<aside data-type="callout">

Note

</aside>

![alt](localflow-asset://a/b.png)
`;

/** Every node, mark and attribute name used in a document. */
export function vocabulary(document) {
  const found = new Set(), visit = node => { found.add(node.type); for (const [name, value] of Object.entries(node.attrs ?? {})) if (value !== undefined) found.add(`${node.type}.${name}`); (node.marks ?? []).forEach(visit); (node.content ?? []).forEach(visit); };
  visit(document); return found;
}
