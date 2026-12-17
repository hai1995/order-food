import type {
  Order,
  OrderItem,
  OrderStatus,
  SelectedOption,
} from '../../shared/types';
import { db, nowIso, randomToken } from '../db';
import { AppError } from './errors';
import {
  makeOrderNo,
  makeTransactionNo,
  mapPayment,
  parseTags,
  safeJson,
  touchOrder,
} from './helpers';

type OrderRow = any;

export interface OrderItemInput {
  dishId: number;
  quantity: number;
  optionIds?: number[];
  note?: string;
}

export interface CreateOrderInput {
  storeId: number;
  tableId?: number | null;
  orderType: 'dine_in' | 'takeaway';
  items: OrderItemInput[];
  couponCode?: string;
  note?: string;
  customerName?: string;
  dinnerCount?: number | null;
  source: 'customer' | 'cashier';
  paymentMode: 'online' | 'pay_later' | 'unpaid';
  paymentMethod?: string;
  operatorId?: number | null;
  createdAt?: string;
}

export interface HydrateOptions {
  includePayments?: boolean;
  includeAccessToken?: boolean;
}

function mapItem(row: any): OrderItem {
  return {
    id: row.id,
    dishId: row.dish_id ?? null,
    dishName: row.dish_name,
    image: row.image || '',
    unitPriceCents: row.unit_price_cents,
    quantity: row.quantity,
    specText: row.spec_text || '',
    options: safeJson<SelectedOption[]>(row.options_json, []),
    note: row.note || '',
    subtotalCents: row.subtotal_cents,
  };
}

function mapOrderRow(row: OrderRow, opts: HydrateOptions = {}): Order {
  const order: Order = {
    id: row.id,
    orderNo: row.order_no,
    storeId: row.store_id,
    tableId: row.table_id ?? null,
    tableName: row.table_name || '',
    orderType: row.order_type,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method ?? null,
    subtotalCents: row.subtotal_cents,
    discountCents: row.discount_cents,
    packingFeeCents: row.packing_fee_cents,
    totalCents: row.total_cents,
    couponCode: row.coupon_code ?? null,
    couponTitle: row.coupon_title ?? null,
    customerName: row.customer_name || '',
    note: row.note || '',
    dinnerCount: row.dinner_count ?? null,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    acceptedAt: row.accepted_at ?? null,
    readyAt: row.ready_at ?? null,
    completedAt: row.completed_at ?? null,
    cancelledAt: row.cancelled_at ?? null,
    paidAt: row.paid_at ?? null,
    cancelReason: row.cancel_reason || '',
    items: [],
  };
  if (opts.includeAccessToken) order.accessToken = row.access_token;
  return order;
}

export function hydrateOrder(row: OrderRow, opts: HydrateOptions = {}): Order {
  const order = mapOrderRow(row, opts);
  const itemRows = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(row.id) as any[];
  order.items = itemRows.map(mapItem);
  if (opts.includePayments) {
    const payRows = db
      .prepare(
        `SELECT p.*, u.display_name AS operator_name
         FROM payments p LEFT JOIN users u ON u.id = p.operator_id
         WHERE p.order_id = ? ORDER BY p.id ASC`,
      )
      .all(row.id) as any[];
    order.payments = payRows.map(mapPayment);
  }
  return order;
}

export function getOrderById(id: number, opts: HydrateOptions = {}): Order | null {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as any;
  return row ? hydrateOrder(row, opts) : null;
}

export function getOrderByNo(orderNo: string, opts: HydrateOptions = {}): Order | null {
  const row = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo) as any;
  return row ? hydrateOrder(row, opts) : null;
}

export function listOrders(storeId: number, filters: {
  status?: string;
  statuses?: string[];
  from?: string;
  to?: string;
  keyword?: string;
  tableId?: number;
  unpaidOnly?: boolean;
  active?: boolean;
  limit?: number;
  order?: 'asc' | 'desc';
} = {}): Order[] {
  const where: string[] = ['store_id = ?'];
  const params: any[] = [storeId];
  if (filters.status) {
    where.push('status = ?');
    params.push(filters.status);
  }
  if (filters.statuses && filters.statuses.length) {
    where.push(`status IN (${filters.statuses.map(() => '?').join(',')})`);
    params.push(...filters.statuses);
  }
  if (filters.from) {
    where.push('created_at >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('created_at <= ?');
    params.push(filters.to);
  }
  if (filters.keyword) {
    where.push("(order_no LIKE ? OR table_name LIKE ? OR customer_name LIKE ? OR note LIKE ?)");
    const kw = `%${filters.keyword}%`;
    params.push(kw, kw, kw, kw);
  }
  if (filters.tableId) {
    where.push('table_id = ?');
    params.push(filters.tableId);
  }
  if (filters.unpaidOnly) {
    where.push("payment_status = 'unpaid' AND status NOT IN ('cancelled', 'pending_payment')");
  }
  if (filters.active) {
    where.push("status NOT IN ('cancelled', 'pending_payment') AND (status != 'completed' OR payment_status = 'unpaid')");
  }
  const limit = Math.min(Math.max(filters.limit || 200, 1), 500);
  const direction = filters.order === 'asc' ? 'ASC' : 'DESC';
  const rows = db
    .prepare(`SELECT * FROM orders WHERE ${where.join(' AND ')} ORDER BY created_at ${direction}, id ${direction} LIMIT ?`)
    .all(...params, limit) as any[];
  return rows.map((r) => hydrateOrder(r));
}

function calcDiscount(subtotalCents: number, coupon: any): number {
  if (coupon.type === 'fixed') {
    return Math.min(Math.round(coupon.value), subtotalCents);
  }
  const rate = Number(coupon.value);
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 10) return 0;
  let discount = Math.round(subtotalCents * (1 - rate / 10));
  if (coupon.max_discount_cents != null) {
    discount = Math.min(discount, coupon.max_discount_cents);
  }
  return Math.min(Math.max(discount, 0), subtotalCents);
}

export function validateCoupon(storeId: number, code: string, subtotalCents: number): { coupon: any; discountCents: number } {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) throw new AppError('请输入优惠券码');
  const coupon = db
    .prepare('SELECT * FROM coupons WHERE store_id = ? AND UPPER(code) = ?')
    .get(storeId, clean) as any;
  if (!coupon) throw new AppError('优惠券不存在', 404, 'COUPON_NOT_FOUND');
  if (!coupon.active) throw new AppError('该优惠券已停用');
  const now = Date.now();
  if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) throw new AppError('该优惠券尚未生效');
  if (coupon.ends_at && new Date(coupon.ends_at).getTime() < now) throw new AppError('该优惠券已过期');
  if (coupon.total != null && coupon.used_count >= coupon.total) throw new AppError('该优惠券已被领完');
  if (subtotalCents < coupon.min_spend_cents) {
    throw new AppError(`未达到使用门槛，需满 ¥${(coupon.min_spend_cents / 100).toFixed(0)} 可用`);
  }
  return { coupon, discountCents: calcDiscount(subtotalCents, coupon) };
}

function restoreStockAndCoupon(order: any, at: string) {
  const items = db.prepare('SELECT dish_id, quantity FROM order_items WHERE order_id = ?').all(order.id) as any[];
  for (const item of items) {
    if (item.dish_id != null) {
      db.prepare(
        `UPDATE dishes SET stock = CASE WHEN stock IS NULL THEN NULL ELSE stock + ? END,
         sold_count = MAX(0, sold_count - ?) WHERE id = ?`,
      ).run(item.quantity, item.quantity, item.dish_id);
    }
  }
  if (order.coupon_id) {
    db.prepare('UPDATE coupons SET used_count = MAX(0, used_count - 1) WHERE id = ?').run(order.coupon_id);
  }
  void at;
}

export function expireStalePendingPayments(storeId: number, minutes = 15): number {
  const threshold = new Date(Date.now() - minutes * 60 * 1000).toISOString();
  const stale = db
    .prepare("SELECT id FROM orders WHERE store_id = ? AND status = 'pending_payment' AND created_at < ?")
    .all(storeId, threshold) as any[];
  if (!stale.length) return 0;
  const run = db.transaction((ids: number[]) => {
    for (const id of ids) {
      cancelOrderInternal(id, '超时未支付，系统自动取消', null, new Date().toISOString());
    }
  });
  run(stale.map((s) => s.id));
  return stale.length;
}

export function createOrder(input: CreateOrderInput): Order {
  const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(input.storeId) as any;
  if (!store) throw new AppError('门店不存在', 404, 'STORE_NOT_FOUND');
  if (input.source === 'customer' && store.status !== 'open') {
    throw new AppError('门店当前休息中，暂时无法下单', 400, 'STORE_CLOSED');
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError('购物车是空的，请先选择菜品');
  }
  if (input.items.length > 60) throw new AppError('单笔订单菜品过多');

  let table: any = null;
  if (input.orderType === 'dine_in') {
    if (!input.tableId) throw new AppError('请先扫码选择桌台，或选择到店自取');
    table = db.prepare('SELECT * FROM tables WHERE id = ? AND store_id = ?').get(input.tableId, input.storeId) as any;
    if (!table) throw new AppError('桌台不存在', 404, 'TABLE_NOT_FOUND');
  }
  if (input.orderType !== 'dine_in' && input.orderType !== 'takeaway') {
    throw new AppError('不支持的订单类型');
  }

  const now = input.createdAt || nowIso();
  const run = db.transaction(() => {
    const dishQty = new Map<number, number>();
    const builtItems: {
      dishId: number;
      dishName: string;
      image: string;
      unitPriceCents: number;
      quantity: number;
      specText: string;
      options: SelectedOption[];
      note: string;
      subtotalCents: number;
    }[] = [];

    for (const rawItem of input.items) {
      const dishId = Number(rawItem.dishId);
      const quantity = Math.floor(Number(rawItem.quantity));
      if (!dishId || !Number.isFinite(quantity) || quantity < 1 || quantity > 99) {
        throw new AppError('菜品数量不合法');
      }
      const dish = db.prepare('SELECT * FROM dishes WHERE id = ? AND store_id = ?').get(dishId, input.storeId) as any;
      if (!dish) throw new AppError('部分菜品已下架，请刷新菜单后重试', 400, 'DISH_NOT_FOUND');
      if (input.source === 'customer' && dish.status !== 'on') {
        throw new AppError(`「${dish.name}」已下架`, 400, 'DISH_OFF');
      }
      const groupRows = db
        .prepare('SELECT * FROM dish_spec_groups WHERE dish_id = ? ORDER BY sort ASC, id ASC')
        .all(dishId) as any[];
      const optionRows = db
        .prepare(
          `SELECT o.*, g.name AS group_name, g.dish_id AS g_dish_id, g.required AS g_required, g.multiple AS g_multiple
           FROM dish_spec_options o JOIN dish_spec_groups g ON g.id = o.group_id
           WHERE g.dish_id = ? ORDER BY o.sort ASC, o.id ASC`,
        )
        .all(dishId) as any[];
      const requestedIds = Array.from(new Set((rawItem.optionIds || []).map((x) => Number(x)).filter(Boolean)));
      const selected: SelectedOption[] = [];
      let delta = 0;
      for (const group of groupRows) {
        const groupOptions = optionRows.filter((o) => o.group_id === group.id);
        const picked = groupOptions.filter((o) => requestedIds.includes(o.id));
        if (group.required && picked.length === 0 && groupOptions.length > 0) {
          throw new AppError(`请选择「${dish.name}」的${group.name}`);
        }
        if (picked.length > 0 && !group.multiple && picked.length > 1) {
          throw new AppError(`「${dish.name}」的${group.name}只能选择一项`);
        }
        for (const o of picked) {
          delta += o.price_delta_cents || 0;
          selected.push({
            groupId: group.id,
            groupName: group.name,
            optionId: o.id,
            optionName: o.name,
            priceDeltaCents: o.price_delta_cents || 0,
          });
        }
      }
      for (const id of requestedIds) {
        if (!optionRows.some((o) => o.id === id)) {
          throw new AppError(`「${dish.name}」的规格选项已失效，请重新选择`);
        }
      }
      const unitPriceCents = dish.price_cents + delta;
      const note = String(rawItem.note || '').trim().slice(0, 100);
      builtItems.push({
        dishId,
        dishName: dish.name,
        image: dish.image || '',
        unitPriceCents,
        quantity,
        specText: selected.map((s) => s.optionName).join(' / '),
        options: selected,
        note,
        subtotalCents: unitPriceCents * quantity,
      });
      dishQty.set(dishId, (dishQty.get(dishId) || 0) + quantity);
    }

    for (const [dishId, qty] of dishQty) {
      const dish = db.prepare('SELECT id, name, stock, status FROM dishes WHERE id = ?').get(dishId) as any;
      if (input.source === 'customer' && dish.status !== 'on') {
        throw new AppError(`「${dish.name}」已下架，请刷新菜单后重试`);
      }
      if (dish.stock != null && dish.stock < qty) {
        throw new AppError(`「${dish.name}」库存不足，仅剩 ${Math.max(dish.stock, 0)} 份`, 409, 'OUT_OF_STOCK');
      }
    }

    const subtotalCents = builtItems.reduce((sum, it) => sum + it.subtotalCents, 0);
    let discountCents = 0;
    let coupon: any = null;
    if (input.couponCode) {
      const validated = validateCoupon(input.storeId, input.couponCode, subtotalCents);
      coupon = validated.coupon;
      discountCents = validated.discountCents;
    }
    const packingFeeCents = input.orderType === 'takeaway' ? store.packing_fee_cents || 0 : 0;
    const totalCents = Math.max(0, subtotalCents - discountCents + packingFeeCents);

    let status: OrderStatus = 'pending';
    let acceptedAt: string | null = null;
    if (input.paymentMode === 'online') {
      status = 'pending_payment';
    } else if (input.source === 'customer' && store.auto_accept) {
      status = 'preparing';
      acceptedAt = now;
    }
    const paymentStatus = 'unpaid';
    const orderNo = makeOrderNo(input.storeId);
    const accessToken = randomToken(24);
    const customerName = String(input.customerName || '').trim().slice(0, 30);
    const note = String(input.note || '').trim().slice(0, 200);
    const dinnerCount =
      input.orderType === 'dine_in' && Number(input.dinnerCount) > 0
        ? Math.min(Math.floor(Number(input.dinnerCount)), 99)
        : null;

    const info = db
      .prepare(
        `INSERT INTO orders (
          order_no, store_id, table_id, table_name, order_type, status, payment_status, payment_method,
          subtotal_cents, discount_cents, packing_fee_cents, total_cents, coupon_id, coupon_code, coupon_title,
          customer_name, note, dinner_count, source, access_token, created_at, updated_at, accepted_at, operator_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        orderNo,
        input.storeId,
        table ? table.id : null,
        table ? table.name : '',
        input.orderType,
        status,
        paymentStatus,
        subtotalCents,
        discountCents,
        packingFeeCents,
        totalCents,
        coupon ? coupon.id : null,
        coupon ? coupon.code : null,
        coupon ? coupon.title : null,
        customerName,
        note,
        dinnerCount,
        input.source,
        accessToken,
        now,
        now,
        acceptedAt,
        input.operatorId ?? null,
      );
    const orderId = Number(info.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO order_items (
        order_id, dish_id, dish_name, image, unit_price_cents, quantity, spec_text, options_json, note, subtotal_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const it of builtItems) {
      insertItem.run(
        orderId,
        it.dishId,
        it.dishName,
        it.image,
        it.unitPriceCents,
        it.quantity,
        it.specText,
        JSON.stringify(it.options),
        it.note,
        it.subtotalCents,
      );
    }
    const updateStock = db.prepare(
      `UPDATE dishes SET stock = CASE WHEN stock IS NULL THEN NULL ELSE stock - ? END,
       sold_count = sold_count + ? WHERE id = ?`,
    );
    for (const [dishId, qty] of dishQty) {
      updateStock.run(qty, qty, dishId);
    }
    if (coupon) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(coupon.id);
    }
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
    return hydrateOrder(row, { includeAccessToken: input.source === 'customer' });
  });

  return run();
}

export function payOrder(
  orderId: number,
  method: string,
  operatorId: number | null = null,
  at?: string,
): Order {
  const allowed = ['wechat', 'alipay', 'cash', 'card'];
  if (!allowed.includes(method)) throw new AppError('请选择有效的收款方式');

  const run = db.transaction(() => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
    if (!order) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
    if (order.status === 'cancelled') throw new AppError('订单已取消，无法收款');
    if (order.payment_status === 'paid') throw new AppError('订单已支付，请勿重复收款');
    if (order.payment_status === 'refunded') throw new AppError('订单已退款，无法收款');
    if (order.status === 'pending_payment' && method === 'pay_later') {
      throw new AppError('请选择实际收款方式');
    }
    const store = db.prepare('SELECT auto_accept FROM stores WHERE id = ?').get(order.store_id) as any;
    const now = at || nowIso();
    const txNo = makeTransactionNo(method === 'cash' ? 'C' : 'T');
    db.prepare(
      `INSERT INTO payments (store_id, order_id, amount_cents, method, type, transaction_no, operator_id, note, created_at)
       VALUES (?, ?, ?, ?, 'payment', ?, ?, ?, ?)`,
    ).run(order.store_id, order.id, order.total_cents, method, txNo, operatorId, '', now);

    let nextStatus = order.status;
    let acceptedAt = order.accepted_at;
    if (order.status === 'pending_payment') {
      if (store?.auto_accept) {
        nextStatus = 'preparing';
        acceptedAt = now;
      } else {
        nextStatus = 'pending';
      }
    }
    db.prepare(
      `UPDATE orders SET payment_status = 'paid', payment_method = ?, paid_at = ?, status = ?,
       accepted_at = ?, updated_at = ? WHERE id = ?`,
    ).run(method, now, nextStatus, acceptedAt, now, order.id);
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as any;
    return hydrateOrder(row, { includePayments: true, includeAccessToken: true });
  });
  return run();
}

function cancelOrderInternal(orderId: number, reason: string, operatorId: number | null, at?: string): Order {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
  if (!order) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
  if (order.status === 'cancelled') throw new AppError('订单已经取消');
  if (order.status === 'completed') throw new AppError('已完成订单不可取消');
  if (order.status === 'pending_payment') {
    // 待支付订单可由顾客或系统直接取消
  }
  const now = at || nowIso();
  let paymentStatus = order.payment_status;
  if (order.payment_status === 'paid') {
    const method = order.payment_method || 'cash';
    db.prepare(
      `INSERT INTO payments (store_id, order_id, amount_cents, method, type, transaction_no, operator_id, note, created_at)
       VALUES (?, ?, ?, ?, 'refund', ?, ?, ?, ?)`,
    ).run(
      order.store_id,
      order.id,
      -Math.abs(order.total_cents),
      method,
      makeTransactionNo('R'),
      operatorId,
      '订单取消自动退款',
      now,
    );
    paymentStatus = 'refunded';
  }
  db.prepare(
    `UPDATE orders SET status = 'cancelled', payment_status = ?, cancelled_at = ?, cancel_reason = ?,
     updated_at = ?, operator_id = COALESCE(?, operator_id) WHERE id = ?`,
  ).run(paymentStatus, now, String(reason || '').slice(0, 200), now, operatorId, order.id);
  restoreStockAndCoupon(order, now);
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as any;
  return hydrateOrder(row, { includePayments: true, includeAccessToken: true });
}

export function cancelOrder(orderId: number, reason: string, operatorId: number | null = null): Order {
  const run = db.transaction(() => cancelOrderInternal(orderId, reason, operatorId));
  return run();
}

export function transitionOrder(
  orderId: number,
  target: OrderStatus,
  opts: { operatorId?: number | null; reason?: string; at?: string } = {},
): Order {
  const transitions: Record<string, OrderStatus[]> = {
    pending: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['completed', 'cancelled'],
    pending_payment: ['cancelled'],
    completed: [],
    cancelled: [],
  };
  const run = db.transaction(() => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
    if (!order) throw new AppError('订单不存在', 404, 'ORDER_NOT_FOUND');
    if (target === 'cancelled') {
      return cancelOrderInternal(orderId, opts.reason || '商家取消订单', opts.operatorId ?? null, opts.at);
    }
    if (!(transitions[order.status] || []).includes(target)) {
      throw new AppError('当前订单状态无法执行该操作', 409, 'INVALID_TRANSITION');
    }
    const now = opts.at || nowIso();
    if (target === 'preparing') {
      db.prepare("UPDATE orders SET status = 'preparing', accepted_at = ?, updated_at = ?, operator_id = COALESCE(?, operator_id) WHERE id = ?")
        .run(now, now, opts.operatorId ?? null, orderId);
    } else if (target === 'ready') {
      db.prepare("UPDATE orders SET status = 'ready', ready_at = ?, updated_at = ? WHERE id = ?")
        .run(now, now, orderId);
    } else if (target === 'completed') {
      db.prepare("UPDATE orders SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?")
        .run(now, now, orderId);
    }
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
    return hydrateOrder(row, { includePayments: true, includeAccessToken: true });
  });
  return run();
}

export function getOrderTotalsForStore(storeId: number): { orderCount: number } {
  const row = db
    .prepare("SELECT COUNT(*) AS c FROM orders WHERE store_id = ? AND status NOT IN ('cancelled', 'pending_payment')")
    .get(storeId) as any;
  return { orderCount: row.c };
}

void parseTags;
void touchOrder;
