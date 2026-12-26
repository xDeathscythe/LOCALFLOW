import type { Database } from '../platform/types';

export type Op = 'create' | 'save' | 'rename' | 'move' | 'remove' | 'restore' | 'append' | 'garden';
export type Sent = { operationId: string; value: unknown; version?: number };
export type Entry = { seq: number; op: Op; page: string; value: Record<string, unknown>; sent?: Sent };
type Row = { seq: number; op: Op; page: string; value: string; sent: string | null };
const entry = ({ value, sent, ...row }: Row): Entry => ({ ...row, value: JSON.parse(value) as Entry['value'], sent: sent ? JSON.parse(sent) as Sent : undefined });

export type Outbox = {
  add(op: Op, page: string, value?: object): void;
  all(): Entry[];
  /** The entry of this kind that has not been sent yet and may still be changed. */
  open(page: string, ...ops: Op[]): Entry | undefined;
  change(seq: number, value: object): void;
  send(seq: number, sent: Sent | null): void;
  remove(seq: number): void;
};
export const createOutbox = (db: Database): Outbox => ({
  add: (op, page, value = {}) => db.run('INSERT INTO outbox(op,page,value) VALUES(?,?,?)', op, page, JSON.stringify(value)),
  all: () => db.all<Row>('SELECT * FROM outbox ORDER BY seq').map(entry),
  open(page, ...ops) { const row = db.all<Row>('SELECT * FROM outbox WHERE page=? AND sent IS NULL ORDER BY seq DESC', page).find(row => ops.includes(row.op)); return row && entry(row); },
  change: (seq, value) => db.run('UPDATE outbox SET value=? WHERE seq=?', JSON.stringify(value), seq),
  send: (seq, sent) => db.run('UPDATE outbox SET sent=? WHERE seq=?', sent && JSON.stringify(sent), seq),
  remove: seq => db.run('DELETE FROM outbox WHERE seq=?', seq),
});
