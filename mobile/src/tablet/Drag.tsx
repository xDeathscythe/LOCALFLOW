import { createContext, useContext, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { feel } from '@/ui/feel';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';

export type Position = 'before' | 'after' | 'inside';
type Target = { id: string; position: Position };
type Drag = {
  refs: Map<string, React.ElementRef<typeof View>>; over?: Target; nesting: boolean;
  set(target?: Target): void; move(id: string, target: Target): void;
};
const Context = createContext<Drag | null>(null);

export function DragArea({ children, move, nesting = false }: React.PropsWithChildren<Pick<Drag, 'move'> & { nesting?: boolean }>) {
  const refs = useMemo(() => new Map<string, React.ElementRef<typeof View>>(), []), [over, set] = useState<Target>();
  return <Context.Provider value={{ refs, over, set, move, nesting }}>{children}</Context.Provider>;
}

/** Measure mounted rows in window coordinates, including scroll offsets and large text.
 * The grip alone captures the gesture, leaving the label and the cells free to scroll. */
export function Draggable({ id, label, children, disabled, menu }: React.PropsWithChildren<{ id: string; label: string; disabled?: boolean; menu(): void }>) {
  const drag = useContext(Context), colors = useColors(), origin = useRef({ x: 0, y: 0 }), serial = useRef(0), [held, hold] = useState(false);
  if (!drag) return children;
  const over = drag.over?.id === id ? drag.over.position : undefined;
  const locate = (x: number, y: number, drop: boolean) => {
    const tick = ++serial.current;
    drag.refs.forEach((ref, key) => {
      if (key === id) return;
      ref.measureInWindow((left, top, width, height) => {
        if (tick !== serial.current || !height || y < top || y >= top + height || x < left || x >= left + width) return;
        const position = drag.nesting && x > left + 80 ? 'inside' : y < top + height / 2 ? 'before' : 'after';
        const target: Target = { id: key, position };
        if (drop) drag.move(id, target); else drag.set(target);
      });
    });
  };
  const release = () => { ++serial.current; hold(false); drag.set(); };
  return <View ref={node => { if (node) drag.refs.set(id, node); else drag.refs.delete(id); }} collapsable={false}
    style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: held || over === 'inside' ? colors.raised : undefined }}>
    {!disabled && <View style={styles.grip}
      onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onResponderTerminate={release}
      onResponderGrant={({ nativeEvent: { pageX, pageY } }) => { origin.current = { x: pageX, y: pageY }; hold(true); feel(); }}
      onResponderMove={({ nativeEvent: { pageX, pageY } }) => locate(pageX, pageY, false)}
      onResponderRelease={({ nativeEvent: { pageX, pageY } }) => {
        release();
        if (Math.hypot(pageX - origin.current.x, pageY - origin.current.y) < 6) menu();
        else locate(pageX, pageY, true);
      }} accessible accessibilityRole="button" accessibilityLabel={'Move ' + label}
      accessibilityHint={drag.nesting ? 'Drag to a grip to reorder or a title to nest. Tap for actions.' : 'Drag to reorder or tap for actions.'}
      accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={menu} onAccessibilityTap={menu}>
      <T variant="heading" tone="soft">⠿</T>
    </View>}
    <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    {over && over !== 'inside' && <View pointerEvents="none" style={{ position: 'absolute', height: 2, left: 4, right: 4, backgroundColor: colors.ink, [over === 'before' ? 'top' : 'bottom']: 0 }} />}
  </View>;
}
const styles = StyleSheet.create({
  grip: { alignItems: 'center', justifyContent: 'center', width: 36, minHeight: 46, touchAction: 'none', userSelect: 'none' },
});
