import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Composer } from '@/activity/Composer';
import { activity, useLink } from '@/core';
import { sentence } from '@/core/link/errors';
import { Glass } from '@/ui/Glass';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import { TopBar } from '@/ui/TopBar';

export default function Conversation() {
  const params = useLocalSearchParams<{ id?: string }>(), [id, select] = useState(params.id), [turn, reload] = useState(0);
  const [chat, update] = useState(() => id ? activity.chat(id) : undefined), [error, fail] = useState('');
  const colors = useColors(), inset = useSafeAreaInsets(), link = useLink(), list = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    let current = true, timer: ReturnType<typeof setTimeout>;
    async function read(id: string) {
      try {
        const result = await activity.loadChat(id);
        if (!current) return;
        update(result); fail('');
        if (result.running) timer = setTimeout(() => void read(id), 1500);
      } catch (err) { if (current) fail(sentence(err)); }
    }
    if (id && link.phase === 'online') void read(id);
    return () => { current = false; clearTimeout(timer); };
  }, [id, turn, link.phase]);
  return <Glass>
    <TopBar title={chat?.title || 'New chat'} />
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingBottom: inset.bottom }}>
      <ScrollView ref={list} onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ padding: EDGE, gap: 20 }}>
        {chat?.messages.map(message => <View key={message.id} style={message.role === 'user' ? { alignSelf: 'flex-end', backgroundColor: colors.raised, borderRadius: 16, padding: 14, maxWidth: '92%' } : {}}>
          <T selectable>{message.text || message.error || (message.status === 'running' ? 'Thinking…' : 'No answer.')}</T>
        </View>)}
      </ScrollView>
      {(link.phase !== 'online' || error) && <T tone="soft" style={{ paddingHorizontal: EDGE }}>{link.phase !== 'online' ? 'Your computer is unreachable. Open LocalFlow there to ask a question.' : error}</T>}
      <Composer label="Ask about your notes" disabled={link.phase !== 'online' || chat?.running}
        send={async text => { const result = await activity.ask(text, id); select(result.chatId); reload(value => value + 1); }} />
    </KeyboardAvoidingView>
  </Glass>;
}
