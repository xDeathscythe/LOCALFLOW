import { useEffect, useState } from 'react';
import { errorText, showToast } from './data';

/** IDs of what is open, for people who use the local connection. A click copies. */
export function DeveloperBar({ page, kind, parent, view, revision }: { page: string; kind: string; parent?: { id: string; kind: string }; view?: string; revision?: string }) {
  const [block, setBlock] = useState('');
  useEffect(() => { setBlock(''); const find = () => { const node = getSelection()?.anchorNode, element = (node instanceof Element ? node : node?.parentElement)?.closest('.noteWorkspace [data-block-id]'); if (element) setBlock(element.getAttribute('data-block-id') || ''); }; document.addEventListener('selectionchange', find); document.addEventListener('keyup', find); return () => { document.removeEventListener('selectionchange', find); document.removeEventListener('keyup', find); }; }, [page]);
  const entries = ([[kind === 'database' ? 'Database' : kind === 'folder' ? 'Folder' : 'Page', page], ['View', view], ['Block', block], [parent?.kind === 'database' ? 'In database' : 'Inside', parent?.id], ['Revision', revision]] as [string, string | undefined][]).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return <footer className="wsDeveloper" aria-label="IDs">{entries.map(([label, id]) => <button key={label} type="button" title={`Copy: ${id}`} onClick={() => void window.localflow.copyText(id).then(() => showToast({ text: `${label} ID copied` })).catch(error => showToast({ text: errorText(error), error: true }))}><span>{label}</span><code>{id.length > 40 ? `${id.slice(0, 12)}…` : id}</code></button>)}</footer>;
}
