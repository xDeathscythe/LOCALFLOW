import { Extension, type JSONContent, type MarkdownToken } from '@tiptap/core';

// Blocks that Markdown does not know are written as one HTML element around readable Markdown:
//   <aside data-type="callout" data-attrs='{"icon":"💡"}'>
//
//   Text with **styles**
//
//   </aside>
// Reading matches the element with its own closing tag, so any blocks can be nested.
type Box = { node: string; tag?: string; atom?: boolean; attributes?: string[]; read?: (element: Record<string, string>) => Record<string, unknown>; /** makes the node from the parsed blocks */ build?: (attrs: Record<string, unknown>, content: JSONContent[]) => JSONContent };
const boxes = new Map<string, Box>();
export const registerBox = (type: string, box: Box) => { boxes.set(type, box); };
// A future block in a Markdown-only page must not be parsed as ordinary HTML and then overwritten.
export const hasUnknownBox = (markdown: string) => Array.from(markdown.matchAll(/^<\w+ data-type="([\w-]+)"/gm)).some(match => !boxes.has(match[1]));
const encode = (text: string) => text.replaceAll('&', '&amp;').replaceAll("'", '&#39;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const decode = (text: string) => text.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
/** Attributes that differ from their defaults are kept in data-attrs. */
export function writeBox(type: string, attrs: Record<string, unknown> | undefined, inner: string, head = '') {
  const { tag = 'div', attributes = [], atom } = boxes.get(type)!;
  const kept = Object.fromEntries(attributes.map(name => [name, attrs?.[name]]).filter(([, value]) => value !== null && value !== undefined && value !== '' && value !== 'default' && value !== false));
  const data = Object.keys(kept).length ? ` data-attrs='${encode(JSON.stringify(kept))}'` : '';
  // An atom stays on its lines without blank ones, so other Markdown programs show the text inside.
  return atom ? `<${tag} data-type="${type}"${data}>\n${inner ? inner + '\n' : ''}</${tag}>` : `<${tag} data-type="${type}"${data}>\n${head}\n${inner}\n\n</${tag}>`;
}
const opening = /^<(\w+) data-type="([\w-]+)"((?:\s+[\w-]+(?:="[^"]*"|='[^']*')?)*)\s*>/;

function readBox(source: string) {
  const start = opening.exec(source), box = start && boxes.get(start[2]); if (!start || !box) return undefined;
  const open = new RegExp(`<${start[1]}(?=[\\s>])`, 'g'), close = new RegExp(`</${start[1]}>`, 'g');
  let depth = 0, at = 0, fence = '';
  // Tags inside code fences are text.
  for (const line of source.split('\n')) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) { if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length)) fence = ''; }
    else if (mark) fence = mark;
    else {
      depth += (line.match(open) || []).length;
      for (const match of line.matchAll(close)) if (--depth === 0) { const end = at + match.index; return { start, box, raw: source.slice(0, end + match[0].length), inner: source.slice(start[0].length, end) }; }
    }
    at += line.length + 1;
  }
  return undefined;
}
export const NoteBoxes = Extension.create({
  name: 'noteBox',
  markdownTokenizer: {
    name: 'noteBox', level: 'block', start: (source: string) => { const at = source.search(/^<\w+ data-type="/m); return at; },
    tokenize: (source, _tokens, lexer) => {
      const found = readBox(source); if (!found) return undefined;
      const attributes = Object.fromEntries([...found.start[3].matchAll(/([\w-]+)(?:="([^"]*)"|='([^']*)')?/g)].map(match => [match[1], decode(match[2] ?? match[3] ?? '')]));
      return { type: 'noteBox', raw: found.raw, box: found.start[2], attributes, tokens: found.box.atom ? [] : lexer.blockTokens(found.inner.replace(/^\s*<summary>([\s\S]*?)<\/summary>\s*/, (_whole, title: string) => `${title}\n\n`).replace(/^\s*\n/, '').replace(/\s+$/, '')) };
    },
  },
  parseMarkdown: (token: MarkdownToken, helpers) => {
    const box = boxes.get(token.box as string); if (!box) return [];
    const element = token.attributes as Record<string, string>; let attrs: Record<string, unknown> = {};
    try { const kept = JSON.parse(element['data-attrs'] || '{}'); for (const name of box.attributes || []) if (Object.hasOwn(kept, name)) attrs[name] = kept[name]; } catch { /* Damaged attributes: the text still counts. */ }
    attrs = { ...box.read?.(element), ...attrs };
    if (box.atom) return helpers.createNode(box.node, attrs);
    const content = (helpers.parseBlockChildren || helpers.parseChildren)(token.tokens || []) as JSONContent[];
    if (box.build) return box.build(attrs, content);
    return helpers.createNode(box.node, attrs, content.length ? content : [{ type: 'paragraph' }]);
  },
});
