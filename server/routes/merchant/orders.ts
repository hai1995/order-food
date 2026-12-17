import { Router } from 'express';
import type { OrderStatus } from '../../../shared/types';
import { db } from '../../db';
import { AppError } from '../../lib/errors';
import { h } from '../../lib/http';
import { addDays, endOfDay, startOfDay, todayRange } from '../../lib/helpers';
import {
  createOrder,
  expireStalePendingPayments,
  getOrderById,
  listOrders,
  payOrder,
  transitionOrder,
  type OrderItemInput,
} from '../../lib/orders';
import { getTablesWithState } from '../../lib/tables';
import { fetchPayments } from '../../lib/analytics';
import { requireRoles } from '../../auth';

const router = Router();

function rangeBounds(range: string): { from?: string; to?: string } {
  const now = new Date();
  if (range === 'today') {
    const { start, end } = todayRange();
    return { from: start, to: end };
  }
  if (range === '7d') {
    return {
      from: startOfDay(addDays(now, -6)).toISOString(),
      to: endOfDay(now).toISOString(),
    };
  }
  return {};
}

function assertOrderInStore(orderId: number, storeId: number) {
  const row = db.prepare('SELECT id, store_id FROM orders WHERE id = ?').get(orderId) as any;
  if (!row) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
  if (row.store_id !== storeId) throw new AppError('无权访问该订单', 403, 'FORBIDDEN');
}

router.get(
  '/orders',
  h((req, res) => {
    const storeId = req.auth!.storeId;
    expireStalePendingPayments(storeId);
    const range = String(req.query.range || 'today');
    const status = String(req.query.status || '');
    const keyword = String(req.query.keyword || '').trim();
    const tableId = req.query.tableId ? Number(req.query.tableId) : undefined;
    const { from, to } = rangeBounds(range);

    const where = ['store_id = ?'];
    const params: any[] = [storeId];
    if (from) {
      where.push('created_at >= ?');
      params.push(from);
    }
    if (to) {
      where.push('created_at <= ?');
      params.push(to);
    }
    const countRows = db
      .prepare(`SELECT status, COUNT(*) AS c FROM orders WHERE ${where.join(' AND ')} GROUP BY status`)
      .all(...params) as any[];
    const counts: Record<string, number> = {
      all: 0,
      pending_payment: 0,
      pending: 0,
      preparing: 0,
      ready: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const r of countRows) {
      counts[r.status] = Number(r.c);
      counts.all += Number(r.c);
    }

    const orders = listOrders(storeId, {
      status: status || undefined,
      from,
      to,
      keyword: keyword || undefined,
      tableId: tableId || undefined,
      limit: 300,
    });
    res.json({ orders, counts });
  }),
);

router.get(
  '/orders/:id',
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    assertOrderInStore(id, storeId);
    const order = getOrderById(id, { includePayments: true });
    if (!order) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
    res.json({ order });
  }),
);

router.patch(
  '/orders/:id/status',
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const role = req.auth!.role;
    const id = Number(req.params.id);
    assertOrderInStore(id, storeId);
    const target = String(req.body?.status || '') as OrderStatus;
    const allowed: OrderStatus[] = ['preparing', 'ready', 'completed', 'cancelled'];
    if (!allowed.includes(target)) throw new AppError('不支持的订单状态');
    if (target === 'cancelled' && role === 'kitchen') {
      throw new AppError('后厨账号不能取消订单，请联系店长或收银员', 403, 'FORBIDDEN');
    }
    const order = transitionOrder(id, target, {
      operatorId: req.auth!.user.id,
      reason: req.body?.reason ? String(req.body.reason) : undefined,
    });
    delete order.accessToken;
    res.json({ order });
  }),
);

router.post(
  '/orders/:id/pay',
  requireRoles('owner', 'manager', 'cashier'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    assertOrderInStore(id, storeId);
    const method = String(req.body?.method || '');
    const order = payOrder(id, method, req.auth!.user.id);
    delete order.accessToken;
    res.json({ order });
  }),
);

router.post(
  '/orders',
  requireRoles('owner', 'manager', 'cashier'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const body = req.body || {};
    const orderType = body.orderType === 'dine_in' ? 'dine_in' : 'takeaway';
    let tableId: number | null = null;
    if (orderType === 'dine_in') {
      tableId = Number(body.tableId || 0);
      if (!tableId) throw new AppError('堂食开单请选择桌台');
    }
    if (!Array.isArray(body.items) || !body.items.length) throw new AppError('请先选择菜品');
    const items: OrderItemInput[] = body.items.map((it: any) => ({
      dishId: Number(it.dishId),
      quantity: Number(it.quantity),
      optionIds: Array.isArray(it.optionIds) ? it.optionIds.map((x: any) => Number(x)) : [],
      note: typeof it.note === 'string' ? it.note : '',
    }));
    const order = createOrder({
      storeId,
      tableId,
      orderType,
      items,
      note: String(body.note || ''),
      customerName: String(body.customerName || ''),
      dinnerCount: body.dinnerCount ? Number(body.dinnerCount) : null,
      source: 'cashier',
      paymentMode: 'unpaid',
      operatorId: req.auth!.user.id,
    });
    let finalOrder = order;
    if (body.payNow) {
      const method = ['cash', 'wechat', 'alipay', 'card'].includes(String(body.paymentMethod))
        ? String(body.paymentMethod)
        : 'cash';
      finalOrder = payOrder(order.id, method, req.auth!.user.id);
    }
    delete finalOrder.accessToken;
    res.status(201).json({ order: finalOrder });
  }),
);

router.get(
  '/cashier',
  requireRoles('owner', 'manager', 'cashier'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    expireStalePendingPayments(storeId);
    const tables = getTablesWithState(storeId);
    const activeOrders = listOrders(storeId, { active: true, limit: 300, order: 'asc' });
    const byTable = new Map<number, typeof activeOrders>();
    for (const o of activeOrders) {
      if (o.tableId == null) continue;
      const list = byTable.get(o.tableId) || [];
      list.push(o);
      byTable.set(o.tableId, list);
      delete o.accessToken;
    }
    const unpaidTakeaway = listOrders(storeId, { unpaidOnly: true, limit: 100, order: 'asc' }).filter(
      (o) => o.orderType === 'takeaway' && o.status !== 'pending_payment',
    );
    const { start: from, end: to } = todayRange();
    const payments = fetchPayments(storeId, from, to);
    const revenueCents = payments.reduce((s, p) => s + p.amount_cents, 0);
    const cashCents = payments.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amount_cents, 0);
    const onlineCents = revenueCents - cashCents;
    const unpaidCents = [...activeOrders, ...unpaidTakeaway]
      .filter((o) => o.paymentStatus === 'unpaid')
      .reduce((s, o) => s + o.totalCents, 0);

    res.json({
      tables: tables.map((t) => ({ ...t, orders: byTable.get(t.id) || [] })),
      unpaidTakeaway,
      today: { revenueCents, cashCents, onlineCents, unpaidCents },
    });
  }),
);

router.post(
  '/cashier/checkout',
  requireRoles('owner', 'manager', 'cashier'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const method = String(req.body?.method || '');
    if (!['cash', 'wechat', 'alipay', 'card'].includes(method)) throw new AppError('请选择收款方式');
    const orderIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds.map((x: any) => Number(x)).filter(Boolean) : [];
    const complete = !!req.body?.complete;
    if (!orderIds.length) throw new AppError('请选择需要收款的账单');

    let paidCents = 0;
    const touched: number[] = [];
    for (const id of orderIds) {
      assertOrderInStore(id, storeId);
      let current = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as any;
      if (!current || current.status === 'cancelled') continue;
      if (current.payment_status === 'unpaid') {
        const updated = payOrder(id, method, req.auth!.user.id);
        paidCents += current.total_cents;
        current = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as any;
        void updated;
      }
      if (complete && ['pending', 'preparing', 'ready'].includes(current.status)) {
        const chain: Record<string, OrderStatus[]> = {
          pending: ['preparing', 'ready', 'completed'],
          preparing: ['ready', 'completed'],
          ready: ['completed'],
        };
        for (const next of chain[current.status] || []) {
          transitionOrder(id, next, { operatorId: req.auth!.user.id });
        }
        current = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as any;
      }
      touched.push(id);
    }
    if (!touched.length) throw new AppError('所选账单均已取消或无需处理');
    const orders = touched.map((id) => {
      const o = getOrderById(id, { includePayments: true });
      if (o) delete o.accessToken;
      return o;
    });
    res.json({ orders, paidCents });
  }),
);

export default router;
