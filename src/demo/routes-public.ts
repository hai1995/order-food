import type { PublicStore, StoreSummary } from '@shared/types';
import { DemoError, nextId, randomToken } from './db';
import { RequestContext } from './context';
import {
  cancelOrder,
  createOrder,
  expireStalePendingPayments,
  getOrderByNo,
  loadMenu,
  mapCoupon,
  mapOrder,
  payOrder,
  validateCoupon,
} from './logic';
import { OrderItemInput } from './logic';

function bootstrap(ctx: RequestContext, store: PublicStore, table: any | null) {
  const menu = loadMenu(ctx.db, store.id, false);
  const coupons = ctx.db.coupons
    .filter((c) => c.storeId === store.id)
    .map(mapCoupon)
    .filter((c) => c.status === 'available');
  void nextId;
  return {
    store: { ...store, isOpen: store.status === 'open' },
    table: table ? { id: table.id, name: table.name, capacity: table.capacity, area: table.area || '' } : null,
    categories: menu.categories,
    dishes: menu.dishes,
    coupons,
    serverTime: new Date().toISOString(),
  };
}

export function handlePublicRoutes(ctx: RequestContext): { status: number; data: any } | null {
  const { method, pathname, query, body } = ctx;
  if (!pathname.startsWith('/api/public/')) return null;
  const sub = pathname.slice('/api/public'.length);

  if (method === 'GET' && sub === '/stores') {
    const stores: StoreSummary[] = ctx.db.stores
      .slice()
      .sort((a, b) => a.id - b.id)
      .map((s) => {
        const tables = ctx.db.tables
          .filter((t) => t.storeId === s.id)
          .sort((a, b) => a.sort - b.sort || a.id - b.id);
        return {
          ...s,
          isOpen: s.status === 'open',
          tableCount: tables.length,
          tableToken: tables[0]?.qrToken || null,
        };
      });
    return { status: 200, data: { stores } };
  }

  const storeMatch = sub.match(/^\/stores\/([^/]+)$/);
  if (method === 'GET' && storeMatch) {
    const slug = decodeURIComponent(storeMatch[1]);
    const store = ctx.db.stores.find((s) => s.slug === slug);
    if (!store) throw new DemoError('门店不存在', 404, 'STORE_NOT_FOUND');
    return { status: 200, data: bootstrap(ctx, store, null) };
  }

  const tableMatch = sub.match(/^\/tables\/([^/]+)$/);
  if (method === 'GET' && tableMatch) {
    const token = decodeURIComponent(tableMatch[1]);
    const table = ctx.db.tables.find((t) => t.qrToken === token);
    if (!table) throw new DemoError('桌台二维码无效，请联系服务员', 404, 'TABLE_NOT_FOUND');
    const store = ctx.db.stores.find((s) => s.id === table.storeId);
    if (!store) throw new DemoError('门店不存在', 404, 'STORE_NOT_FOUND');
    return { status: 200, data: bootstrap(ctx, store, table) };
  }

  if (method === 'POST' && sub === '/coupons/validate') {
    let storeId = Number(body?.storeId || 0);
    if (!storeId && body?.tableToken) {
      const table = ctx.db.tables.find((t) => t.qrToken === String(body.tableToken));
      if (table) storeId = table.storeId;
    }
    if (!storeId) throw new DemoError('缺少门店信息');
    const subtotalCents = Math.max(0, Math.floor(Number(body?.subtotalCents || 0)));
    const { coupon, discountCents } = validateCoupon(ctx.db, storeId, String(body?.code || ''), subtotalCents);
    return { status: 200, data: { coupon: mapCoupon(coupon), discountCents } };
  }

  if (method === 'POST' && sub === '/orders') {
    const b = body || {};
    let storeId = Number(b.storeId || 0);
    let tableId: number | null = null;
    let orderType: 'dine_in' | 'takeaway' = b.orderType === 'dine_in' ? 'dine_in' : 'takeaway';
    if (b.tableToken) {
      const table = ctx.db.tables.find((t) => t.qrToken === String(b.tableToken));
      if (!table) throw new DemoError('桌台二维码无效，请重新扫码', 404, 'TABLE_NOT_FOUND');
      storeId = table.storeId;
      tableId = table.id;
      orderType = 'dine_in';
    }
    if (!storeId) throw new DemoError('缺少门店信息');
    if (orderType === 'dine_in' && !tableId) throw new DemoError('堂食请先扫描桌台二维码，或选择到店自取');
    const store = ctx.db.stores.find((s) => s.id === storeId);
    if (!store) throw new DemoError('门店不存在', 404, 'STORE_NOT_FOUND');
    if (store.status !== 'open') throw new DemoError('门店当前休息中，暂时无法下单', 400, 'STORE_CLOSED');
    if (!Array.isArray(b.items) || !b.items.length) throw new DemoError('请先选择菜品');
    const items: OrderItemInput[] = b.items.map((it: any) => ({
      dishId: Number(it.dishId),
      quantity: Number(it.quantity),
      optionIds: Array.isArray(it.optionIds) ? it.optionIds.map((x: any) => Number(x)) : [],
      note: typeof it.note === 'string' ? it.note : '',
    }));
    const paymentMethod = String(b.paymentMethod || '');
    let paymentMode: 'online' | 'pay_later';
    if (paymentMethod === 'wechat' || paymentMethod === 'alipay') paymentMode = 'online';
    else if (paymentMethod === 'pay_later') {
      if (orderType !== 'dine_in') throw new DemoError('到店自取订单请选择在线支付');
      if (!store.allowPayLater) throw new DemoError('本店暂不支持餐后付款，请选择在线支付');
      paymentMode = 'pay_later';
    } else throw new DemoError('请选择支付方式');
    const order = createOrder(ctx.db, {
      storeId,
      tableId,
      orderType,
      items,
      couponCode: b.couponCode ? String(b.couponCode) : undefined,
      note: b.note ? String(b.note) : '',
      customerName: b.customerName ? String(b.customerName) : '',
      dinnerCount: b.dinnerCount ? Number(b.dinnerCount) : null,
      source: 'customer',
      paymentMode,
      createdAt: new Date().toISOString(),
    });
    return { status: 201, data: { order } };
  }

  const orderMatch = sub.match(/^\/orders\/([^/]+)$/);
  if (method === 'GET' && orderMatch) {
    const orderNo = decodeURIComponent(orderMatch[1]);
    const token = String(query.get('token') || '');
    const row = getOrderByNo(ctx.db, orderNo);
    if (!row) throw new DemoError('订单不存在', 404, 'ORDER_NOT_FOUND');
    if (!token || row.accessToken !== token) throw new DemoError('订单凭证无效', 403, 'ORDER_FORBIDDEN');
    expireStalePendingPayments(ctx.db, row.storeId);
    const fresh = getOrderByNo(ctx.db, orderNo)!;
    const order = mapOrder(ctx.db, fresh);
    delete (order as any).accessToken;
    const store = ctx.db.stores.find((s) => s.id === order.storeId);
    if (!store) throw new DemoError('门店不存在', 404, 'STORE_NOT_FOUND');
    return { status: 200, data: { order, store: { ...store, isOpen: store.status === 'open' } } };
  }

  const payMatch = sub.match(/^\/orders\/([^/]+)\/pay$/);
  if (method === 'POST' && payMatch) {
    const orderNo = decodeURIComponent(payMatch[1]);
    const token = String(body?.token || '');
    const payMethod = String(body?.method || '');
    if (payMethod !== 'wechat' && payMethod !== 'alipay') throw new DemoError('不支持的在线支付方式');
    const row = getOrderByNo(ctx.db, orderNo);
    if (!row) throw new DemoError('订单不存在', 404, 'ORDER_NOT_FOUND');
    if (!token || row.accessToken !== token) throw new DemoError('订单凭证无效', 403, 'ORDER_FORBIDDEN');
    if (row.status === 'cancelled') throw new DemoError('订单已取消，无法支付');
    if (row.status !== 'pending_payment') {
      throw new DemoError(row.paymentStatus === 'paid' ? '订单已支付，无需重复支付' : '订单无需在线支付');
    }
    const order = payOrder(ctx.db, row.id, payMethod);
    delete (order as any).accessToken;
    return { status: 200, data: { order } };
  }

  const cancelMatch = sub.match(/^\/orders\/([^/]+)\/cancel$/);
  if (method === 'POST' && cancelMatch) {
    const orderNo = decodeURIComponent(cancelMatch[1]);
    const token = String(body?.token || '');
    const row = getOrderByNo(ctx.db, orderNo);
    if (!row) throw new DemoError('订单不存在', 404, 'ORDER_NOT_FOUND');
    if (!token || row.accessToken !== token) throw new DemoError('订单凭证无效', 403, 'ORDER_FORBIDDEN');
    if (row.status !== 'pending_payment') throw new DemoError('订单已进入处理流程，如需取消请联系服务员');
    const order = cancelOrder(ctx.db, row.id, '顾客取消未支付订单');
    delete (order as any).accessToken;
    return { status: 200, data: { order } };
  }

  if (method === 'POST' && sub === '/service-requests') {
    const tableToken = String(body?.tableToken || '');
    if (!tableToken) throw new DemoError('仅堂食顾客可以使用呼叫服务');
    const table = ctx.db.tables.find((t) => t.qrToken === tableToken);
    if (!table) throw new DemoError('桌台二维码无效，请重新扫码', 404, 'TABLE_NOT_FOUND');
    const type = String(body?.type || 'waiter');
    const allowed = ['waiter', 'water', 'utensils', 'checkout', 'other'];
    if (!allowed.includes(type)) throw new DemoError('不支持的呼叫类型');
    const note = String(body?.note || '').trim().slice(0, 100);
    const since = new Date(Date.now() - 90 * 1000).toISOString();
    const existing = ctx.db.serviceRequests.find(
      (r) =>
        r.storeId === table.storeId &&
        r.tableId === table.id &&
        r.type === type &&
        r.status === 'pending' &&
        r.createdAt > since,
    );
    if (existing) return { status: 200, data: { request: existing, duplicated: true } };
    const order = body?.orderNo
      ? ctx.db.orders.find(
          (o) => o.orderNo === String(body.orderNo) && o.tableId === table.id && o.storeId === table.storeId,
        )
      : null;
    const request = {
      id: nextId(ctx.db.serviceRequests),
      storeId: table.storeId,
      tableId: table.id,
      tableName: table.name,
      orderNo: order?.orderNo,
      type: type as any,
      note,
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
      handledAt: null,
    };
    ctx.db.serviceRequests.push(request);
    void randomToken;
    return { status: 201, data: { request } };
  }

  return null;
}

export function commitPublic(ctx: RequestContext) {
  // 由 backend 统一持久化
  void ctx;
}
