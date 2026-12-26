import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Icon } from '@/ui/Icon';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import type { Command, EditorState, ListKind, Mark } from './contract';
import { Tool } from './Tool';

type Props = { mention(): void; comment(): void; image(): void; state: EditorState; run(command: Command): void; canTalk: boolean; onTalk(): void };
const NEXT_LIST: Record<string, ListKind | 'paragraph'> = { bulletList: 'orderedList', orderedList: 'paragraph' };
const STYLES = [['paragraph', 'Text'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['blockquote', 'Quote'], ['codeBlock', 'Code']] as const;
const MARKS: [Mark, string][] = [['bold', 'Bold'], ['italic', 'Italic'], ['underline', 'Underline'], ['strike', 'Strikethrough'], ['code', 'Inline code']];

export function Toolbar({ mention, comment, image, state, run, canTalk, onTalk }: Props) {
  const colors = useColors(), [styling, setStyling] = useState(false), title = state.focus === 'title', { style } = state, turn = (kind: string) => run({ do: 'turn', kind });
  return (
    <View style={styles.row}>
      {styling && !title && <Tool glyph="back" label="Back to all tools" onPress={() => setStyling(false)} />}
      <ScrollView key={String(styling)} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={styles.tools} style={{ flex: 1 }}>
        {styling && !title ? <>
          {STYLES.map(([kind, label]) => <Tool key={kind} glyph={kind === 'blockquote' || kind === 'codeBlock' ? kind : undefined} label={label} on={style === kind} onPress={() => turn(kind)}>
            <T variant="label" maxFontSizeMultiplier={1.15} style={{ color: style === kind ? colors.ink : colors.soft, fontWeight: kind === 'paragraph' ? '400' : '600', paddingHorizontal: 9, fontSize: { paragraph: 15, h1: 17, h2: 15.5, h3: 14 }[kind as 'h1'] }}>{kind === 'paragraph' ? 'Text' : kind.toUpperCase()}</T></Tool>)}
          <View style={[styles.line, { backgroundColor: colors.hairline }]} />
          {MARKS.map(([mark, label]) => <Tool key={mark} glyph={mark} label={label} on={state.marks.includes(mark)} onPress={() => run({ do: 'mark', mark })} />)}
        </> : <>
          <Tool glyph="mic" label="Dictate" disabled={!canTalk} onPress={onTalk} />
          {!title && <>
            <Tool glyph="add" label="Add a block" on={state.slash !== null} onPress={() => run({ do: 'blocks' })} />
            <Tool label="Mention a page" onPress={mention}><Icon name="email" tone="soft" /></Tool>
            <Tool label="Page comments" onPress={comment}><Icon name="chat" tone="soft" /></Tool>
            <Tool glyph="image" label="Add image" onPress={image} />
            <Tool label="Block actions: colour, move, duplicate or delete" onPress={() => run({ do: 'pick' })}><Icon name="more" tone="soft" /></Tool>
            <Tool glyph="style" label="Text style" on={/^h\d$/.test(style)} onPress={() => setStyling(true)} />
            <Tool glyph={style === 'orderedList' ? 'orderedList' : 'bulletList'} label={style === 'orderedList' ? 'Numbered list' : 'Bullet list'} on={style === 'bulletList' || style === 'orderedList'} onPress={() => turn(NEXT_LIST[style] ?? 'bulletList')} />
            <Tool glyph="taskList" label="To-do list" on={style === 'taskList'} onPress={() => turn(style === 'taskList' ? 'paragraph' : 'taskList')} />
            <Tool glyph="bold" label="Bold" on={state.marks.includes('bold')} onPress={() => run({ do: 'mark', mark: 'bold' })} />
            <Tool glyph="link" label="Link" on={state.link} onPress={() => run({ do: 'link' })} />
            <Tool glyph="indent" label="Indent" disabled={!state.indent} onPress={() => run({ do: 'indent' })} />
            <Tool glyph="outdent" label="Outdent" disabled={!state.outdent} onPress={() => run({ do: 'outdent' })} />
            <Tool glyph="undo" label="Undo" disabled={!state.undo} onPress={() => run({ do: 'undo' })} />
            <Tool glyph="redo" label="Redo" disabled={!state.redo} onPress={() => run({ do: 'redo' })} />
          </>}
        </>}
      </ScrollView>
      <View style={[styles.line, { backgroundColor: colors.hairline }]} />
      <Tool glyph="keyboard" label="Hide keyboard" onPress={() => run({ do: 'leave' })} />
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', height: 48, paddingHorizontal: 2 },
  tools: { alignItems: 'center', gap: 1 },
  line: { width: 1, height: 24, marginHorizontal: 3 },
});
