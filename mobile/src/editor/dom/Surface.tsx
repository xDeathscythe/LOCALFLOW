'use dom';
import { IS_DOM, useDOMImperativeHandle, type DOMProps } from 'expo/dom';
import { type Ref, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Command, EditorPage, EditorState, PageChange, SurfaceRef } from '../contract';
import { loadFonts } from './fonts';
import { linkTo } from './commands';
import { stay } from './stay';
import { type Ask, mountSurface, type Surface as Mounted } from './mount';
import './surface.css';

type Props = {
  page?: EditorPage; theme: 'night' | 'day'; editable: boolean; topInset: number; bottomInset: number; fontScale: number; ref?: Ref<SurfaceRef>; dom?: DOMProps;
  onChange(value: PageChange): Promise<void>; onState(state: EditorState): Promise<void>; onCopy(html: string): Promise<void>; onFlushed(ticket: number): Promise<void>; onReady(): Promise<void>;
  onReadPicture?(url: string): Promise<void>; onOpenPage(id: string): Promise<void>; onOpenLink(url: string): Promise<void>; loadAsset(url: string, inline: boolean): Promise<string>; onScroll?(y: number): Promise<void>;
};
loadFonts();
stay();

/** The page arrives after the first frame; see `PageEditor.tsx`. */
export default function Surface({ page, ...props }: Props) { return page && <Sheet {...props} page={page} />; }

function Sheet(props: Props & { page: EditorPage }) {
  const { page, theme, editable, topInset, bottomInset, fontScale, ref } = props, look = page.presentation ?? {}, writable = editable && !look.locked;
  const root = useRef<HTMLDivElement>(null), title = useRef<HTMLTextAreaElement>(null), body = useRef<HTMLDivElement>(null), tail = useRef<HTMLDivElement>(null), cover = useRef<HTMLImageElement>(null), icon = useRef<HTMLImageElement>(null);
  const surface = useRef<Mounted>(null), now = useRef(props), [ask, setAsk] = useState<Ask | null>(null), [broken, setBroken] = useState(false);
  now.current = props;

  useLayoutEffect(() => {
    const host = root.current!, scroller = () => IS_DOM ? document.scrollingElement! : host;
    const mounted = surface.current = mountSurface(page, writable, {
      elements: { page: host, title: title.current!, body: body.current!, tail: tail.current!, scroller }, topInset, ask: setAsk, unsupported: () => setBroken(true),
      onChange: value => now.current.onChange(value), onState: state => void now.current.onState(state), onCopy: html => void now.current.onCopy(html),
      readPicture: now.current.onReadPicture ? url => void now.current.onReadPicture?.(url) : undefined,
      openPage: id => void now.current.onOpenPage(id), openLink: url => void now.current.onOpenLink(url), loadAsset: (url, inline) => now.current.loadAsset(url, inline),
    });
    setBroken(mounted.broken());
    let frame = 0;
    const scrolled = () => { frame ||= requestAnimationFrame(() => { frame = 0; void now.current.onScroll?.(scroller().scrollTop); }); };
    document.addEventListener('scroll', scrolled, { capture: true, passive: true });
    return () => { document.removeEventListener('scroll', scrolled, true); cancelAnimationFrame(frame); mounted.close(); surface.current = null; };
  }, []);

  useEffect(() => surface.current!.receive(page), [page]);
  useEffect(() => surface.current!.setWritable(writable), [writable]);
  useEffect(() => { if (look.cover && cover.current) surface.current!.show(cover.current, look.cover); }, [look.cover]);
  useEffect(() => { if (look.icon && icon.current) surface.current!.show(icon.current, look.icon); }, [look.icon]);
  useDOMImperativeHandle(ref ?? null, () => ({
    run: (command: Command) => surface.current?.run(command),
    insertMarkdown: (markdown: string) => surface.current?.insertMarkdown(markdown),
    focus: () => surface.current?.begin(),
    flush: (ticket: number) => { void Promise.resolve(surface.current?.report()).finally(() => now.current.onFlushed(ticket)); },
  }) as SurfaceRef, []);
  useEffect(() => { void now.current.onReady(); }, []);

  return (
    <div ref={root} className="page" data-theme={theme} data-font={look.font ?? 'default'} data-small={!!look.small} data-wide={!!look.wide} data-locked={!writable || broken} data-cover={!!look.cover} data-web={!IS_DOM}
      style={{ '--top': `${topInset}px`, '--bottom': `${bottomInset}px`, '--scale': fontScale } as React.CSSProperties}>
      {look.cover && <img ref={cover} className="cover" alt="" style={{ objectPosition: `50% ${look.coverPosition ?? 50}%` }} />}
      <header>
        {look.iconText ? <div className="icon">{look.iconText}</div> : look.icon && <img ref={icon} className="icon" alt="" />}
        <textarea ref={title} className="title" rows={1} dir="auto" maxLength={300} placeholder="Untitled" aria-label="Page title" enterKeyHint="next" readOnly={!writable || broken} spellCheck />
      </header>
      {broken && <p className="notice" role="note">This page has a block this version of the app does not know. You can read it here and edit it on the computer.</p>}
      <div ref={body} />
      <div ref={tail} className="tail" />
      {ask && <AskBar key={`${ask.kind}${ask.at}`} ask={ask} answer={value => surface.current?.answer(ask, value)} />}
    </div>
  );
}

/** One line above the keyboard for an address or an equation. It lives in the page so the keyboard stays open. */
function AskBar({ ask, answer }: { ask: Ask; answer(value: string | null): void }) {
  const input = useRef<HTMLInputElement>(null), link = ask.kind === 'link', date = ask.kind === 'date', field = !link && ask.kind !== 'math';
  const label = { link: 'Link address', math: 'Equation in LaTeX', icon: 'Callout icon', date: 'Date', mention: 'Mention label' }[ask.kind];
  useLayoutEffect(() => { input.current!.focus({ preventScroll: true }); if (!date) input.current!.select(); }, [date]);
  const submit = () => { const { value } = input.current!; if (link && value.trim() && !linkTo(value)) input.current!.setAttribute('aria-invalid', 'true'); else answer(value); };
  return (
    <form className="ask" onSubmit={event => { event.preventDefault(); submit(); }} onKeyDown={event => { if (event.key === 'Escape') answer(null); }}>
      <input ref={input} defaultValue={ask.value} onInput={event => event.currentTarget.removeAttribute('aria-invalid')} type={date ? 'date' : 'text'} required={date} aria-label={label} placeholder={field ? label : link ? 'Paste or type a link' : 'E = mc^2'} inputMode={link ? 'url' : 'text'} autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
      {ask.value && !date && <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => answer('')}>Remove</button>}
      <button onMouseDown={event => event.preventDefault()}>{field ? 'Save' : link ? 'Link' : 'Insert'}</button>
      <button type="button" aria-label="Cancel" className="close" onMouseDown={event => event.preventDefault()} onClick={() => answer(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button>
    </form>
  );
}
