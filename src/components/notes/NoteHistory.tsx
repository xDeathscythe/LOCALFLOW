import type {ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {useEditorState,type Editor} from '@tiptap/react';
import {Undo2,Redo2} from 'lucide-react';
import {keyLabel} from './blocks/platform';

export function NoteHistory({editor,target,children}:{editor:Editor;target:HTMLElement;children?:ReactNode}) {
  const history=useEditorState({editor,selector:({editor})=>({undo:editor.can().undo(),redo:editor.can().redo()})});
  return createPortal(<>
    <button aria-label="Undo edit" title={`Undo · ${keyLabel('Mod+Z')}`} disabled={!history.undo} onMouseDown={event=>event.preventDefault()} onClick={()=>editor.chain().focus().undo().run()}><Undo2 size={17}/></button>
    <button aria-label="Redo edit" title={`Redo · ${keyLabel('Mod+Shift+Z')}`} disabled={!history.redo} onMouseDown={event=>event.preventDefault()} onClick={()=>editor.chain().focus().redo().run()}><Redo2 size={17}/></button>
    {children}
  </>,target);
}
