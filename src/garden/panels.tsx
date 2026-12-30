import { useEffect, useRef, useState, type RefObject } from 'react';
import { Challenge, Close, Combine, Further, Keep, Mic, Stormy, Page, Plus, Question, Remove, Send, Stop, Strong, Turn } from './icons';
import { Miniature } from './Miniature';
import type { GardenTheme } from './rake';
import type { GardenSummary, Reading, Thought, Verb } from './types';
import type { Listening } from './usePouring';

const VERBS = [['further', 'Go further', Further], ['challenge', 'Challenge', Challenge], ['turn', 'Turn around', Turn], ['question', 'Ask me', Question]] as const;

type VerbsProps = { picked: Thought[]; busy: boolean; grow(verb: Verb): void; strong(): void; remove(): void; write(): void };
/** What can be done with the picked thoughts. Stays in one place, so it never covers the garden. */
export function Verbs({ picked, busy, grow, strong, remove, write }: VerbsProps) {
  const one = picked.length === 1;
  return <div className="gardenVerbs" role="toolbar" aria-label={one ? 'This thought' : `${picked.length} thoughts`}>
    {one ? VERBS.map(([verb, label, Icon]) => <button key={verb} type="button" disabled={busy} onClick={() => grow(verb)}><Icon size={15} />{label}</button>)
      : <button type="button" disabled={busy} onClick={() => grow('combine')}><Combine size={15} />Combine</button>}
    <button type="button" onClick={write}><Page size={15} />Write page</button>
    <span className="gardenRule" />
    <button type="button" className="iconOnly" aria-label="Mark as strong" title="Mark as strong" aria-pressed={picked.every(thought => thought.strong)} onClick={strong}><Strong size={15} /></button>
    <button type="button" className="iconOnly" aria-label="Remove" title="Remove (Delete)" onClick={remove}><Remove size={15} /></button>
  </div>;
}

type ComposerProps = { input: RefObject<HTMLTextAreaElement | null>; listening: Listening; answering?: string; canAsk: boolean; plant(text: string): void; ask(text: string): void; talk(): void };
export function Composer({ input, listening, answering, canAsk, plant, ask, talk }: ComposerProps) {
  const [text, setText] = useState(''), on = listening !== 'off';
  const send = (how: (text: string) => void): void => { if (text.trim()) { how(text.trim()); setText(''); } };
  return <form className="gardenComposer" data-listening={on || undefined} onSubmit={event => { event.preventDefault(); send(plant); }}>
    <button type="button" className="speakStone" aria-pressed={on} aria-label={on ? 'Stop listening' : 'Speak'} title={on ? 'Stop listening' : 'Speak (hold Space)'} onClick={talk}>{on ? <Stop size={18} /> : <Mic size={19} />}</button>
    <textarea ref={input} rows={1} dir="auto" value={text} maxLength={4000} aria-label={answering ? 'Your answer' : 'New thought'} placeholder={on ? 'Listening. Pause between thoughts.' : answering ? 'Answer the question' : 'Type an idea and press Enter'}
      onChange={event => setText(event.target.value)}
      onKeyDown={event => { if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return; event.preventDefault(); send(event.ctrlKey || event.metaKey ? ask : plant); }} />
    {text.trim() && <><button type="button" className="askStormy" disabled={!canAsk} title="Ask Stormy (Ctrl+Enter)" onClick={() => send(ask)}><Stormy size={15} />Ask Stormy</button>
      <button type="submit" className="plantIt" aria-label="Add thought" title="Add thought (Enter)"><Send size={17} /></button></>}
  </form>;
}

type ShelfProps = { gardens: GardenSummary[]; current: string; theme: GardenTheme; open(id: string): void; create(): void; remove(id: string): void; close(): void };
export function ShelfPanel({ gardens, current, theme, open, create, remove, close }: ShelfProps) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { panel.current?.querySelector<HTMLElement>('[aria-current="true"], button')?.focus(); }, []);
  return <div className="gardenShelf" ref={panel} role="dialog" aria-label="Gardens">
    <header><h2>Gardens</h2><button type="button" className="iconOnly" aria-label="Close" onClick={close}><Close /></button></header>
    <ul>
      <li><button type="button" className="newGarden" onClick={create}><Plus size={20} />New garden</button></li>
      {gardens.map(garden => <li key={garden.id}>
        <button type="button" className="shelfGarden" aria-current={garden.id === current} onClick={() => open(garden.id)}><Miniature shape={garden.shape} theme={theme} /><strong dir="auto">{garden.title || 'Untitled'}</strong><small>{garden.count} {garden.count === 1 ? 'thought' : 'thoughts'} · {new Date(garden.updatedAt).toLocaleDateString()}</small></button>
        <button type="button" className="iconOnly removeGarden" aria-label={`Remove ${garden.title || 'untitled garden'}`} title="Remove garden" onClick={() => remove(garden.id)}><Remove size={14} /></button>
      </li>)}
    </ul>
  </div>;
}

type ReadingProps = { reading?: Reading; busy: boolean; stale: boolean; read(): void; plant(question: string): void; close(): void };
export function ReadingPanel({ reading, busy, stale, read, plant, close }: ReadingProps) {
  return <aside className="gardenReading" aria-label="The garden from a distance" aria-busy={busy}>
    <button type="button" className="iconOnly closeReading" aria-label="Come closer" title="Come closer (Esc)" onClick={close}><Close /></button>
    {!reading || busy ? <p className="readingWait">{busy ? 'Stormy is walking through your garden.' : 'Stormy has not read this garden yet.'}</p> : <>
      <p className="readingWhole" dir="auto">{reading.whole}</p>
      {reading.tension && <section><h3>What pulls against what</h3><p dir="auto">{reading.tension}</p></section>}
      {reading.missing && <section><h3>What is missing</h3><p dir="auto">{reading.missing}</p><button type="button" onClick={() => plant(reading.missing)}><Plus size={14} />Plant this</button></section>}
    </>}
    {!busy && (stale || !reading) && <button type="button" className="readAgain" onClick={read}><Stormy size={14} />{reading ? 'The garden has changed. Read it again' : 'Ask Stormy to read it'}</button>}
  </aside>;
}

export function WriteBox({ count, busy, write, close }: { count: number; busy: boolean; write(text: string): void; close(): void }) {
  const [text, setText] = useState(''), input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => input.current?.focus(), []);
  return <form className="gardenWrite" role="dialog" aria-label="Write a page" onSubmit={event => { event.preventDefault(); write(text.trim()); }} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') close(); if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.requestSubmit(); } }}>
    <header><h2>Write a page from {count ? `${count} ${count === 1 ? 'thought' : 'thoughts'}` : 'the whole garden'}</h2><button type="button" className="iconOnly" aria-label="Close" onClick={close}><Close /></button></header>
    <textarea ref={input} dir="auto" rows={3} maxLength={2000} value={text} aria-label="What should it become?" placeholder="What should it become? A plan for next week, a letter to a client, an outline. Leave it empty and Stormy chooses." onChange={event => setText(event.target.value)} />
    <footer><span>The page is saved in Notes. Your garden stays as it is.</span><button type="submit" className="plantIt wide" disabled={busy}><Keep size={15} />{busy ? 'Writing' : 'Write page'}</button></footer>
  </form>;
}
