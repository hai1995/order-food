import type { TableInfo } from '../../shared/types';
import { db } from '../db';
import { mapTableBase } from './helpers';

export interface TableWithState extends TableInfo {
  state: 'idle' | 'dining' | 'billing';
  activeOrderCount: number;
  activeTotalCents: number;
  unpaidCents: number;
}

export function getTablesWithState(storeId: number): TableWithState[] {
  const rows = db
    .prepare('SELECT * FROM tables WHERE store_id = ? ORDER BY sort ASC, id ASC')
    .all(storeId) as any[];
  const activeOrders = db
    .prepare(
      `SELECT id, table_id, status, payment_status, total_cents
       FROM orders
       WHERE store_id = ?
         AND table_id IS NOT NULL
         AND status NOT IN ('pending_payment', 'cancelled')
         AND (status != 'completed' OR payment_status = 'unpaid')`,
    )
    .all(storeId) as any[];

  const grouped = new Map<number, any[]>();
  for (const o of activeOrders) {
    const list = grouped.get(o.table_id) || [];
    list.push(o);
    grouped.set(o.table_id, list);
  }

  return rows.map((row) => {
    const orders = grouped.get(row.id) || [];
    const hasInProgress = orders.some((o) => ['pending', 'preparing', 'ready'].includes(o.status));
    const unpaidCents = orders
      .filter((o) => o.payment_status === 'unpaid')
      .reduce((sum, o) => sum + o.total_cents, 0);
    const state: TableWithState['state'] =
      orders.length === 0 ? 'idle' : hasInProgress ? 'dining' : 'billing';
    return {
      ...mapTableBase(row),
      state,
      activeOrderCount: orders.length,
      activeTotalCents: orders.reduce((sum, o) => sum + o.total_cents, 0),
      unpaidCents,
    };
  });
}

export function getTableById(storeId: number, tableId: number): any | null {
  return db.prepare('SELECT * FROM tables WHERE id = ? AND store_id = ?').get(tableId, storeId) || null;
}
