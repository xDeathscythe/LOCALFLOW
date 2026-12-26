import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type Cleanup, reconnect, setSettings, unpair, useLink, useNode, useSettings, useSync, useTrash } from '@/core';
import { system } from '../../modules/localflow-system';
import { PagePicker } from '@/pages/PagePicker';
import { setPrefs, usePrefs } from '@/ui/prefs';
import { ChoiceSheet } from '@/settings/ChoiceSheet';
import { languageChoices, languageName } from '@/settings/languages';
import { ThemeSheet, themeName } from '@/settings/ThemeSheet';
import { linkWords } from '@/settings/link-words';
import { useInOtherApps } from '@/settings/use-in-other-apps';
import { ActionList } from '@/ui/ActionList';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { openSheet } from '@/ui/sheets';
import { Switch } from '@/ui/Switch';
import { T } from '@/ui/Text';
import { EDGE } from '@/ui/theme';
import { ago } from '@/ui/time';
import { showError, showToast } from '@/ui/toast';
import { TopBar } from '@/ui/TopBar';
import type { NotchSide } from '../../modules/localflow-keyboard';

const cleanups: Record<Cleanup, [name: string, note: string]> = {
  none: ['Off', 'Exactly as spoken'], light: ['Light', 'Punctuation and capitals'], medium: ['Medium', 'Clearer, in your voice'], high: ['High', 'Short, only what you meant'],
};
const keyboardStates = { off: 'Off', on: 'On', 'in use': 'In use' };
const sides: Record<NotchSide, string> = { right: 'Right', left: 'Left' };

export default function Computer() {
  const link = useLink(), sync = useSync(), settings = useSettings(), trash = useTrash(), insets = useSafeAreaInsets(), elsewhere = useInOtherApps(), paired = link.phase !== 'unpaired';
  const { widgetPage, systemSearch = true, showLocked = false } = usePrefs(), pinned = useNode(widgetPage ?? '');
  const pickWidget = () => openSheet(<PagePicker title="Page widget" top="Most recent page" notesOnly onPick={node => setPrefs({ widgetPage: node?.id })} />, { tall: true });
  const pickCleanup = () => openSheet(<ActionList title="Clean up what I say" head={<T tone="soft" style={{ paddingHorizontal: 24, paddingBottom: 6 }}>Speech always becomes text on your computer. Any step but Off then sends that text to the model Niwa uses.</T>} actions={(Object.keys(cleanups) as Cleanup[]).map(id => ({ label: cleanups[id][0], note: cleanups[id][1], checked: settings.cleanup === id, run: () => setSettings({ cleanup: id }) }))} />);
  const pickLook = () => openSheet(<ThemeSheet />, { tall: true });
  const pickLanguage = () => openSheet(<ChoiceSheet title="Language I speak" choices={languageChoices} value={settings.language} name={languageName} onPick={language => setSettings({ language })} />, { tall: true });
  const pickSide = () => elsewhere && openSheet(<ActionList title="Side notch" actions={(Object.keys(sides) as NotchSide[]).map(side => ({ label: sides[side], checked: elsewhere.notch.side === side, run: () => elsewhere.moveNotch(side) }))} />);
  const forget = () => openSheet(<ActionList title={`Remove ${link.computer ?? 'the computer'}?`} head={<T tone="soft" style={{ paddingHorizontal: 24, paddingBottom: 6 }}>{`Your pages stay on this phone and stop changing with the computer.${sync.unsent ? ` ${sync.unsent} of them were never sent.` : ''}`}</T>}
    actions={[{ icon: 'trash', label: 'Remove', danger: true, run: () => void unpair().then(() => showToast('Computer removed'), showError) }, { label: 'Keep it', run: () => undefined }]} />);
  return (
    <Glass>
      <TopBar title="Settings" quietTitle />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        <View style={styles.head}>
          <T variant="display" accessibilityRole="header">{paired ? link.computer ?? 'Your computer' : 'No computer yet'}</T>
          <T tone="soft">{paired ? link.phase === 'online' ? `Connected ${link.via === 'away' ? 'from away' : 'over the home network'}.` : `${linkWords(link, sync)}.` : 'Your voice becomes text on your own computer. Connect it once and the phone finds it by itself.'}</T>
          {link.error && <T accessibilityRole="alert">{link.error}</T>}
          <View style={styles.buttons}>
            {!paired && <Button icon="scan" label="Connect your computer" onPress={() => router.push('/pair')} />}
            {link.phase === 'offline' && <Button icon="retry" label="Look again" onPress={reconnect} />}
          </View>
        </View>
        {paired && <Section>
          <Line label="Speech model" value={link.model || (link.phase === 'online' ? 'Starts with your first words' : 'Known when connected')} />
          <Line label="Pages" value={sync.phase === 'syncing' ? `Fetching, ${sync.done} of ${sync.total}` : sync.lastSync ? `In step ${ago(sync.lastSync)}` : 'Not fetched yet'} />
          {sync.unsent > 0 && <Line label="Waiting to be sent" value={String(sync.unsent)} />}
          {sync.conflicts > 0 && <Line label="Changed in two places" value={String(sync.conflicts)} />}
        </Section>}
        <Section title="Recordings from this phone">
          <Line label="Language I speak" value={languageName(settings.language)} onPress={pickLanguage} />
          <Line label="Clean up" value={cleanups[settings.cleanup][0]} onPress={pickCleanup} />
        </Section>
        {elsewhere && <Section title="In other apps">
          <Line label="Side notch" right={<Switch value={elsewhere.notch.on} label="Side notch" onChange={elsewhere.turnNotch} />} />
          <T variant="small" tone="faint" style={styles.note}>In any app, touch the line at the side of the screen and tap the microphone. The words are copied, ready to paste.</T>
          {elsewhere.notch.on && <Line label="Side" value={sides[elsewhere.notch.side]} onPress={pickSide} />}
          <Line label="Voice keyboard" value={keyboardStates[elsewhere.keyboard]} onPress={elsewhere.openKeyboard} />
        </Section>}
        {system && <Section title="Home screen and search">
          <Line label="Page widget" value={widgetPage ? pinned?.label ?? 'Choose a page' : 'Most recent page'} onPress={pickWidget} />
          <Line label="Show titles when locked" right={<Switch label="Show titles when locked" value={showLocked} onChange={value => setPrefs({ showLocked: value })} />} />
          <Line label="Pages in system search" right={<Switch label="Pages in system search" value={systemSearch} onChange={value => setPrefs({ systemSearch: value })} />} />
          <T variant="small" tone="faint" style={styles.note}>Only page names are shared with system search. Results depend on your phone and launcher. Removing your computer clears titles from widgets and search.</T>
        </Section>}
        <Section title="This phone">
          <Line label="Theme" value={themeName(settings)} onPress={pickLook} />
          <Line label="Vibration" right={<Switch value={settings.haptics} label="Vibration" onChange={haptics => setSettings({ haptics })} />} />
          <Line label="Recently deleted" value={trash.length ? String(trash.length) : 'Empty'} onPress={() => router.push('/trash')} />
        </Section>
        {paired && <Section><Press style={styles.line} onPress={forget}><T variant="label" tone="kaki">Remove this computer</T></Press></Section>}
      </ScrollView>
    </Glass>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return <View style={styles.section}>{title && <T variant="small" tone="faint" accessibilityRole="header" style={styles.name}>{title}</T>}{children}</View>;
}
function Line({ label, value, right, onPress }: { label: string; value?: string; right?: ReactNode; onPress?(): void }) {
  const body = <><T variant="label" style={{ flexShrink: 0 }}>{label}</T>{value !== undefined && <T variant="label" tone="soft" numberOfLines={1} style={styles.value}>{value}</T>}{right}{onPress && <Icon name="forward" size={15} tone="faint" />}</>;
  return onPress ? <Press to={.985} style={styles.line} onPress={onPress}>{body}</Press> : <View style={styles.line}>{body}</View>;
}
const styles = StyleSheet.create({
  head: { paddingHorizontal: EDGE, paddingTop: 4, paddingBottom: 22, gap: 4 },
  buttons: { flexDirection: 'row', gap: 10, paddingTop: 10 },
  section: { paddingBottom: 18 },
  name: { paddingHorizontal: EDGE, paddingBottom: 4 },
  line: { minHeight: 44, paddingHorizontal: EDGE, flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' },
  note: { paddingHorizontal: EDGE, paddingBottom: 12, marginTop: -4 },
  value: { flex: 1, textAlign: 'right' },
});
