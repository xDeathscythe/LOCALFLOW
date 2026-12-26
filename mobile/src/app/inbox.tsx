import { FlashList } from '@shopify/flash-list';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { Bar } from '@/activity/Bar';
import { activity, useLink } from '@/core';
import type { InboxItem } from '@/core/activity';
import { openPage } from '@/pages/actions';
import { ActionList } from '@/ui/ActionList';
import { IconButton } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Notice } from '@/ui/Notice';
import { Press } from '@/ui/Press';
import { openSheet } from '@/ui/sheets';
import { SwipeRow } from '@/ui/SwipeRow';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import { ago } from '@/ui/time';
import { TopBar } from '@/ui/TopBar';

const filters = ['Inbox', 'Later', 'Archived'] as const;
export default function Inbox() {
  const { items, error, pending } = useSyncExternalStore(activity.state.subscribe, activity.state.get), link = useLink();
  const [filter, select] = useState<typeof filters[number]>('Inbox'), colors = useColors(), [now, tick] = useState(Date.now);
  useEffect(() => { void activity.refresh(); const timer = setInterval(() => tick(Date.now()), 15000); return () => clearInterval(timer); }, []);
  const visible = items.filter(item => (item.archived ? 'Archived' : (item.snoozedUntil ?? 0) > now ? 'Later' : 'Inbox') === filter);
  return <Glass>
    <TopBar title="Inbox"><IconButton icon="retry" label="Refresh inbox" onPress={() => void activity.refresh()} /></TopBar>
    <View style={{ flexDirection: 'row', marginHorizontal: EDGE, marginVertical: 8 }}>
      {filters.map(name => <Press key={name} accessibilityState={{ selected: filter === name }} onPress={() => select(name)}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 14, backgroundColor: filter === name ? colors.raised : undefined }}>
        <T variant="label" tone={name === filter ? 'ink' : 'soft'}>{name}</T>
      </Press>)}
    </View>
    {(error || link.phase !== 'online' || pending.length > 0) && <T variant="small" tone="soft" style={{ marginHorizontal: EDGE, marginBottom: 6 }}>
      {link.phase === 'unpaired' ? 'Pair your computer to see its inbox.' : error || (pending.length ? 'Changes are waiting to sync.' : 'Showing the last inbox saved on this phone.')}
    </T>}
    <FlashList data={visible} keyExtractor={item => String(item.id)} renderItem={({ item }) => <Row item={item} now={now} />}
      ListEmptyComponent={<Notice title="Nothing here" text={filter === 'Inbox' ? 'Reminders, mentions and updates appear here.' : filter === 'Later' ? 'Snoozed items return to the inbox when due.' : 'Items you archive appear here.'} />} />
    <Bar />
  </Glass>;
}

function Row({ item, now }: { item: InboxItem; now: number }) {
  const { id, pageId, title, text, read, archived, kind, at, snoozedUntil } = item;
  const open = () => {
    if (!read) activity.change({ id, action: 'read' });
    if (pageId) openPage(pageId);
    else openSheet(<Notice title={title} text={text} />);
  };
  const mark = { icon: 'check', label: read ? 'Mark unread' : 'Mark read', run: () => activity.change({ id, action: read ? 'unread' : 'read' }) } as const;
  const archive = { icon: 'box', label: archived ? 'Restore' : 'Archive', run: () => activity.change({ id, action: archived ? 'restore' : 'archive' }) } as const;
  const menu = () => openSheet(<ActionList title={title} actions={[
    { icon: 'open', label: 'Open', run: open }, mark, archive,
    !archived && { icon: 'clock', label: 'Remind in an hour', run: () => activity.change({ id, action: 'later', until: Date.now() + 3600000 }) },
  ]} />);
  return <SwipeRow left={mark} right={archive}>
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 6 }}>
      <Press onPress={open} onLongPress={menu} accessibilityLabel={title + (read ? '' : ', unread') + '. ' + text}
        style={{ flex: 1, flexDirection: 'row', paddingLeft: EDGE, paddingVertical: 15, gap: 12 }}>
        <Icon name={kind === 'mention' ? 'email' : kind === 'reminder' ? 'clock' : 'inbox'} tone={read ? 'soft' : 'ink'} />
        <View style={{ flex: 1, gap: 4 }}>
          <T variant={read ? 'body' : 'heading'}>{title}</T>
          {!!text && <T variant="label" tone="soft" numberOfLines={3}>{text}</T>}
          <T variant="small" tone="soft">{kind} · {snoozedUntil && snoozedUntil > now ? new Date(snoozedUntil).toLocaleString() : ago(at, now)}</T>
        </View>
      </Press>
      <IconButton icon="more" tone="soft" label={'Actions for ' + title} onPress={menu} />
    </View>
  </SwipeRow>;
}
