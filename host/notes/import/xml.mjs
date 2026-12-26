// Small reader for the XML inside docx, xlsx, ods, epub, enex and opml: nodes are { name, attrs, children, text }.
const entity = value => value.replace(/&(#x?[\da-f]+|\w+);/gi, (full, name) => name[0] === '#' ? String.fromCodePoint(name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[name] ?? full);
export function parseXml(source) {
  const root = { name: '', attrs: {}, children: [] }, stack = [root], pattern = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/)?>|([^<]+)/g;
  for (const match of source.matchAll(pattern)) {
    const top = stack.at(-1);
    if (match[1] !== undefined) top.children.push({ text: match[1] });
    else if (match[6] !== undefined) top.children.push({ text: entity(match[6]) });
    else if (match[2]) { if (stack.length > 1) stack.pop(); }
    else if (match[3]) {
      if (stack.length > 2000) throw new Error('This document is nested too deeply.');
      const node = { name: match[3], attrs: Object.fromEntries([...match[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name, a, b]) => [name, entity(a ?? b)])), children: [] };
      top.children.push(node); if (!match[5]) stack.push(node);
    }
  }
  return root;
}
export const child = (node, name) => node?.children?.find(item => item.name === name);
export const children = (node, name) => node?.children?.filter(item => item.name === name) || [];
export const find = (node, name) => { for (const item of node?.children || []) { if (item.name === name) return item; const inner = find(item, name); if (inner) return inner; } return undefined; };
export const findAll = (node, name, result = []) => { for (const item of node?.children || []) { if (item.name === name) result.push(item); findAll(item, name, result); } return result; };
export const textOf = node => node?.text ?? (node?.children || []).map(textOf).join('');
