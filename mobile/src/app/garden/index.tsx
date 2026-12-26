import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { garden, onGarden } from '@/core';
import { GardenTile } from '@/garden/GardenTile';
import { ActionList } from '@/ui/ActionList';
import { IconButton } from '@/ui/Button';
import { useEndSpace } from '@/ui/dock-space';
import { Glass } from '@/ui/Glass';
import { NameSheet } from '@/ui/NameSheet';
import { Notice } from '@/ui/Notice';
import { openSheet } from '@/ui/sheets';
import { showError, showToast } from '@/ui/toast';
import { TopBar } from '@/ui/TopBar';
import { WordShapes } from '@/voice/WordShapes';
import type { Garden, GardenSummary } from '~/src/garden/types';

type List = { gardens: GardenSummary[] };
const open = (id: string) => router.push({ pathname: '/garden/[id]', params: { id } });

export default function Gardens() {
  const [gardens, setGardens] = useState<GardenSummary[]>(), [problem, setProblem] = useState<string>(), space = useEndSpace();
  const load = useCallback(() => { garden<List>('list').then(({ gardens: list }) => { setGardens(list); setProblem(undefined); }, error => setProblem(error instanceof Error ? error.message : String(error))); }, []);
  useEffect(() => { load(); return onGarden(load); }, [load]);
  const create = () => void garden<Garden>('create', {}).then(made => open(made.id), showError);
  const remove = async (item: GardenSummary) => {
    try { setGardens((await garden<List>('remove', { id: item.id })).gardens); showToast(`${item.title || 'The garden'} was deleted`, { label: 'Undo', run: () => void garden<List>('restore', { id: item.id }).then(list => setGardens(list.gardens), showError) }); } catch (error) { showError(error); }
  };
  const actions = (item: GardenSummary) => openSheet(<ActionList title={item.title || 'Untitled garden'} actions={[
    { icon: 'open', label: 'Open', run: () => open(item.id) },
    { icon: 'rename', label: 'Rename', run: () => openSheet(<NameSheet title="Rename" value={item.title} action="Save name" onDone={title => void garden('edit', { id: item.id, ops: [{ type: 'title', title }] }).then(load, showError)} />) },
    { icon: 'trash', label: 'Delete', danger: true, run: () => void remove(item) },
  ]} />);
  return (
    <Glass>
      <TopBar title="Garden"><IconButton icon="plus" tone="soft" label="New garden" onPress={create} /></TopBar>
      <FlashList data={gardens ?? []} keyExtractor={item => item.id} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: space }}
        ListEmptyComponent={problem ? <Notice title="The gardens could not be opened" text={problem} action={{ label: 'Try again', run: load }} />
          : gardens ? <View style={{ marginHorizontal: -20 }}><Notice title="No garden yet" text="A garden is a place to think out loud. Each thing you say becomes a stone; stones that belong together share their rings." action={{ label: 'New garden', run: create }} /></View>
          : <WordShapes id="gardens" height={18} />}
        renderItem={({ item }) => <GardenTile garden={item} onPress={() => open(item.id)} onLongPress={() => actions(item)} />} />
    </Glass>
  );
}
