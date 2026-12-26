import { useState } from 'react';
import { MarkdownContent } from '../../MarkdownContent';
import { Dialog } from './parts';
/** Markdown files opened from the system, for reading. They become pages only when asked. */
export function FilePreview({ files, close, keep }: { files: { name: string; path: string; text: string }[]; close: () => void; keep: (file: { name: string; path: string; text: string }) => void }) {
  const [at, setAt] = useState(0), file = files[at];
  return <Dialog label={file.name} close={close} wide className="wsFilePreview">{files.length > 1 && <div className="wsTabs" role="tablist" aria-label="Files">{files.map((item, index) => <button key={item.path} type="button" role="tab" aria-selected={index === at} onClick={() => setAt(index)}>{item.name}</button>)}</div>}<p className="wsPath">{file.path}</p><div className="wsTrashPreview"><MarkdownContent content={file.text.slice(0, 300_000)}/></div><div className="wsDialogActions"><button type="button" onClick={() => { close(); keep(file); }}>Save as a page</button><button type="button" onClick={close}>Close</button></div></Dialog>;
}
