import { useWindowDimensions } from 'react-native';
import { editLayout, useNode, type DatabaseRow } from '@/core';
import { DragArea, Draggable, type Position } from '@/tablet/Drag';
import { ActionList } from '@/ui/ActionList';
import { openSheet } from '@/ui/sheets';
import { showError } from '@/ui/toast';
import type { ViewProps } from './DatabaseScreen';

type Props = Pick<ViewProps, 'databaseId' | 'revision' | 'rows' | 'view'>;
export function RowOrder({ children, databaseId, revision, view }: React.PropsWithChildren<Props>) {
  const { width } = useWindowDimensions();
  if (!revision || width < 620 || (Array.isArray(view?.sorts) && view.sorts.length)) return children;
  return <DragArea move={(id, target) => move(databaseId, revision, id, target.id, target.position)}>{children}</DragArea>;
}
function move(databaseId: string, revision: string, id: string, anchor: string, position: Position) {
  void editLayout({ id: databaseId, revision, reorder: { id, [position === 'after' ? 'afterId' : 'beforeId']: anchor } }).catch(showError);
}
export function Movable({ children, row, rows, label, databaseId, revision }: React.PropsWithChildren<Props & { row: DatabaseRow; label: string }>) {
  const locked = useNode(row.pageId ?? row.id)?.presentation?.locked;
  const menu = () => {
    const index = rows.indexOf(row);
    openSheet(<ActionList title={label} actions={[
      index > 0 && { label: 'Move up', run: () => move(databaseId, revision!, row.id, rows[index - 1].id, 'before') },
      index + 1 < rows.length && { label: 'Move down', run: () => move(databaseId, revision!, row.id, rows[index + 1].id, 'after') },
    ]} />);
  };
  return <Draggable id={row.id} label={label} menu={menu} disabled={locked}>{children}</Draggable>;
}
