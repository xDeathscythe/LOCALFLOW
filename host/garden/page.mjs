import { clip } from './text.mjs';

// The owner's words must not turn into headings, lists or emphasis by accident.
const literal = text => text.replace(/[\\`*_[\]<>#|~]/g, '\\$&').replace(/^(\s*)([-+]|\d+[.)])(?=\s)/gm, (_, space, mark) => `${space}${mark.slice(0, -1)}\\${mark.at(-1)}`).split(/\s*\n\s*/).join('\n\n');
export const address = url => url.replaceAll('(', '%28').replaceAll(')', '%29').replaceAll(' ', '%20');

function paragraph(thought) {
  const text = thought.text === thought.link ? '' : literal(thought.text.trim());
  return [
    thought.image && `![${literal(clip(thought.text, 80))}](${address(thought.image)})`,
    thought.kind === 'leaf' ? text.replace(/^/gm, '> ') : text,
    thought.link && `[${literal(thought.link)}](${address(thought.link)})`,
    thought.source && `[${literal(thought.source.label)}](localflow-note://${thought.source.noteId})`,
  ].filter(Boolean).join('\n\n');
}

/** A structured page straight from the groups, for when no model is connected. */
export function plainPage(groups) {
  return groups.map(({ name, thoughts }) => {
    const [first, ...rest] = thoughts, lead = !name && rest.length && first.kind === 'thought' && !first.image && !first.link && first.text.length <= 80 && !first.text.includes('\n');
    const heading = name || (lead ? first.text : '');
    return [heading && `## ${literal(heading)}`, ...(lead ? rest : thoughts).map(paragraph)].filter(Boolean).join('\n\n');
  }).map((section, at) => at && !section.startsWith('## ') ? `---\n\n${section}` : section).join('\n\n');
}

/** Removes a repeated title and every picture that is not from the garden: a made-up address could leak text when the page opens. */
export function tidyPage({ title, content }, images) {
  const [first, ...rest] = content.trim().split('\n'), body = first.replace(/^#+\s*/, '').trim() === title.trim() ? rest.join('\n') : content;
  return body.replace(/!\[([^\]]*)\](?:\(\s*<?([^)\s>]*)[^)]*\)|\[[^\]]*\])?/g, (whole, alt, url) => images.includes(url) ? whole : alt).replace(/<\/?(?:img|picture|source|video|audio|iframe|object|embed|svg|image|link|style|script)\b[^>]*>/gi, '').trim();
}
