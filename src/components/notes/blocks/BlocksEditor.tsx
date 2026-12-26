import { useRef } from 'react';
import type { JSONContent } from '@tiptap/core';
import { NoteEditor } from '../../NoteEditor';

/** A small editor for a list of blocks inside a form, such as the blocks a button inserts. */
export function BlocksEditor({ value, onChange }: { value: JSONContent[]; onChange: (value: JSONContent[]) => void }) {
  const first = useRef<JSONContent>({ type: 'doc', content: value.length ? value : [{ type: 'paragraph' }] });
  return <div className="noteBlocksEditor"><NoteEditor content="" document={first.current} loadVersion={0} embedded onChange={read => onChange(read().document?.content || [])}/></div>;
}
