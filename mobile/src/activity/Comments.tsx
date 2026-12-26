import { useEffect, useState, useSyncExternalStore } from 'react';
import { ScrollView, View } from 'react-native';
import { activity } from '@/core';
import { sentence } from '@/core/link/errors';
import { IconButton } from '@/ui/Button';
import { useCloseSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { EDGE } from '@/ui/theme';
import { Composer } from './Composer';

export function Comments({ pageId }: { pageId: string }) {
  const close = useCloseSheet(), [error, fail] = useState('');
  const { host, pending, error: syncError } = useSyncExternalStore(activity.state.subscribe, activity.state.get);
  const [comments, show] = useState(() => activity.comments(pageId));
  useEffect(() => {
    let current = true;
    activity.loadComments(pageId).then(value => { if (current) { show(value); fail(''); } }, err => { if (current) fail(sentence(err)); });
    return () => { current = false; };
  }, [pageId, host, pending]);
  return <View style={{ flex: 1 }}>
    <View style={{ paddingLeft: EDGE, paddingRight: 8, flexDirection: 'row', alignItems: 'center' }}>
      <T variant="heading" accessibilityRole="header" style={{ flex: 1 }}>Page comments</T>
      <IconButton icon="close" label="Close comments" onPress={() => close()} />
    </View>
    <ScrollView contentContainerStyle={{ padding: EDGE, gap: 18 }} keyboardShouldPersistTaps="handled">
      {comments.map(comment => <View key={comment.id}>
        <T variant="small" tone="soft">{comment.by}</T><T selectable>{comment.text || 'Attachment'}</T>
      </View>)}
      {!comments.length && <T tone="soft">No open comments on this page.</T>}
      {(error || syncError) ? <T tone="soft">{error || syncError}</T> : null}
    </ScrollView>
    <Composer label="Add a comment" send={async text => activity.comment(pageId, text)} />
  </View>;
}
