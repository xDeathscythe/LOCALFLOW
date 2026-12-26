import { useEffect, useRef } from 'react';
import { listen } from '@tauri-apps/api/event';
import { ScanText, PenLine } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';

export function TextTools({ onBoard, shortcut, boardOpen }: {onBoard:(text?:string)=>void;shortcut?:string;boardOpen?:boolean}) {
  const board=useRef(onBoard);board.current=onBoard;
  // The menu these buttons are in closes with the click, so a problem is said in the notice of the window.
  const setError = (text: string) => { window.dispatchEvent(new CustomEvent('localflow-host-error', { detail: text })); };
  const open = (mode: string, text = '') => {
    void invoke('native_call', { method:'text-tools-open', args:[{ mode, text }] }).catch(error => setError(String(error)));
  };
  useEffect(() => {
    const listener=listen<string>('scrub-board-open',event=>board.current(event.payload));
    const status=listen<string>('text-tools-status',event=>setError(event.payload));
    return () => {void listener.then(stop=>stop());void status.then(stop=>stop());};
  }, []);
  return <div role="group" aria-label="Text tools" onClick={event => { if ((event.target as HTMLElement).closest('button')) event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); }}>
    <button className="navItem" title={`Select and copy text from the screen${shortcut ? ` (${shortcut})` : ''}`} onClick={() => open('capture')}><ScanText size={17}/><span>Select Copy</span></button>
    <button className={`navItem ${boardOpen ? 'active' : ''}`} aria-current={boardOpen ? 'page' : undefined} title="Rewrite text on a temporary page" onClick={() => onBoard()}><PenLine size={17}/><span>Scrub board</span></button>
  </div>;
}
