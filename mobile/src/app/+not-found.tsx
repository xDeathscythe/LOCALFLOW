import { router } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Notice } from '@/ui/Notice';

export default function NotFound() {
  return <View style={{ paddingTop: useSafeAreaInsets().top + 60 }}><Notice title="There is nothing at this link" text="It may point to a page that was moved or deleted." action={{ label: 'Go to pages', run: () => router.replace('/') }} /></View>;
}
