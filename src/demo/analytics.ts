import { PAYMENT_METHOD_LABEL } from '@shared/types';
import {
  DemoDB,
  DemoError,
  DemoPayment,
  addDays,
  dateKey,
  startOfDay,
  endOfDay,
} from './db';
import {
  mapOrder,
  mapCoupon,
  getOrderById,
  rangeData,
  expireStalePendingPayments,
  listOrders,
  tablesWithState,
} from './logic';

function shortDateLabel(key: string): string {
  const [, m, d] = key.split('-');
  return `${Number(m)}/${Number(d)}`;
}

type PayRow = { amountCents: number; method: string; type: string; createdAt: string };
type SaleRow = { orderType: 'dine_in' | 'takeaway'; totalCents: number; discountCents: number; createdAt: string; items?: any[] };

function buildTrend(from: Date, days: number, payments: PayRow[], orders: SaleRow[]) {
  const revenueByDay = new Map<string, number>();
  const countByDay = new Map<string, number>();
  for (const p of payments) {
    const k = dateKey(new Date(p.createdAt));
    revenueByDay.set(k, (revenueByDay.get(k) || 0) + p.amountCents);
  }
  for (const o of orders) {
    const k = dateKey(new Date(o.createdAt));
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

function buildHourly(payments: PayRow[], orders: SaleRow[]) {
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour: `${String(hour).padStart(2, '0')}:00`,
    revenueCents: 0,
    orderCount: 0,
  }));
  for (const p of payments) buckets[new Date(p.createdAt).getHours()].revenueCents += p.amountCents;
  for (const o of orders) buckets[new Date(o.createdAt).getHours()].orderCount += 1;
  return buckets;
}

function buildTopDishes(db: DemoDB, storeId: number, fromIso: string, toIso: string, limit = 6) {
  const aggregate = new Map<string, { image: string; quantity: number; amountCents: number }>();
  for (const o of db.orders) {
    if (o.storeId !== storeId || o.createdAt < fromIso || o.createdAt > toIso) continue;
    if (['cancelled', 'pending_payment'].includes(o.status)) continue;
    for (const it of o.items) {
      const cur = aggregate.get(it.dishName) || { image: it.image || '', quantity: 0, amountCents: 0 };
      cur.quantity += it.quantity;
      cur.amountCents += it.subtotalCents;
      if (it.image) cur.image = it.image;
      aggregate.set(it.dishName, cur);
    }
  }
  return Array.from(aggregate.entries())
    .map(([dishName, v]) => ({ dishName, image: v.image || '', quantity: v.quantity, amountCents: v.amountCents }))
    .sort((a, b) => b.quantity - a.quantity || b.amountCents - a.amountCents)
    .slice(0, limit);
}

function buildPaymentMix(payments: PayRow[]) {
  const map = new Map<string, { amountCents: number; count: number }>();
  for (const p of payments) {
    const cur = map.get(p.method) || { amountCents: 0, count: 0 };
    cur.amountCents += p.amountCents;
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

function buildTypeMix(orders: SaleRow[]) {
  const map = new Map<'dine_in' | 'takeaway', { count: number; amountCents: number }>();
  for (const o of orders) {
    const t = o.orderType === 'dine_in' ? 'dine_in' : 'takeaway';
    const cur = map.get(t) || { count: 0, amountCents: 0 };
    cur.count += 1;
    cur.amountCents += o.totalCents;
    map.set(t, cur);
  }
  return (['dine_in', 'takeaway'] as const).map((type) => ({
    type,
    label: type === 'dine_in' ? '堂食' : '到店自取',
    count: map.get(type)?.count || 0,
    amountCents: map.get(type)?.amountCents || 0,
  }));
}

function mapPayments(db: DemoDB, payments: DemoPayment[]): PayRow[] {
  void db;
  return payments.map((p) => ({
    amountCents: p.amountCents,
    method: p.method,
    type: p.type,
    createdAt: p.createdAt,
  }));
}

export function buildOverview(db: DemoDB, storeId: number) {
  expireStalePendingPayments(db, storeId);
  const now = new Date();
  const start = startOfDay(now).toISOString();
  const end = endOfDay(now).toISOString();
  const start7 = startOfDay(addDays(now, -6)).toISOString();

  const paymentsTodayRaw = db.payments.filter((p) => p.storeId === storeId && p.createdAt >= start && p.createdAt <= end);
  const payments7Raw = db.payments.filter((p) => p.storeId === storeId && p.createdAt >= start7 && p.createdAt <= end);
  const salesTodayRaw = db.orders.filter(
    (o) =>
      o.storeId === storeId &&
      o.createdAt >= start &&
      o.createdAt <= end &&
      !['cancelled', 'pending_payment'].includes(o.status),
  );
  const sales7Raw = db.orders.filter(
    (o) =>
      o.storeId === storeId &&
      o.createdAt >= start7 &&
      o.createdAt <= end &&
      !['cancelled', 'pending_payment'].includes(o.status),
  );

  const paymentsToday = mapPayments(db, paymentsTodayRaw);
  const salesToday = salesTodayRaw.map((o) => ({
    orderType: o.orderType,
    totalCents: o.totalCents,
    discountCents: o.discountCents,
    createdAt: o.createdAt,
  }));
  const revenueCents = paymentsToday.reduce((s, p) => s + p.amountCents, 0);
  const refundCents = Math.abs(paymentsToday.filter((p) => p.type === 'refund').reduce((s, p) => s + p.amountCents, 0));
  const salesTotal = salesToday.reduce((s, o) => s + o.totalCents, 0);
  const orderCount = salesToday.length;
  const avgTicketCents = orderCount ? Math.round(salesTotal / orderCount) : 0;

  const pendingCount = db.orders.filter((o) => o.storeId === storeId && o.status === 'pending').length;
  const preparingCount = db.orders.filter((o) => o.storeId === storeId && o.status === 'preparing').length;
  const readyCount = db.orders.filter((o) => o.storeId === storeId && o.status === 'ready').length;
  const unpaidCents = db.orders
    .filter(
      (o) =>
        o.storeId === storeId &&
        o.paymentStatus === 'unpaid' &&
        ['pending', 'preparing', 'ready', 'completed'].includes(o.status),
    )
    .reduce((s, o) => s + o.totalCents, 0);

  const tables = tablesWithState(db, storeId) as ReturnType<typeof tablesWithState>;
  const pendingRequests = db.serviceRequests
    .filter((r) => r.storeId === storeId && r.status === 'pending')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 20)
    .map((r) => {
      const order = r.orderNo ? db.orders.find((o) => o.orderNo === r.orderNo) : null;
      return { ...r, orderNo: r.orderNo || order?.orderNo };
    });

  return {
    today: {
      revenueCents,
      orderCount,
      avgTicketCents,
      pendingCount,
      preparingCount,
      readyCount,
      unpaidCents,
      refundCents,
      diningTableCount: tables.filter((t) => t.state !== 'idle').length,
      totalTables: tables.length,
    },
    trend: buildTrend(
      startOfDay(addDays(now, -6)),
      7,
      mapPayments(db, payments7Raw),
      sales7Raw.map((o) => ({
        orderType: o.orderType,
        totalCents: o.totalCents,
        discountCents: o.discountCents,
        createdAt: o.createdAt,
      })),
    ),
    recentOrders: listOrders(db, storeId, { limit: 6 }),
    topDishes: buildTopDishes(db, storeId, start, end, 5),
    tables,
    pendingRequests,
    paymentMix: buildPaymentMix(paymentsToday),
  };
}

export function buildReport(db: DemoDB, storeId: number, query: URLSearchParams) {
  const now = new Date();
  let range = String(query.get('range') || '7d');
  let days = 7;
  let startDate = startOfDay(addDays(now, -6));
  let endDate = endOfDay(now);
  if (range === 'today') {
    days = 1;
    startDate = startOfDay(now);
    endDate = endOfDay(now);
  } else if (range === '30d') {
    days = 30;
    startDate = startOfDay(addDays(now, -29));
    endDate = endOfDay(now);
  } else if (range === 'custom') {
    const fromStr = String(query.get('from') || '');
    const toStr = String(query.get('to') || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromStr) || !/^\d{4}-\d{2}-\d{2}$/.test(toStr)) {
      throw new DemoError('日期格式不正确，应为 YYYY-MM-DD');
    }
    const fromD = new Date(`${fromStr}T00:00:00`);
    const toD = new Date(`${toStr}T23:59:59.999`);
    if (Number.isNaN(fromD.getTime()) || Number.isNaN(toD.getTime()) || fromD > toD) {
      throw new DemoError('日期范围不正确');
    }
    const diffDays = Math.floor((startOfDay(toD).getTime() - startOfDay(fromD).getTime()) / 86400000) + 1;
    if (diffDays > 92) throw new DemoError('自定义范围最多支持 92 天');
    days = diffDays;
    startDate = fromD;
    endDate = toD;
    range = 'custom';
  } else {
    range = '7d';
  }
  const fromIso = startDate.toISOString();
  const toIso = endDate.toISOString();
  const paymentsRaw = db.payments.filter((p) => p.storeId === storeId && p.createdAt >= fromIso && p.createdAt <= toIso);
  const ordersRaw = db.orders.filter(
    (o) =>
      o.storeId === storeId &&
      o.createdAt >= fromIso &&
      o.createdAt <= toIso &&
      !['cancelled', 'pending_payment'].includes(o.status),
  );
  const payments = mapPayments(db, paymentsRaw);
  const salesOrders = ordersRaw.map((o) => ({
    orderType: o.orderType,
    totalCents: o.totalCents,
    discountCents: o.discountCents,
    createdAt: o.createdAt,
  }));
  const revenueCents = payments.reduce((s, p) => s + p.amountCents, 0);
  const refundCents = Math.abs(payments.filter((p) => p.type === 'refund').reduce((s, p) => s + p.amountCents, 0));
  const orderCount = salesOrders.length;
  const totalSales = salesOrders.reduce((s, o) => s + o.totalCents, 0);
  const discountCents = salesOrders.reduce((s, o) => s + o.discountCents, 0);
  const unpaidCents = db.orders
    .filter(
      (o) =>
        o.storeId === storeId &&
        o.createdAt >= fromIso &&
        o.createdAt <= toIso &&
        o.paymentStatus === 'unpaid' &&
        ['pending', 'preparing', 'ready', 'completed'].includes(o.status),
    )
    .reduce((s, o) => s + o.totalCents, 0);

  return {
    range,
    from: fromIso,
    to: toIso,
    summary: {
      revenueCents,
      orderCount,
      avgTicketCents: orderCount ? Math.round(totalSales / orderCount) : 0,
      discountCents,
      refundCents,
      unpaidCents,
    },
    trend: buildTrend(startDate, days, payments, salesOrders),
    hourly: buildHourly(payments, salesOrders),
    topDishes: buildTopDishes(db, storeId, fromIso, toIso, 8),
    paymentMix: buildPaymentMix(payments),
    typeMix: buildTypeMix(salesOrders),
  };
}

void mapCoupon;
void getOrderById;
void mapOrder;
void rangeData;
