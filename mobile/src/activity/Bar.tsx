import { router, usePathname } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { newPage } from '@/pages/actions';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/Button';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';

const places = [['/', 'home', 'Home'], ['/chats', 'chat', 'AI chats'], ['/recordings', 'recordings', 'Meetings'], ['/inbox', 'inbox', 'Inbox']] as const;
export function Bar() {
  const path = usePathname(), colors = useColors(), inset = useSafeAreaInsets();
  return <View style={{ borderTopWidth: 1, borderColor: colors.hairline, paddingBottom: Math.max(inset.bottom, 6), paddingTop: 6 }}>
    <View style={{ alignSelf: 'center', width: '100%', maxWidth: 620, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
      {places.map(([to, icon, label]) => {
        const active = path === to;
        return <Press key={to} accessibilityLabel={label} accessibilityRole="tab" accessibilityState={{ selected: active }}
          onPress={() => { if (!active) router.navigate(to); }}
          style={{ flex: 1, alignItems: 'center', gap: 3, minHeight: 48, justifyContent: 'center' }}>
          <Icon name={icon} tone={active ? 'ink' : 'soft'} width={active ? 2.2 : 1.6} />
          <T variant="small" tone={active ? 'ink' : 'soft'} maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 12 }}>{label}</T>
        </Press>;
      })}
      <IconButton icon="search" label="Search" onPress={() => router.push('/search')} />
      <IconButton icon="plus" label="New page" tone="ground" style={{ backgroundColor: colors.ink, borderRadius: 16 }} onPress={() => void newPage()} />
    </View>
  </View>;
}
