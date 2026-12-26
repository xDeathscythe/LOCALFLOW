import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEditorState, type Editor } from '@tiptap/react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Code, Italic, Link, MessageSquarePlus, MoreHorizontal, Pencil, Sigma, SmilePlus, Sparkles, Strikethrough, Underline } from 'lucide-react';
import { TextSelection } from '@tiptap/pm/state';
import { isItem, targetBlocks, turnBlocks } from './block-ops';
import { turnItems, type InsertApi } from './catalog';
import { applyColor, colorActions, lastColor } from './colors';
import { keyLabel } from './platform';
import { below, moveFocus, Popover, type Anchor } from './Popover';

export type ToolbarAction = 'link' | 'math' | 'comment' | 'react' | 'ai' | 'suggest' | 'menu';
export function ColorMenu({ editor, whole, done }: { editor: Editor; whole?: boolean; done: () => void }) {
  const last = colorActions.find(action => action.id === lastColor()), row = (action: typeof colorActions[number], again = false) => <button key={action.id + again} type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { applyColor(editor, action.id, whole); done(); }}><i className="noteToneSample" data-text-tone={action.kind === 'text' ? action.tone : undefined} data-block-tone={action.kind === 'background' ? action.tone : undefined}>A</i><span>{action.label}</span>{again && <kbd>{keyLabel('Mod+Shift+H')}</kbd>}</button>;
  return <div onKeyDown={moveFocus}>{last && <><small>Last used</small>{row(last, true)}</>}<small>Text</small>{colorActions.filter(action => action.kind === 'text').map(action => row(action))}<small>Background</small>{colorActions.filter(action => action.kind === 'background').map(action => row(action))}</div>;
}
/** Over selected words: styles, turn into, link, color, comment, AI. */
export function SelectionToolbar({ editor, act, api }: { editor: Editor; act: (action: ToolbarAction, anchor: Anchor) => void; api: InsertApi }) {
  const state = useEditorState({ editor, selector: ({ editor }) => {
    const { selection } = editor.state; if (!editor.isEditable || !(selection instanceof TextSelection) || selection.empty || selection.$from.parent.type.spec.code || !editor.state.doc.textBetween(selection.from, selection.to, ' ', '\ufffc').trim()) return null;
    const [at] = targetBlocks(editor.state), node = at === undefined ? null : editor.state.doc.nodeAt(at), kind = !node ? '' : isItem(node.type.name) ? editor.state.doc.resolve(at).parent.type.name : node.type.name === 'heading' ? `h${node.attrs.level}` : node.type.name;
    return { from: selection.from, to: selection.to, kind, bold: editor.isActive('bold'), italic: editor.isActive('italic'), underline: editor.isActive('underline'), strike: editor.isActive('strike'), code: editor.isActive('code'), link: editor.isActive('link') };
  } });
  const [settled, setSettled] = useState(false), [place, setPlace] = useState<{ left: number; top: number } | null>(null), [menu, setMenu] = useState<{ kind: 'turn' | 'color' | 'more'; anchor: Anchor } | null>(null), bar = useRef<HTMLDivElement>(null), focused = useRef(true);
  // It appears when the mouse or the Shift key is released, never while selecting.
  useEffect(() => {
    let down = false; const start = (event: PointerEvent) => { if ((event.target as HTMLElement).closest('.noteToolbar,.notePopover')) return; down = true; setSettled(false); }, end = () => { if (!down) return; down = false; setTimeout(() => setSettled(true), 20); }, key = (event: KeyboardEvent) => { if (!down && (event.key === 'Shift' || event.shiftKey || event.metaKey || event.ctrlKey || event.key === 'Meta' || event.key === 'Control')) setSettled(true); };
    document.addEventListener('pointerdown', start, true); document.addEventListener('pointerup', end, true); document.addEventListener('keyup', key, true); 
    return () => { document.removeEventListener('pointerdown', start, true); document.removeEventListener('pointerup', end, true); document.removeEventListener('keyup', key, true); };
  }, []);
  useEffect(() => { if (!state) { setSettled(false); setMenu(null); } }, [Boolean(state)]);
  focused.current = editor.isFocused || Boolean(menu);
  // Content above can grow while the toolbar is open (a first comment, a loaded picture): it follows the text.
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    if (!state || !settled) return; let frame = 0, before: number | null = null;
    const look = () => { try { const { top } = editor.view.coordsAtPos(state.from); if (before !== null && Math.abs(top - before) > 1) setMoved(value => value + 1); before = top; } catch { /* The text is being replaced. */ } frame = requestAnimationFrame(look); };
    frame = requestAnimationFrame(look); return () => cancelAnimationFrame(frame);
  }, [state?.from, settled]);
  useLayoutEffect(() => {
    if (!state || !settled || !bar.current) { setPlace(null); return; } const { offsetWidth: width, offsetHeight: height } = bar.current; let start, end; try { start = editor.view.coordsAtPos(state.from); end = editor.view.coordsAtPos(state.to, -1); } catch { return; }
    const top = Math.min(start.top, end.top) - height - 8, box = editor.view.dom.getBoundingClientRect(), left = start.top === end.top ? (start.left + end.right) / 2 - width / 2 : Math.max(start.left, box.left) - 10; setPlace({ left: Math.max(8, Math.min(box.left, innerWidth - width - 8), Math.min(left, innerWidth - width - 8)), top: top < 8 ? Math.min(innerHeight - height - 8, Math.max(start.bottom, end.bottom) + 8) : top });
  }, [state?.from, state?.to, settled, state?.kind, moved]);
  if (!state || !settled) return null;
  const button = (label: string, Icon: typeof Bold, run: (event: React.MouseEvent<HTMLElement>) => void, active = false, keys = '') => <button key={label} type="button" aria-label={label} title={keys ? `${label} · ${keyLabel(keys)}` : label} aria-pressed={active} onMouseDown={event => event.preventDefault()} onClick={run}><Icon size={15}/></button>;
  const open = (kind: 'turn' | 'color' | 'more') => (event: React.MouseEvent<HTMLElement>) => { const anchor = below(event.currentTarget, 6); setMenu(current => current?.kind === kind ? null : { kind, anchor }); }, name = turnItems.find(item => item.kind === state.kind)?.label || 'Text', ask = (action: ToolbarAction) => (event: React.MouseEvent<HTMLElement>) => { const anchor = below(bar.current!, 6); void event; act(action, anchor); };
  return createPortal(<><div ref={bar} className="noteToolbar" role="toolbar" aria-label="Text styles" style={place || { left: 0, top: 0, visibility: 'hidden' }}>
    {api.aiAvailable && <button type="button" className="noteToolbarText" aria-label="Ask AI" title={`Ask AI · ${keyLabel('Mod+J')}`} onMouseDown={event => event.preventDefault()} onClick={ask('ai')}><Sparkles size={14}/>Ask AI</button>}
    <button type="button" className="noteToolbarText" aria-label="Turn into" aria-haspopup="menu" onMouseDown={event => event.preventDefault()} onClick={open('turn')}>{name}<ChevronDown size={12}/></button>
    <span>{button('Bold', Bold, () => editor.chain().focus().toggleBold().run(), state.bold, 'Mod+B')}{button('Italic', Italic, () => editor.chain().focus().toggleItalic().run(), state.italic, 'Mod+I')}{button('Underline', Underline, () => editor.chain().focus().toggleUnderline().run(), state.underline, 'Mod+U')}{button('Strikethrough', Strikethrough, () => editor.chain().focus().toggleStrike().run(), state.strike, 'Mod+Shift+S')}{button('Inline code', Code, () => editor.chain().focus().toggleCode().run(), state.code, 'Mod+E')}{button('Equation', Sigma, ask('math'), false, 'Mod+Shift+E')}{button('Link', Link, ask('link'), state.link, 'Mod+K')}</span>
    <button type="button" className="noteToolbarText" aria-label="Text color" aria-haspopup="menu" onMouseDown={event => event.preventDefault()} onClick={open('color')}><i className="noteToneSample">A</i><ChevronDown size={12}/></button>
    <span>{api.hasPage && <>{button('Comment', MessageSquarePlus, ask('comment'), false, 'Mod+Shift+M')}{button('React', SmilePlus, ask('react'))}</>}{button('More styles', MoreHorizontal, open('more'))}</span></div>
    {menu && <Popover anchor={menu.anchor} label={menu.kind === 'turn' ? 'Turn into' : menu.kind === 'color' ? 'Text color' : 'More styles'} role="menu" className="noteSmallMenu noteToolbarMenu" focus={false} close={() => setMenu(null)}>
      {menu.kind === 'turn' ? <div onKeyDown={moveFocus}>{turnItems.filter(item => !/^(page|synced|columns)/.test(item.kind)).map(item => { const Icon = item.icon!; return <button key={item.id} type="button" role="menuitem" aria-current={item.kind === state.kind} onMouseDown={event => event.preventDefault()} onClick={() => { setMenu(null); if (item.kind !== state.kind) turnBlocks(editor, item.kind); }}><Icon size={15}/><span>{item.label}</span>{item.keys && <kbd>{item.keys}</kbd>}</button>; })}</div>
        : menu.kind === 'color' ? <ColorMenu editor={editor} done={() => setMenu(null)}/>
          : <div onKeyDown={moveFocus}>{([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]] as const).map(([align, Icon]) => <button key={align} type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { setMenu(null); editor.chain().focus().setTextAlign(align).run(); }}><Icon size={15}/><span>Align {align}</span></button>)}<hr/><button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { setMenu(null); editor.chain().focus().unsetAllMarks().run(); }}><Code size={15}/><span>Clear formatting</span></button>{api.hasPage && <button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={event => { setMenu(null); ask('suggest')(event); }}><Pencil size={15}/><span>Suggest edits</span></button>}<button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={event => { setMenu(null); ask('menu')(event); }}><MoreHorizontal size={15}/><span>Block menu</span><kbd>{keyLabel('Mod+/')}</kbd></button></div>}
    </Popover>}</>, document.body);
}
