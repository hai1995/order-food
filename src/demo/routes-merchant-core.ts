import type { OrderStatus } from '@shared/types';
import { DemoError, buildAuthUser, commit, getUser, setSession, shiftRange } from './db';
import { RequestContext, requireAuth, requireRole } from './context';
import {
  createOrder,
  expireStalePendingPayments,
  getOrderById,
  listOrders,
  mapOrder,
  payOrder,
  tablesWithState,
  transitionOrder,
} from './logic';
import { buildOverview, buildReport } from './analytics';

function assertOrderInStore(ctx: RequestContext, orderId: number, storeId: number) {
  const order = getOrderById(ctx.db, orderId);
  if (!order) throw new DemoError('订单不存在', 404, 'ORDER_NOT_FOUND');
  if (order.storeId !== storeId) throw new DemoError('无权访问该订单', 403, 'FORBIDDEN');
  return order;
}

export function handleAuthRoutes(ctx: RequestContext): { status: number; data: any } | null {
  const { method, pathname, body, db } = ctx;
  if (!pathname.startsWith('/api/auth/')) return null;
  const sub = pathname.slice('/api/auth'.length);

  if (method === 'POST' && sub === '/login') {
    const username = String(body?.username || '').trim();
    const password = String(body?.password || '');
    if (!username || !password) throw new DemoError('请输入账号和密码');
    const user = db.users.find((u) => u.username === username && u.active && u.password === password);
    if (!user) throw new DemoError('账号或密码不正确', 401, 'LOGIN_FAILED');
    const authUser = buildAuthUser(db, user);
    if (!authUser.memberships.length) throw new DemoError('当前账号尚未绑定门店，请联系管理员', 403);
    setSession(user.id);
    return { status: 200, data: { user: authUser } };
  }

  if (method === 'POST' && sub === '/logout') {
    setSession(null);
    return { status: 200, data: { ok: true } };
  }

  if (method === 'GET' && sub === '/me') {
    const auth = (() => {
      try {
        return requireAuth(ctx);
      } catch {
        return null;
      }
    })();
    return { status: 200, data: { user: auth ? buildAuthUser(db, auth.user) : null } };
  }

  if (method === 'POST' && sub === '/change-password') {
    const auth = requireAuth(ctx);
    const oldPassword = String(body?.oldPassword || '');
    const newPassword = String(body?.newPassword || '');
    if (newPassword.length < 6) throw new DemoError('新密码至少需要 6 位');
    if (newPassword.length > 64) throw new DemoError('新密码过长');
    const user = getUser(db, auth.userId);
    if (!user || user.password !== oldPassword) throw new DemoError('原密码不正确');
    user.password = newPassword;
    commit();
    return { status: 200, data: { ok: true } };
  }

  return null;
}

export function handleMerchantCoreRoutes(ctx: RequestContext): { status: number; data: any } | null {
  const { method, pathname, body, db, query } = ctx;
  if (!pathname.startsWith('/api/merchant/')) return null;
  const sub = pathname.slice('/api/merchant'.length);

  if (method === 'GET' && sub === '/overview') {
    const auth = requireAuth(ctx);
    return { status: 200, data: buildOverview(db, auth.storeId) };
  }

  if (method === 'GET' && sub === '/reports') {
    const auth = requireAuth(ctx);
    return { status: 200, data: buildReport(db, auth.storeId, query) };
  }

  if (method === 'GET' && sub === '/orders') {
    const auth = requireAuth(ctx);
    expireStalePendingPayments(db, auth.storeId);
    const range = String(query.get('range') || 'today');
    const status = String(query.get('status') || '');
    const keyword = String(query.get('keyword') || '').trim();
    const tableId = query.get('tableId') ? Number(query.get('tableId')) : undefined;
    const { from, to } = shiftRange(range);
    const scoped = db.orders.filter(
      (o) => o.storeId === auth.storeId && (!from || o.createdAt >= from) && (!to || o.createdAt <= to),
    );
    const counts: Record<string, number> = {
      all: 0,
      pending_payment: 0,
      pending: 0,
      preparing: 0,
      ready: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const o of scoped) {
      counts[o.status] = (counts[o.status] || 0) + 1;
      counts.all += 1;
    }
    const orders = listOrders(db, auth.storeId, {
      status: status || undefined,
      from,
      to,
      keyword: keyword || undefined,
      tableId: tableId || undefined,
      limit: 300,
    });
    return { status: 200, data: { orders, counts } };
  }

  if (method === 'POST' && sub === '/orders') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager', 'cashier');
    const b = body || {};
    const orderType = b.orderType === 'dine_in' ? 'dine_in' : 'takeaway';
    let tableId: number | null = null;
    if (orderType === 'dine_in') {
      tableId = Number(b.tableId || 0);
      if (!tableId) throw new DemoError('堂食开单请选择桌台');
    }
    if (!Array.isArray(b.items) || !b.items.length) throw new DemoError('请先选择菜品');
    const items = b.items.map((it: any) => ({
      dishId: Number(it.dishId),
      quantity: Number(it.quantity),
      optionIds: Array.isArray(it.optionIds) ? it.optionIds.map((x: any) => Number(x)) : [],
      note: typeof it.note === 'string' ? it.note : '',
    }));
    const order = createOrder(db, {
      storeId: auth.storeId,
      tableId,
      orderType,
      items,
      note: String(b.note || ''),
      customerName: String(b.customerName || ''),
      dinnerCount: b.dinnerCount ? Number(b.dinnerCount) : null,
      source: 'cashier',
      paymentMode: 'unpaid',
      operatorId: auth.userId,
    });
    let finalOrder = order;
    if (b.payNow) {
      const payMethod = ['cash', 'wechat', 'alipay', 'card'].includes(String(b.paymentMethod)) ? String(b.paymentMethod) : 'cash';
      finalOrder = payOrder(db, order.id, payMethod, auth.userId);
    }
    delete (finalOrder as any).accessToken;
    return { status: 201, data: { order: finalOrder } };
  }

  const orderIdMatch = sub.match(/^\/orders\/(\d+)$/);
  if (method === 'GET' && orderIdMatch) {
    const auth = requireAuth(ctx);
    const order = assertOrderInStore(ctx, Number(orderIdMatch[1]), auth.storeId);
    return { status: 200, data: { order: mapOrder(db, order, { includePayments: true }) } };
  }

  const orderStatusMatch = sub.match(/^\/orders\/(\d+)\/status$/);
  if (method === 'PATCH' && orderStatusMatch) {
    const auth = requireAuth(ctx);
    const id = Number(orderStatusMatch[1]);
    assertOrderInStore(ctx, id, auth.storeId);
    const target = String(body?.status || '') as OrderStatus;
    const allowed: OrderStatus[] = ['preparing', 'ready', 'completed', 'cancelled'];
    if (!allowed.includes(target)) throw new DemoError('不支持的订单状态');
    if (target === 'cancelled' && auth.role === 'kitchen') {
      throw new DemoError('后厨账号不能取消订单，请联系店长或收银员', 403, 'FORBIDDEN');
    }
    const order = transitionOrder(db, id, target, {
      operatorId: auth.userId,
      reason: body?.reason ? String(body.reason) : undefined,
    });
    delete (order as any).accessToken;
    return { status: 200, data: { order } };
  }

  const orderPayMatch = sub.match(/^\/orders\/(\d+)\/pay$/);
  if (method === 'POST' && orderPayMatch) {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager', 'cashier');
    const id = Number(orderPayMatch[1]);
    assertOrderInStore(ctx, id, auth.storeId);
    const order = payOrder(db, id, String(body?.method || ''), auth.userId);
    delete (order as any).accessToken;
    return { status: 200, data: { order } };
  }

  if (method === 'GET' && sub === '/cashier') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager', 'cashier');
    expireStalePendingPayments(db, auth.storeId);
    const tables = tablesWithState(db, auth.storeId);
    const activeOrders = listOrders(db, auth.storeId, { active: true, limit: 300, order: 'asc' });
    const byTable = new Map<number, typeof activeOrders>();
    for (const o of activeOrders) {
      if (o.tableId == null) continue;
      const list = byTable.get(o.tableId) || [];
      list.push(o);
      byTable.set(o.tableId, list);
    }
    const unpaidTakeaway = listOrders(db, auth.storeId, { unpaidOnly: true, limit: 100, order: 'asc' }).filter(
      (o) => o.orderType === 'takeaway' && o.status !== 'pending_payment',
    );
    const { from, to } = shiftRange('today');
    const payments = db.payments.filter(
      (p) => p.storeId === auth.storeId && p.createdAt >= from! && p.createdAt <= to!,
    );
    const revenueCents = payments.reduce((s, p) => s + p.amountCents, 0);
    const cashCents = payments.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amountCents, 0);
    const unpaidCents = [...activeOrders, ...unpaidTakeaway]
      .filter((o) => o.paymentStatus === 'unpaid')
      .reduce((s, o) => s + o.totalCents, 0);
    return {
      status: 200,
      data: {
        tables: tables.map((t) => ({ ...t, orders: byTable.get(t.id) || [] })),
        unpaidTakeaway,
        today: { revenueCents, cashCents, onlineCents: revenueCents - cashCents, unpaidCents },
      },
    };
  }

  if (method === 'POST' && sub === '/cashier/checkout') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager', 'cashier');
    const payMethod = String(body?.method || '');
    if (!['cash', 'wechat', 'alipay', 'card'].includes(payMethod)) throw new DemoError('请选择收款方式');
    const orderIds = Array.isArray(body?.orderIds)
      ? body.orderIds.map((x: any) => Number(x)).filter(Boolean)
      : [];
    const complete = !!body?.complete;
    if (!orderIds.length) throw new DemoError('请选择需要收款的账单');
    let paidCents = 0;
    const touched: number[] = [];
    for (const id of orderIds) {
      const current = assertOrderInStore(ctx, id, auth.storeId);
      if (current.status === 'cancelled') continue;
      if (current.paymentStatus === 'unpaid') {
        const amount = current.totalCents;
        payOrder(db, id, payMethod, auth.userId);
        paidCents += amount;
      }
      const afterPay = getOrderById(db, id)!;
      if (complete && ['pending', 'preparing', 'ready'].includes(afterPay.status)) {
        const chain: Record<string, OrderStatus[]> = {
          pending: ['preparing', 'ready', 'completed'],
          preparing: ['ready', 'completed'],
          ready: ['completed'],
        };
        for (const next of chain[afterPay.status] || []) transitionOrder(db, id, next, { operatorId: auth.userId });
      }
      touched.push(id);
    }
    if (!touched.length) throw new DemoError('所选账单均已取消或无需处理');
    const orders = touched.map((id) => mapOrder(db, getOrderById(db, id)!, { includePayments: true }));
    commit();
    return { status: 200, data: { orders, paidCents } };
  }

  if (method === 'GET' && sub === '/service-requests') {
    const auth = requireAuth(ctx);
    const status = String(query.get('status') || 'pending');
    let requests = db.serviceRequests.filter((r) => r.storeId === auth.storeId);
    if (status === 'pending' || status === 'handled') requests = requests.filter((r) => r.status === status);
    requests = requests
      .slice()
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })
      .slice(0, 80);
    const pendingCount = db.serviceRequests.filter((r) => r.storeId === auth.storeId && r.status === 'pending').length;
    return { status: 200, data: { requests, pendingCount } };
  }

  const requestHandleMatch = sub.match(/^\/service-requests\/(\d+)\/handle$/);
  if (method === 'PATCH' && requestHandleMatch) {
    const auth = requireAuth(ctx);
    const id = Number(requestHandleMatch[1]);
    const row = db.serviceRequests.find((r) => r.id === id && r.storeId === auth.storeId);
    if (!row) throw new DemoError('服务呼叫不存在', 404);
    if (row.status !== 'handled') {
      row.status = 'handled';
      row.handledAt = new Date().toISOString();
    }
    commit();
    return { status: 200, data: { request: row } };
  }

  return null;
}
