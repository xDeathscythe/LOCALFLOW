import { useEffect, useState } from 'react';
import { tabType } from './PageTabs';

/** While a tab is dragged, the right side of the page takes it into a split view. */
export function SplitDrop({ split, drop }: { split: boolean; drop: (keys: string[]) => void }) {
  const [armed, setArmed] = useState(false), [over, setOver] = useState(false);
  useEffect(() => { const start = (event: DragEvent) => { if (event.dataTransfer?.types.includes(tabType)) setArmed(true); }, end = () => { setArmed(false); setOver(false); };
    document.addEventListener('dragstart', start); document.addEventListener('dragend', end); document.addEventListener('drop', end); return () => { document.removeEventListener('dragstart', start); document.removeEventListener('dragend', end); document.removeEventListener('drop', end); }; }, []);
  if (!armed || !split) return null;
  return <div className="noteSplitDropArea" onDragOver={event => { if (event.dataTransfer.types.includes(tabType)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(true); } }} onDragLeave={() => setOver(false)}
    onDrop={event => { event.preventDefault(); setOver(false); setArmed(false); let keys: string[] = []; try { const value = JSON.parse(event.dataTransfer.getData(tabType)); keys = Array.isArray(value) ? value : [String(value)]; } catch { keys = [event.dataTransfer.getData(tabType)].filter(Boolean); } if (keys.length) drop(keys); }}>
    <div className="noteSplitDrop" data-over={over} data-armed>Drop here to open it beside this page</div></div>;
}
