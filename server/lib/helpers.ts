import type {
  Category,
  Coupon,
  Payment,
  PublicStore,
  Role,
  ServiceRequest,
  TableInfo,
} from '../../shared/types';
import { db, nowIso, randomBytesHex } from '../db';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function startOfDay(d: Date = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function endOfDay(d: Date = new Date()): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

export function addDays(d: Date, days: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

export function shortDateLabel(key: string): string {
  const [, m, d] = key.split('-');
  return `${Number(m)}/${Number(d)}`;
}

export function mapStore(row: any): PublicStore {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    tagline: row.tagline || '',
    description: row.description || '',
    phone: row.phone || '',
    address: row.address || '',
    logo: row.logo || '',
    cover: row.cover || '',
    notice: row.notice || '',
    openTime: row.open_time || '10:00',
    closeTime: row.close_time || '22:00',
    status: row.status === 'closed' ? 'closed' : 'open',
    isOpen: row.status === 'open',
    allowPayLater: !!row.allow_pay_later,
    packingFeeCents: row.packing_fee_cents || 0,
    autoAccept: !!row.auto_accept,
    receiptFooter: row.receipt_footer || '',
  };
}

export function mapCategory(row: any): Category {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    sort: row.sort || 0,
    active: !!row.active,
    dishCount: row.dish_count ?? undefined,
  };
}

export function couponStatus(row: any, now = new Date()): Coupon['status'] {
  if (!row.active) return 'disabled';
  if (row.starts_at && new Date(row.starts_at).getTime() > now.getTime()) return 'upcoming';
  if (row.ends_at && new Date(row.ends_at).getTime() < now.getTime()) return 'expired';
  if (row.total != null && row.used_count >= row.total) return 'used_up';
  return 'available';
}

export function mapCoupon(row: any): Coupon {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description || '',
    type: row.type,
    value: row.value,
    minSpendCents: row.min_spend_cents || 0,
    maxDiscountCents: row.max_discount_cents ?? null,
    total: row.total ?? null,
    usedCount: row.used_count || 0,
    active: !!row.active,
    startsAt: row.starts_at ?? null,
    endsAt: row.ends_at ?? null,
    status: couponStatus(row),
  };
}

export function mapPayment(row: any): Payment {
  return {
    id: row.id,
    amountCents: row.amount_cents,
    method: row.method,
    type: row.type,
    transactionNo: row.transaction_no,
    note: row.note || '',
    operatorName: row.operator_name || undefined,
    createdAt: row.created_at,
  };
}

export function mapRequest(row: any): ServiceRequest {
  return {
    id: row.id,
    storeId: row.store_id,
    tableId: row.table_id ?? null,
    tableName: row.table_name || '',
    orderNo: row.order_no || undefined,
    type: row.type,
    note: row.note || '',
    status: row.status,
    createdAt: row.created_at,
    handledAt: row.handled_at ?? null,
  };
}

export function mapTableBase(row: any): TableInfo {
  return {
    id: row.id,
    name: row.name,
    capacity: row.capacity,
    area: row.area || '',
    qrToken: row.qr_token,
    sort: row.sort || 0,
  };
}

export function getMembershipRole(userId: number, storeId: number): Role | null {
  const row = db
    .prepare('SELECT role FROM store_staff WHERE user_id = ? AND store_id = ?')
    .get(userId, storeId) as any;
  return row ? (row.role as Role) : null;
}

export function orderShortNo(orderNo: string): string {
  return orderNo.slice(-4);
}

export function makeOrderNo(storeId: number): string {
  const d = new Date();
  const prefix = `HW${String(d.getFullYear()).slice(2)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${storeId}`;
  const row = db
    .prepare('SELECT COUNT(*) AS c FROM orders WHERE order_no LIKE ?')
    .get(`${prefix}%`) as any;
  let seq = Number(row.c || 0) + 1;
  let candidate = `${prefix}${String(seq).padStart(3, '0')}`;
  while (db.prepare('SELECT 1 FROM orders WHERE order_no = ?').get(candidate)) {
    seq += 1;
    candidate = `${prefix}${String(seq).padStart(3, '0')}`;
  }
  return candidate;
}

export function makeTransactionNo(prefix = 'T'): string {
  const d = new Date();
  return `${prefix}${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}${randomBytesHex(2).toUpperCase()}`;
}

export function cleanImageUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const v = url.trim();
  if (!v) return '';
  if (v.startsWith('/') || v.startsWith('http://') || v.startsWith('https://')) return v.slice(0, 500);
  return '';
}

export function parseTags(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input.map((x) => String(x).trim()).filter(Boolean).slice(0, 6);
  }
  if (typeof input === 'string') {
    return input
      .split(/[,，、\s]+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 6);
  }
  return [];
}

export function safeJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function todayRange(): { start: string; end: string } {
  return { start: startOfDay().toISOString(), end: endOfDay().toISOString() };
}

export function touchOrder(orderId: number): void {
  db.prepare('UPDATE orders SET updated_at = ? WHERE id = ?').run(nowIso(), orderId);
}
