import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { useCloseSheet } from './sheets';
import { Input, T } from './Text';
import { useColors } from './theme';

/** Asks for one line of text. */
export function NameSheet({ title, value, action, placeholder, onDone }: { title: string; value?: string; action: string; placeholder?: string; onDone(value: string): void }) {
  const [text, setText] = useState(value ?? ''), close = useCloseSheet(), colors = useColors(), ready = text.trim().length > 0;
  const done = () => { if (!ready) return; close(); if (text.trim() !== value) onDone(text.trim()); };
  return (
    <View style={styles.box}>
      <T variant="heading" accessibilityRole="header">{title}</T>
      <Input autoFocus selectTextOnFocus value={text} onChangeText={setText} onSubmitEditing={done} placeholder={placeholder} returnKeyType="done" accessibilityLabel={title} style={[styles.input, { backgroundColor: colors.raised }]} />
      <Button label={action} disabled={!ready} onPress={done} />
    </View>
  );
}
const styles = StyleSheet.create({ box: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 14, gap: 14 }, input: { minHeight: 52, borderRadius: 15, borderCurve: 'continuous', paddingHorizontal: 16 } });
