import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useNode, useRecordings, useSettings } from '@/core';
import { Icon, type IconName } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { openPage, openPageActions } from './actions';
import { KindIcon } from './PageIcon';
import { ROW, SIDE } from './TreeRow';

/** The places of the app and the favourites, above the tree, like the sidebar on the computer. */
export function HomeHead() {
  const { favorites } = useSettings(), waiting = useRecordings().filter(recording => recording.state !== 'done').length;
  return (
    <View style={styles.head}>
      <Place icon="search" label="Search" to="/search" />
      <Place icon="recordings" label="Recordings" note={waiting ? `${waiting} waiting` : undefined} to="/recordings" />
      <Place icon="garden" label="Garden" to="/garden" />
      <Place icon="settings" label="Settings" to="/computer" />
      {favorites.length > 0 && <><Heading>Favourites</Heading>{favorites.map(id => <Favorite key={id} id={id} />)}</>}
      <Heading>Notes</Heading>
    </View>
  );
}

const Heading = ({ children }: { children: string }) => <T variant="small" tone="faint" accessibilityRole="header" style={styles.heading}>{children}</T>;

function Place({ icon, label, note, to }: { icon: IconName; label: string; note?: string; to: Href }) {
  return (
    <Press to={.985} wash={useColors().raised} style={styles.row} onPress={() => router.push(to)}>
      <View style={styles.sign}><Icon name={icon} size={18} tone="soft" width={1.5} /></View>
      <T variant="label" style={{ flex: 1 }}>{label}</T>{note && <T variant="small" tone="soft">{note}</T>}
    </Press>
  );
}

function Favorite({ id }: { id: string }) {
  const node = useNode(id), colors = useColors();
  if (!node) return null;
  return (
    <Press to={.985} wash={colors.raised} style={styles.row} onPress={() => openPage(id)} onLongPress={() => openPageActions(node)}>
      <KindIcon kind={node.kind} /><T variant="label" numberOfLines={1} style={{ flex: 1 }}>{node.label || 'Untitled'}</T>
    </Press>
  );
}

const styles = StyleSheet.create({
  head: { paddingTop: 2 },
  row: { height: ROW - 2, marginHorizontal: SIDE, marginVertical: 1, paddingHorizontal: 12, borderRadius: 9, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 13 },
  sign: { width: 19, alignItems: 'center' },
  heading: { paddingHorizontal: SIDE + 12, paddingTop: 22, paddingBottom: 6 },
});
