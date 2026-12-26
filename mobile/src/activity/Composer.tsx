import { useState } from 'react';
import { View } from 'react-native';
import { IconButton } from '@/ui/Button';
import { Input } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { showError } from '@/ui/toast';

export function Composer({ label, disabled, send }: { label: string; disabled?: boolean; send(text: string): Promise<void> }) {
  const [draft, setDraft] = useState(''), [busy, setBusy] = useState(false), colors = useColors();
  async function submit() {
    setBusy(true);
    try { await send(draft.trim()); setDraft(''); } catch (error) { showError(error); } finally { setBusy(false); }
  }
  return <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.raised, borderRadius: 18, paddingLeft: 16, paddingRight: 4, minHeight: 52, margin: 12 }}>
    <Input multiline value={draft} editable={!busy} onChangeText={setDraft} placeholder={label} accessibilityLabel={label}
      maxLength={100000} style={{ flex: 1, maxHeight: 124, paddingVertical: 10 }} />
    <IconButton icon="send" label="Send" disabled={busy || disabled || !draft.trim()} onPress={() => void submit()} />
  </View>;
}
