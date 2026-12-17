import { Router } from 'express';
import { db, nowIso, randomToken } from '../db';
import { AppError } from '../lib/errors';
import { h } from '../lib/http';
import { mapCoupon, mapRequest, mapStore, couponStatus } from '../lib/helpers';
import { loadMenu } from '../lib/menu';
import {
  cancelOrder,
  createOrder,
  expireStalePendingPayments,
  getOrderByNo,
  payOrder,
  validateCoupon,
  type OrderItemInput,
} from '../lib/orders';

const router = Router();

function getActiveCoupons(storeId: number) {
  const rows = db.prepare('SELECT * FROM coupons WHERE store_id = ? ORDER BY id ASC').all(storeId) as any[];
  return rows.filter((r) => couponStatus(r) === 'available').map(mapCoupon);
}

function bootstrapForStore(storeRow: any, tableRow: any | null) {
  const store = mapStore(storeRow);
  const menu = loadMenu(storeRow.id, false);
  return {
    store,
    table: tableRow
      ? { id: tableRow.id, name: tableRow.name, capacity: tableRow.capacity, area: tableRow.area || '' }
      : null,
    categories: menu.categories,
    dishes: menu.dishes,
    coupons: getActiveCoupons(storeRow.id),
    serverTime: nowIso(),
  };
}

router.get(
  '/stores',
  h((_req, res) => {
    const stores = db.prepare('SELECT * FROM stores ORDER BY id ASC').all() as any[];
    const data = stores.map((s) => {
      const base = mapStore(s);
      const tableCount = (db.prepare('SELECT COUNT(*) AS c FROM tables WHERE store_id = ?').get(s.id) as any).c;
      const firstTable = db.prepare('SELECT qr_token FROM tables WHERE store_id = ? ORDER BY sort ASC, id ASC LIMIT 1').get(s.id) as any;
      return { ...base, tableCount, tableToken: firstTable?.qr_token || null };
    });
    res.json({ stores: data });
  }),
);

router.get(
  '/stores/:slug',
  h((req, res) => {
    const store = db.prepare('SELECT * FROM stores WHERE slug = ?').get(req.params.slug) as any;
    if (!store) throw new AppError('门店不存在', 404, 'STORE_NOT_FOUND');
    res.json(bootstrapForStore(store, null));
  }),
);

router.get(
  '/tables/:token',
  h((req, res) => {
    const table = db.prepare('SELECT * FROM tables WHERE qr_token = ?').get(req.params.token) as any;
    if (!table) throw new AppError('桌台二维码无效，请联系服务员', 404, 'TABLE_NOT_FOUND');
    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(table.store_id) as any;
    if (!store) throw new AppError('门店不存在', 404, 'STORE_NOT_FOUND');
    res.json(bootstrapForStore(store, table));
  }),
);

router.post(
  '/coupons/validate',
  h((req, res) => {
    let storeId = Number(req.body?.storeId || 0);
    if (!storeId && req.body?.tableToken) {
      const table = db.prepare('SELECT store_id FROM tables WHERE qr_token = ?').get(String(req.body.tableToken)) as any;
      if (table) storeId = table.store_id;
    }
    if (!storeId) throw new AppError('缺少门店信息');
    const subtotalCents = Math.max(0, Math.floor(Number(req.body?.subtotalCents || 0)));
    const { coupon, discountCents } = validateCoupon(storeId, String(req.body?.code || ''), subtotalCents);
    res.json({ coupon: mapCoupon(coupon), discountCents });
  }),
);

router.post(
  '/orders',
  h((req, res) => {
    const body = req.body || {};
    let storeId = Number(body.storeId || 0);
    let tableId: number | null = null;
    let orderType: 'dine_in' | 'takeaway' = body.orderType === 'dine_in' ? 'dine_in' : 'takeaway';

    if (body.tableToken) {
      const table = db.prepare('SELECT * FROM tables WHERE qr_token = ?').get(String(body.tableToken)) as any;
      if (!table) throw new AppError('桌台二维码无效，请重新扫码', 404, 'TABLE_NOT_FOUND');
      storeId = table.store_id;
      tableId = table.id;
      orderType = 'dine_in';
    }
    if (!storeId) throw new AppError('缺少门店信息');
    if (orderType === 'dine_in' && !tableId) {
      throw new AppError('堂食请先扫描桌台二维码，或选择到店自取');
    }
    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId) as any;
    if (!store) throw new AppError('门店不存在', 404, 'STORE_NOT_FOUND');
    if (store.status !== 'open') throw new AppError('门店当前休息中，暂时无法下单', 400, 'STORE_CLOSED');

    if (!Array.isArray(body.items) || !body.items.length) throw new AppError('请先选择菜品');
    const items: OrderItemInput[] = body.items.map((it: any) => ({
      dishId: Number(it.dishId),
      quantity: Number(it.quantity),
      optionIds: Array.isArray(it.optionIds) ? it.optionIds.map((x: any) => Number(x)) : [],
      note: typeof it.note === 'string' ? it.note : '',
    }));

    const paymentMethod = String(body.paymentMethod || '');
    let paymentMode: 'online' | 'pay_later';
    if (paymentMethod === 'wechat' || paymentMethod === 'alipay') {
      paymentMode = 'online';
    } else if (paymentMethod === 'pay_later') {
      if (orderType !== 'dine_in') throw new AppError('到店自取订单请选择在线支付');
      if (!store.allow_pay_later) throw new AppError('本店暂不支持餐后付款，请选择在线支付');
      paymentMode = 'pay_later';
    } else {
      throw new AppError('请选择支付方式');
    }

    const order = createOrder({
      storeId,
      tableId,
      orderType,
      items,
      couponCode: body.couponCode ? String(body.couponCode) : undefined,
      note: body.note ? String(body.note) : '',
      customerName: body.customerName ? String(body.customerName) : '',
      dinnerCount: body.dinnerCount ? Number(body.dinnerCount) : null,
      source: 'customer',
      paymentMode,
      createdAt: nowIso(),
    });
    res.status(201).json({ order });
  }),
);

router.get(
  '/orders/:orderNo',
  h((req, res) => {
    const token = String(req.query.token || '');
    const row = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(req.params.orderNo) as any;
    if (!row) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
    if (!token || row.access_token !== token) throw new AppError('订单凭证无效', 403, 'ORDER_FORBIDDEN');
    expireStalePendingPayments(row.store_id);
    const fresh = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as any;
    const order = getOrderByNo(fresh.order_no, { includePayments: false });
    if (!order) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
    delete order.accessToken;
    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(order.storeId) as any;
    res.json({ order, store: mapStore(store) });
  }),
);

router.post(
  '/orders/:orderNo/pay',
  h((req, res) => {
    const token = String(req.body?.token || '');
    const method = String(req.body?.method || '');
    if (method !== 'wechat' && method !== 'alipay') throw new AppError('不支持的在线支付方式');
    const row = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(req.params.orderNo) as any;
    if (!row) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
    if (!token || row.access_token !== token) throw new AppError('订单凭证无效', 403, 'ORDER_FORBIDDEN');
    if (row.status === 'cancelled') throw new AppError('订单已取消，无法支付');
    if (row.status !== 'pending_payment') {
      throw new AppError(row.payment_status === 'paid' ? '订单已支付，无需重复支付' : '订单无需在线支付');
    }
    const order = payOrder(row.id, method);
    delete order.accessToken;
    res.json({ order });
  }),
);

router.post(
  '/orders/:orderNo/cancel',
  h((req, res) => {
    const token = String(req.body?.token || '');
    const row = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(req.params.orderNo) as any;
    if (!row) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
    if (!token || row.access_token !== token) throw new AppError('订单凭证无效', 403, 'ORDER_FORBIDDEN');
    if (row.status !== 'pending_payment') {
      throw new AppError('订单已进入处理流程，如需取消请联系服务员');
    }
    const order = cancelOrder(row.id, '顾客取消未支付订单');
    delete order.accessToken;
    res.json({ order });
  }),
);

router.post(
  '/service-requests',
  h((req, res) => {
    const tableToken = String(req.body?.tableToken || '');
    if (!tableToken) throw new AppError('仅堂食顾客可以使用呼叫服务');
    const table = db.prepare('SELECT * FROM tables WHERE qr_token = ?').get(tableToken) as any;
    if (!table) throw new AppError('桌台二维码无效，请重新扫码', 404, 'TABLE_NOT_FOUND');
    const type = String(req.body?.type || 'waiter');
    const allowed = ['waiter', 'water', 'utensils', 'checkout', 'other'];
    if (!allowed.includes(type)) throw new AppError('不支持的呼叫类型');
    const note = String(req.body?.note || '').trim().slice(0, 100);
    const since = new Date(Date.now() - 90 * 1000).toISOString();
    const existing = db
      .prepare("SELECT * FROM service_requests WHERE store_id = ? AND table_id = ? AND type = ? AND status = 'pending' AND created_at > ? ORDER BY id DESC LIMIT 1")
      .get(table.store_id, table.id, type, since) as any;
    if (existing) {
      return res.json({ request: mapRequest(existing), duplicated: true });
    }
    let orderId: number | null = null;
    if (req.body?.orderNo) {
      const order = db
        .prepare('SELECT id FROM orders WHERE order_no = ? AND table_id = ? AND store_id = ?')
        .get(String(req.body.orderNo), table.id, table.store_id) as any;
      if (order) orderId = order.id;
    }
    const info = db
      .prepare(
        `INSERT INTO service_requests (store_id, table_id, table_name, order_id, type, note, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(table.store_id, table.id, table.name, orderId, type, note, nowIso());
    const row = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(Number(info.lastInsertRowid)) as any;
    res.status(201).json({ request: mapRequest(row) });
  }),
);

export default router;
