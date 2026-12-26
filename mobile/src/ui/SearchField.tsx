import { forwardRef } from 'react';
import { StyleSheet, type TextInputInstance, type TextInputProps, View } from 'react-native';
import { IconButton } from './Button';
import { Icon } from './Icon';
import { Input } from './Text';
import { useColors } from './theme';

export const SearchField = forwardRef<TextInputInstance, TextInputProps & { value: string; onChangeText(value: string): void }>(function SearchField({ style, ...props }, ref) {
  const colors = useColors();
  return (
    <View style={[styles.field, { backgroundColor: colors.stone }, style]}>
      <Icon name="search" size={17} tone="soft" />
      <Input ref={ref} autoCorrect={false} autoCapitalize="none" returnKeyType="search" accessibilityLabel={props.placeholder} {...props} style={styles.input} />
      {props.value.length > 0 && <IconButton icon="close" label="Clear" size={18} tone="soft" onPress={() => props.onChangeText('')} />}
    </View>
  );
});
const styles = StyleSheet.create({ field: { height: 42, borderRadius: 11, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', paddingLeft: 13, paddingRight: 2, gap: 10 }, input: { flex: 1, height: 42 } });
