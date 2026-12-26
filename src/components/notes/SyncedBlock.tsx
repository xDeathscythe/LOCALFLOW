import { useEffect, useState } from 'react';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { MarkdownContent } from '../MarkdownContent';
import { SyncedBlockNode } from './note-schema';

function SyncedBlockView({ node, extension }: NodeViewProps) {
  const [content, setContent] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const refresh = () => { void window.localflow.notesRead(node.attrs.sourceId).then(note => { if (live) { setContent(note.content); setError(''); } }).catch(error => { if (live) setError(String(error)); }); };
    refresh(); const off = window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && (!event.ids?.length || event.ids.includes(node.attrs.sourceId))) refresh(); });
    return () => { live = false; off(); };
  }, [node.attrs.sourceId]);
  return <NodeViewWrapper className="noteSyncedBlock" contentEditable={false}><header><span>Synced block</span><button onClick={() => extension.options.openNote?.(node.attrs.sourceId)}>Edit source</button></header>{error ? <p role="alert">{error}</p> : <MarkdownContent content={content} />}</NodeViewWrapper>;
}

export const SyncedBlock = SyncedBlockNode.extend({ addNodeView: () => ReactNodeViewRenderer(SyncedBlockView) });
