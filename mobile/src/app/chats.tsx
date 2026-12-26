import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Bar } from '@/activity/Bar';
import { activity, useLink } from '@/core';
import { sentence } from '@/core/link/errors';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { EDGE } from '@/ui/theme';
import { TopBar } from '@/ui/TopBar';

export default function Chats() {
  const [chats, setChats] = useState(activity.chats), [message, setMessage] = useState(''), { phase } = useLink();
  useFocusEffect(useCallback(() => {
    let current = true;
    setChats(activity.chats());
    if (phase === 'online') activity.loadChats().then(result => {
      if (!current) return;
      setChats(result.chats); setMessage(result.enabled ? '' : 'AI is off. Turn it on in Notes settings on your computer.');
    }, error => { if (current) setMessage(sentence(error)); });
    else setMessage('Your computer is unreachable. Open LocalFlow there to ask a question.');
    return () => { current = false; };
  }, [phase]));
  return <Glass>
    <TopBar title="AI chats" />
    <ScrollView contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: 32 }}>
      <View style={{ marginVertical: 12, gap: 12 }}>
        <Button icon="plus" label="New chat" disabled={!!message} onPress={() => router.push('/chat')} />
        {!!message && <T tone="soft">{message}</T>}
      </View>
      {chats.map(({ id, title, running }) => <Press key={id} onPress={() => router.push({ pathname: '/chat', params: { id } })}
        style={{ flexDirection: 'row', gap: 14, alignItems: 'center', minHeight: 56, paddingVertical: 10 }}>
        <Icon name={running ? 'clock' : 'chat'} tone="soft" />
        <T style={{ flex: 1 }}>{title}</T><Icon name="forward" tone="soft" size={15} />
      </Press>)}
    </ScrollView>
    <Bar />
  </Glass>;
}
