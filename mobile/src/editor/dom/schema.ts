import { Extension, type Node, type NodeViewRenderer } from '@tiptap/core';
import { noteSchema } from '~/src/components/notes/note-schema';

// A list or quote takes its side from its own words. The attribute is drawn, never saved: the desktop has no such attribute.
const Direction = Extension.create({
  name: 'direction',
  onBeforeCreate() {
    for (const name of ['bulletList', 'orderedList', 'taskList', 'blockquote', 'callout']) {
      const { spec } = this.editor.schema.nodes[name], draw = spec.toDOM!;
      spec.toDOM = node => { const [tag, attributes, ...rest] = draw(node) as [string, object, ...unknown[]]; return [tag, { ...attributes, dir: 'auto' }, ...rest] as ReturnType<typeof draw>; };
    }
  },
});

export type Views = Record<string, NodeViewRenderer>;
/** The desktop's blocks and marks, drawn with phone views. Names, attributes and Markdown stay the desktop's. */
export const phoneSchema = (views: Views = {}, editMath?: (latex: string, pos: number) => void) => [
  ...noteSchema().map(extension => {
    if (extension.name === 'tableKit') return extension.configure({ table: { resizable: false, allowTableNodeSelection: true } });
    // MathML needs no fonts or stylesheet; both WebViews draw it.
    if (extension.name === 'Mathematics') { const onClick = (node: { attrs: Record<string, any> }, pos: number) => editMath?.(node.attrs.latex, pos); return extension.configure({ katexOptions: { throwOnError: false, trust: false, output: 'mathml' }, blockOptions: { onClick }, inlineOptions: { onClick } }); }
    return views[extension.name] ? (extension as Node).extend({ addNodeView: () => views[extension.name] }) : extension;
  }),
  Direction,
];
