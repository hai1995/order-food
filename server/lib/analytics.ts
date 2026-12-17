import { PAYMENT_METHOD_LABEL, type PaymentMethod } from '../../shared/types';
import { db } from '../db';
import { dateKey, shortDateLabel } from './helpers';

export interface PaymentRow {
  id: number;
  store_id: number;
  order_id: number;
  amount_cents: number;
  method: string;
  type: 'payment' | 'refund';
  created_at: string;
}

export interface SalesOrderRow {
  id: number;
  order_no: string;
  order_type: 'dine_in' | 'takeaway';
  total_cents: number;
  discount_cents: number;
  payment_status: string;
  status: string;
  created_at: string;
}

export function fetchPayments(storeId: number, fromIso: string, toIso: string): PaymentRow[] {
  return db
    .prepare('SELECT * FROM payments WHERE store_id = ? AND created_at >= ? AND created_at <= ? ORDER BY created_at ASC')
    .all(storeId, fromIso, toIso) as PaymentRow[];
}

export function fetchSalesOrders(storeId: number, fromIso: string, toIso: string): SalesOrderRow[] {
  return db
    .prepare(
      `SELECT id, order_no, order_type, total_cents, discount_cents, payment_status, status, created_at
       FROM orders
       WHERE store_id = ? AND created_at >= ? AND created_at <= ?
         AND status NOT IN ('cancelled', 'pending_payment')
       ORDER BY created_at ASC`,
    )
    .all(storeId, fromIso, toIso) as SalesOrderRow[];
}

export function buildTrend(from: Date, days: number, payments: PaymentRow[], orders: SalesOrderRow[]) {
  const revenueByDay = new Map<string, number>();
  const countByDay = new Map<string, number>();
  for (const p of payments) {
    const k = dateKey(new Date(p.created_at));
    revenueByDay.set(k, (revenueByDay.get(k) || 0) + p.amount_cents);
  }
  for (const o of orders) {
    const k = dateKey(new Date(o.created_at));
    countByDay.set(k, (countByDay.get(k) || 0) + 1);
  }
  const result: { date: string; label: string; revenueCents: number; orderCount: number }[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(from);
    d.setDate(d.getDate() + i);
    const k = dateKey(d);
    result.push({
      date: k,
      label: shortDateLabel(k),
      revenueCents: revenueByDay.get(k) || 0,
      orderCount: countByDay.get(k) || 0,
    });
  }
  return result;
}

export function buildHourly(payments: PaymentRow[], orders: SalesOrderRow[]) {
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour: `${String(hour).padStart(2, '0')}:00`,
    revenueCents: 0,
    orderCount: 0,
  }));
  for (const p of payments) {
    const h = new Date(p.created_at).getHours();
    buckets[h].revenueCents += p.amount_cents;
  }
  for (const o of orders) {
    const h = new Date(o.created_at).getHours();
    buckets[h].orderCount += 1;
  }
  return buckets;
}

export function buildTopDishes(storeId: number, fromIso: string, toIso: string, limit = 6) {
  const rows = db
    .prepare(
      `SELECT oi.dish_name AS dishName, MAX(oi.image) AS image,
              SUM(oi.quantity) AS quantity, SUM(oi.subtotal_cents) AS amountCents
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.store_id = ? AND o.created_at >= ? AND o.created_at <= ?
         AND o.status NOT IN ('cancelled', 'pending_payment')
       GROUP BY oi.dish_name
       ORDER BY quantity DESC, amountCents DESC LIMIT ?`,
    )
    .all(storeId, fromIso, toIso, limit) as any[];
  return rows.map((r) => ({
    dishName: r.dishName,
    image: r.image || '',
    quantity: Number(r.quantity) || 0,
    amountCents: Number(r.amountCents) || 0,
  }));
}

export function buildPaymentMix(payments: PaymentRow[]) {
  const map = new Map<string, { amountCents: number; count: number }>();
  for (const p of payments) {
    const cur = map.get(p.method) || { amountCents: 0, count: 0 };
    cur.amountCents += p.amount_cents;
    if (p.type === 'payment') cur.count += 1;
    map.set(p.method, cur);
  }
  return Array.from(map.entries())
    .map(([method, v]) => ({
      method,
      label: PAYMENT_METHOD_LABEL[method] || method,
      amountCents: v.amountCents,
      count: v.count,
    }))
    .filter((x) => x.amountCents !== 0 || x.count > 0)
    .sort((a, b) => b.amountCents - a.amountCents);
}

export type PaymentMethodKey = PaymentMethod;

export function buildTypeMix(orders: SalesOrderRow[]) {
  const map = new Map<'dine_in' | 'takeaway', { count: number; amountCents: number }>();
  for (const o of orders) {
    const t = o.order_type === 'dine_in' ? 'dine_in' : 'takeaway';
    const cur = map.get(t) || { count: 0, amountCents: 0 };
    cur.count += 1;
    cur.amountCents += o.total_cents;
    map.set(t, cur);
  }
  const types: ('dine_in' | 'takeaway')[] = ['dine_in', 'takeaway'];
  return types.map((type) => ({
    type,
    label: type === 'dine_in' ? '堂食' : '到店自取',
    count: map.get(type)?.count || 0,
    amountCents: map.get(type)?.amountCents || 0,
  }));
}
