import { Extension } from '@tiptap/core';

export const blockTones = ['default', 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
const types = ['paragraph', 'heading', 'blockquote', 'callout', 'column', 'details', 'codeBlock', 'listItem', 'taskItem', 'bulletList', 'orderedList', 'taskList', 'tableCell', 'tableHeader', 'tableOfContents'];
/** Background (tone) and text color (textTone) of a whole block or table cell. */
export const BlockAppearance = Extension.create({
  name: 'blockAppearance',
  addGlobalAttributes: () => [{
    types,
    attributes: {
      tone: {
        default: 'default',
        parseHTML: element => { const tone = element.getAttribute('data-block-tone'); return blockTones.find(value => value === tone || element.classList.contains(`highlight-${value}_background`) || element.classList.contains(`block-color-${value}_background`)) || 'default'; },
        renderHTML: attrs => blockTones.includes(attrs.tone) && attrs.tone !== 'default' ? { 'data-block-tone': attrs.tone } : {},
      },
      textTone: {
        default: null,
        parseHTML: element => { const tone = element.getAttribute('data-text-tone'); return blockTones.find(value => value !== 'default' && (value === tone || element.classList.contains(`block-color-${value}`))) || null; },
        renderHTML: attrs => blockTones.includes(attrs.textTone) && attrs.textTone !== 'default' ? { 'data-text-tone': attrs.textTone } : {},
      },
    },
  }],
});
