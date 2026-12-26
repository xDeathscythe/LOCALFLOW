import { useRef } from 'react';
import type { FieldDraft, FieldTarget } from '../../../lib/features-drafts';
import type { Property } from '../../../lib/database';
import { toast } from './api';
import { useOptionalDb } from './useDatabase';

export type CellAddress = { id: string; rowId: string; saved?: () => Promise<unknown> };
export const addressOf = (cell: CellAddress | undefined, property: Property) => cell && ({
  id: cell.id, saved: cell.saved,
  target: { kind: 'cell' as const, rowId: cell.rowId, property: property.id, type: property.type },
});
type Address = { id: string; target?: FieldTarget; saved?: () => Promise<unknown> };

/** Each editing session has its own token. A delayed save cannot drop the next edit
 * or a second window's draft. Never rebase the draft on a value received mid-edit. */
export function useFieldDraft() {
  const db = useOptionalDb(), current = useRef<FieldDraft | null>(null), warned = useRef(false);
  const keep = (label: string, before: unknown, value: unknown, address?: Address) => {
    const id = address?.id || db?.database.id;
    if (!id) return;
    const entry = current.current ||= { id, label, token: crypto.randomUUID(), before, target: address?.target, value };
    void window.localflow.notesCall('databaseDraftKeep', { ...entry, value, target: address?.target }).catch(() => {
      if (!warned.current) toast('Could not keep a recovery copy of this edit.', true);
      warned.current = true;
    });
  };
  const finish = (saved?: () => Promise<unknown>) => {
    const entry = current.current;
    if (!entry) return;
    current.current = null;
    const drop = () => window.localflow.notesCall('databaseDraftDrop', { token: entry.token });
    void (saved ? saved().then(drop) : drop()).catch(() => { /* Keep the draft after a failed write. */ });
  };
  return { keep, cancel: () => finish(), saved: (cell?: Pick<CellAddress, 'saved'>) => finish(cell?.saved || db?.whenSaved) };
}
