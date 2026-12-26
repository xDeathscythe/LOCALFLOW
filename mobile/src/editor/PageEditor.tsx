import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { KeyboardEvents, KeyboardStickyView } from 'react-native-keyboard-controller';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { Page } from '@/core';
import { Comments } from '@/activity/Comments';
import { PagePicker } from '@/pages/PagePicker';
import { openSheet } from '@/ui/sheets';
import { feel } from '@/ui/feel';
import { useColors } from '@/ui/theme';
import { showError, showToast } from '@/ui/toast';
import { BlockList } from './BlockList';
import { BlockMenu } from './BlockMenu';
import { type BlockKind, findBlocks } from './blocks';
import { system } from '../../modules/localflow-system';
import { readPicture } from '@/system/read-picture';
import { type Command, type EditorPage, type EditorState, type PageChange, type PickedImage, restState, type SurfaceRef } from './contract';
import Surface from './dom/Surface';
import { ListeningStrip } from './ListeningStrip';
import { Toolbar } from './Toolbar';
import { useDictation } from './useDictation';

export type PageEditorRef = { insertMarkdown(markdown: string): void; focus(): void; flush(): Promise<void> };
export type PageEditorProps = {
  page: Page; parentLabel?: string; theme: 'night' | 'day'; editable: boolean; onChange(value: PageChange): void; onOpenPage(id: string): void; onOpenLink(url: string): void;
  assetFile(url: string): Promise<string>; pickImage(): Promise<PickedImage | null>; topInset: number; bottomInset: number; onScroll?(y: number): void; ref?: Ref<PageEditorRef>;
};
const FLUSH_PATIENCE = 1000, GAP = 8;

/** One page to read and write, one editor for each: its id may change while it is open, when the computer accepts a new page. It reaches down to the edge of the screen, and needs `KeyboardProvider` above it. */
export function PageEditor({ page, parentLabel, theme, editable, topInset, bottomInset, onScroll, ref, ...actions }: PageEditorProps) {
  const colors = useColors(), { fontScale } = useWindowDimensions(), dom = useRef<SurfaceRef>(null), now = useRef(actions), waiting = useRef(new Map<number, () => void>()), scrolls = Boolean(onScroll);
  const [state, setState] = useState<EditorState>(restState), [keyboard, setKeyboard] = useState(0), [tray, setTray] = useState(0);
  now.current = actions;
  const scroll = useRef(onScroll); scroll.current = onScroll;

  // The page needs a moment to load. What is asked of it before that is done as soon as it can.
  const ready = useRef(false), early = useRef<(() => void)[]>([]), [opened, setOpened] = useState(false);
  const whenReady = useCallback((work: () => void) => { if (ready.current) work(); else early.current.push(work); }, []);
  // The WebView puts its first props into a script without escaping them, so a page's own words must not be among them. Later props are safe.
  useEffect(() => setOpened(true), []);

  const run = useCallback((command: Command) => {
    whenReady(() => dom.current?.run(command));
    if (command.do === 'delete') { feel(); showToast('Block deleted', { label: 'Undo', run: () => dom.current?.run({ do: 'undo' }) }); }
  }, [whenReady]);
  const dictation = useDictation(run);

  const flush = useCallback(() => new Promise<void>(resolve => {
    if (!ready.current || !dom.current) return resolve();
    const ticket = Math.random(), done = () => { clearTimeout(timer); waiting.current.delete(ticket); resolve(); }, timer = setTimeout(done, FLUSH_PATIENCE);
    waiting.current.set(ticket, done); dom.current.flush(ticket);
  }), []);
  useImperativeHandle(ref, () => ({
    flush,
    insertMarkdown: markdown => whenReady(() => dom.current?.insertMarkdown(markdown)),
    // Android gives the keyboard only to a WebView that has the native focus.
    focus: () => whenReady(() => { (dom.current as { requestFocus?(): void } | null)?.requestFocus?.(); dom.current?.focus(); }),
  }), [flush, whenReady]);
  useEffect(() => { const change = AppState.addEventListener('change', next => { if (next !== 'active') void flush(); }); return () => { change.remove(); void flush(); }; }, [flush]);
  useEffect(() => {
    const shown = KeyboardEvents.addListener('keyboardWillShow', ({ height }) => setKeyboard(height)), leaving = KeyboardEvents.addListener('keyboardWillHide', () => setKeyboard(0));
    const hidden = KeyboardEvents.addListener('keyboardDidHide', () => run({ do: 'leave' }));
    return () => { shown.remove(); leaving.remove(); hidden.remove(); };
  }, [run]);

  // Picking a block up is felt; everything else is only seen.
  const held = Boolean(state.block), wasHeld = useRef(false);
  useEffect(() => { if (held && !wasHeld.current) feel(); wasHeld.current = held; }, [held]);

  const { id, label, content, document, html, presentation, revision } = page;
  const shown = useMemo<EditorPage>(() => ({ id, parentLabel, label, content, document, html, presentation, revision }), [parentLabel, id, label, content, document, html, presentation, revision]);
  const surface = useMemo(() => (
    <Surface ref={dom} page={opened ? shown : undefined} theme={theme} editable={editable} topInset={topInset} bottomInset={bottomInset} fontScale={Platform.OS === 'ios' ? Math.min(fontScale, 1.6) : 1}
      onChange={async value => now.current.onChange(value)} onState={async next => setState(next)} onFlushed={async ticket => waiting.current.get(ticket)?.()}
      onReady={async () => { ready.current = true; for (const work of early.current.splice(0)) work(); }}
      onReadPicture={system ? url => readPicture(url, now.current.assetFile) : undefined}
      onOpenPage={async to => now.current.onOpenPage(to)} onOpenLink={async url => openLink(url, now.current)} loadAsset={(url, inline) => loadAsset(url, inline, now.current.assetFile)}
      onCopy={async copied => { await Clipboard.setStringAsync(copied, { inputFormat: Clipboard.StringFormat.HTML }); feel(); }}
      {...(scrolls ? { onScroll: async (y: number) => scroll.current?.(y) } : {})}
      dom={webView} />
  ), [opened, shown, theme, editable, topInset, bottomInset, fontScale, scrolls]);

  const insert = async (kind: BlockKind) => {
    if (kind !== 'image') return run({ do: 'insert', kind });
    try { const image = await now.current.pickImage(); run(image ? { do: 'insert', kind, image } : { do: 'dismiss' }); } catch (error) { run({ do: 'dismiss' }); showError(error); }
  };
  const asking = state.slash !== null && findBlocks(state.slash).length > 0;
  const panel = dictation.on ? <ListeningStrip onStop={() => void dictation.stop()} />
    : state.block ? <BlockMenu block={state.block} run={run} />
    : asking ? <BlockList query={state.slash!} onPick={kind => void insert(kind)} onClose={() => run({ do: 'dismiss' })} />
    : state.focus ? <Toolbar image={() => void insert('image')}
        mention={() => openSheet(<PagePicker title="Mention a page" onPick={node => {
          if (node?.id.startsWith('local-')) return showToast('Sync this page before mentioning it.');
          if (node) run({ do: 'mention', id: node.id, label: node.label || 'Untitled' });
        }} />, { tall: true })}
        comment={() => openSheet(<Comments pageId={id} />, { tall: true })}
        state={state} run={run} canTalk={dictation.free} onTalk={() => void dictation.start()} /> : null;
  // The page ends where the tray begins, so the caret is never behind it.
  const room = panel ? (keyboard || bottomInset) + tray + GAP : keyboard;

  return (
    <View style={{ flex: 1, backgroundColor: colors.ground }}>
      <View style={{ flex: 1, marginBottom: room }}>{surface}</View>
      {panel && (
        <KeyboardStickyView style={styles.dock} offset={{ closed: -bottomInset, opened: 0 }}>
          <Animated.View entering={FadeIn.duration(120)} onLayout={event => setTray(event.nativeEvent.layout.height)} style={[styles.tray, { backgroundColor: colors.stone, borderColor: colors.hairline }]}>{panel}</Animated.View>
        </KeyboardStickyView>
      )}
    </View>
  );
}

const webView = {
  // On iOS only react-native-webview can open the keyboard by itself. On Android it may load the page before the page's first data, which then stays empty; Expo's own WebView cannot.
  useExpoDOMWebView: Platform.OS === 'android', keyboardDisplayRequiresUserAction: false, hideKeyboardAccessoryView: true,
  contentInsetAdjustmentBehavior: 'never', automaticallyAdjustContentInsets: false, automaticallyAdjustsScrollIndicatorInsets: false, showsHorizontalScrollIndicator: false,
  overScrollMode: 'always', setSupportMultipleWindows: false, allowsLinkPreview: false, dataDetectorTypes: 'none', style: { flex: 1, backgroundColor: 'transparent' },
  // Links are opened by the app. Nothing on a page may replace the editor itself.
  onShouldStartLoadWithRequest: ({ url }: { url: string }) => !/^https?:/i.test(url) || (__DEV__ && url.includes('/_expo/@dom')),
} as const;

async function loadAsset(url: string, inline: boolean, assetFile: PageEditorProps['assetFile']) {
  const uri = await assetFile(url);
  if (!inline || !uri.startsWith('file:')) return uri;
  // An image is recognised by its bytes; only SVG has to be named.
  return `data:image/${/\.svg$/i.test(uri) ? 'svg+xml' : 'png'};base64,${await new File(uri).base64()}`;
}

function openLink(url: string, { onOpenLink, assetFile }: Pick<PageEditorProps, 'onOpenLink' | 'assetFile'>) {
  if (!url.startsWith('localflow-asset:')) return onOpenLink(url);
  assetFile(url).then(uri => File.preview(new File(uri))).catch(showError);
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', pointerEvents: 'box-none' },
  tray: { alignSelf: 'stretch', marginHorizontal: GAP, marginBottom: GAP, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
});
