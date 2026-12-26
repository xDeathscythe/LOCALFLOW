import { blockTones } from '~/src/components/notes/block-appearance';

/** The blocks a phone can add, named as on the desktop. `turn` marks the ones another block can become. */
export const blocks = [
  { kind: 'paragraph', label: 'Text', turn: true }, { kind: 'h1', label: 'Heading 1', turn: true }, { kind: 'h2', label: 'Heading 2', turn: true }, { kind: 'h3', label: 'Heading 3', turn: true },
  { kind: 'bulletList', label: 'Bullet list', turn: true }, { kind: 'orderedList', label: 'Numbered list', turn: true }, { kind: 'taskList', label: 'To-do list', turn: true }, { kind: 'details', label: 'Toggle list', turn: true },
  { kind: 'image', label: 'Image' }, { kind: 'blockquote', label: 'Quote', turn: true }, { kind: 'callout', label: 'Callout', turn: true }, { kind: 'codeBlock', label: 'Code', turn: true },
  { kind: 'table', label: 'Table' }, { kind: 'horizontalRule', label: 'Divider' }, { kind: 'blockMath', label: 'Equation' },
] as const satisfies { kind: string; label: string; turn?: boolean }[];
export type BlockKind = (typeof blocks)[number]['kind'];

/** Blocks whose own name contains what was typed. */
export const findBlocks = (query: string) => { const needle = query.toLocaleLowerCase().trim(); return blocks.filter(block => block.label.toLocaleLowerCase().includes(needle)); };

export const tones = blockTones;
/** The desktop's block fills, with the strength the phone shows them in the menu. */
export const toneColor: Record<string, string> = { default: 'transparent', gray: '#969696', brown: '#b28765', orange: '#db9453', yellow: '#d8bd65', green: '#70af8b', blue: '#76aadd', purple: '#ad89d3', pink: '#d988b1', red: '#dd7878' };
