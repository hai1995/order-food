import type { Category, Coupon, Dish, Order, OrderStatus, SelectedOption, SpecGroup, TableInfo } from '@shared/types';
import {
  DemoDB,
  DemoDish,
  DemoError,
  DemoOrder,
  addDays,
  commit,
  dateKey,
  makeTransactionNo,
  nextId,
  randomToken,
  shiftIso,
} from './db';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function mapCoupon(c: DemoDB['coupons'][number]): Coupon {
  const now = Date.now();
  let status: Coupon['status'] = 'available';
  if (!c.active) status = 'disabled';
  else if (c.startsAt && new Date(c.startsAt).getTime() > now) status = 'upcoming';
  else if (c.endsAt && new Date(c.endsAt).getTime() < now) status = 'expired';
  else if (c.total != null && c.usedCount >= c.total) status = 'used_up';
  const { storeId: _s, createdAt: _c, ...rest } = c;
  return { ...clone(rest), status };
}

export function mapDish(d: DemoDish): Dish {
  const { storeId: _s, ...rest } = d;
  const dish = clone(rest);
  dish.available = dish.status === 'on' && (dish.stock == null || dish.stock > 0);
  return dish;
}

export function loadMenu(db: DemoDB, storeId: number, includeOff = false): { categories: Category[]; dishes: Dish[] } {
  const dishes = db.dishes
    .filter((d) => d.storeId === storeId && (includeOff || d.status === 'on'))
    .sort((a, b) => a.sort - b.sort || a.id - b.id)
    .map(mapDish);
  const categories = db.categories
    .filter((c) => c.storeId === storeId && (includeOff || c.active))
    .sort((a, b) => a.sort - b.sort || a.id - b.id)
    .map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description || '',
      sort: c.sort || 0,
      active: !!c.active,
      dishCount: dishes.filter((d) => d.categoryId === c.id).length,
    }));
  return { categories, dishes };
}

export function mapOrder(
  db: DemoDB,
  row: DemoOrder,
  opts: { includePayments?: boolean; includeAccessToken?: boolean } = {},
): Order {
  const { accessToken, ...rest } = row;
  const order = clone(rest) as Order;
  if (opts.includeAccessToken && accessToken) order.accessToken = accessToken;
  if (opts.includePayments) {
    order.payments = db.payments
      .filter((p) => p.orderId === row.id)
      .sort((a, b) => a.id - b.id)
      .map((p) => ({
        id: p.id,
        amountCents: p.amountCents,
        method: p.method,
        type: p.type,
        transactionNo: p.transactionNo,
        note: p.note || '',
        operatorName: p.operatorName,
        createdAt: p.createdAt,
      }));
  }
  return order;
}

export function getOrderById(db: DemoDB, id: number): DemoOrder | null {
  return db.orders.find((o) => o.id === id) || null;
}

export function getOrderByNo(db: DemoDB, orderNo: string): DemoOrder | null {
  return db.orders.find((o) => o.orderNo === orderNo) || null;
}

export function listOrders(
  db: DemoDB,
  storeId: number,
  filters: {
    status?: string;
    from?: string;
    to?: string;
    keyword?: string;
    tableId?: number;
    unpaidOnly?: boolean;
    active?: boolean;
    limit?: number;
    order?: 'asc' | 'desc';
  } = {},
): Order[] {
  let rows = db.orders.filter((o) => o.storeId === storeId);
  if (filters.status) rows = rows.filter((o) => o.status === filters.status);
  if (filters.from) rows = rows.filter((o) => o.createdAt >= filters.from!);
  if (filters.to) rows = rows.filter((o) => o.createdAt <= filters.to!);
  if (filters.keyword) {
    const kw = filters.keyword.toLowerCase();
    rows = rows.filter(
      (o) =>
        o.orderNo.toLowerCase().includes(kw) ||
        o.tableName.toLowerCase().includes(kw) ||
        o.customerName.toLowerCase().includes(kw) ||
        o.note.toLowerCase().includes(kw),
    );
  }
  if (filters.tableId) rows = rows.filter((o) => o.tableId === filters.tableId);
  if (filters.unpaidOnly) {
    rows = rows.filter((o) => o.paymentStatus === 'unpaid' && !['cancelled', 'pending_payment'].includes(o.status));
  }
  if (filters.active) {
    rows = rows.filter(
      (o) => !['cancelled', 'pending_payment'].includes(o.status) && (o.status !== 'completed' || o.paymentStatus === 'unpaid'),
    );
  }
  const direction = filters.order === 'asc' ? 1 : -1;
  rows = rows.sort((a, b) => {
    const ta = new Date(a.createdAt).getTime();
    const tb = new Date(b.createdAt).getTime();
    if (ta !== tb) return (ta - tb) * direction;
    return (a.id - b.id) * direction;
  });
  const limit = Math.min(Math.max(filters.limit || 200, 1), 500);
  return rows.slice(0, limit).map((o) => mapOrder(db, o));
}

function calcDiscount(subtotalCents: number, coupon: DemoDB['coupons'][number]): number {
  if (coupon.type === 'fixed') return Math.min(Math.round(coupon.value), subtotalCents);
  const rate = Number(coupon.value);
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 10) return 0;
  let discount = Math.round(subtotalCents * (1 - rate / 10));
  if (coupon.maxDiscountCents != null) discount = Math.min(discount, coupon.maxDiscountCents);
  return Math.min(Math.max(discount, 0), subtotalCents);
}

export function validateCoupon(db: DemoDB, storeId: number, code: string, subtotalCents: number) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) throw new DemoError('请输入优惠券码');
  const coupon = db.coupons.find((c) => c.storeId === storeId && c.code.toUpperCase() === clean);
  if (!coupon) throw new DemoError('优惠券不存在', 404, 'COUPON_NOT_FOUND');
  if (!coupon.active) throw new DemoError('该优惠券已停用');
  const now = Date.now();
  if (coupon.startsAt && new Date(coupon.startsAt).getTime() > now) throw new DemoError('该优惠券尚未生效');
  if (coupon.endsAt && new Date(coupon.endsAt).getTime() < now) throw new DemoError('该优惠券已过期');
  if (coupon.total != null && coupon.usedCount >= coupon.total) throw new DemoError('该优惠券已被领完');
  if (subtotalCents < coupon.minSpendCents) {
    throw new DemoError(`未达到使用门槛，需满 ¥${(coupon.minSpendCents / 100).toFixed(0)} 可用`);
  }
  return { coupon, discountCents: calcDiscount(subtotalCents, coupon) };
}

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

export function makeOrderNo(db: DemoDB, storeId: number): string {
  const d = new Date();
  const prefix = `HW${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}${storeId}`;
  let seq = db.orders.filter((o) => o.orderNo.startsWith(prefix)).length + 1;
  let candidate = `${prefix}${String(seq).padStart(3, '0')}`;
  while (db.orders.some((o) => o.orderNo === candidate)) {
    seq += 1;
    candidate = `${prefix}${String(seq).padStart(3, '0')}`;
  }
  return candidate;
}

function nextItemId(db: DemoDB): number {
  let max = 0;
  for (const o of db.orders) for (const it of o.items) max = Math.max(max, it.id);
  return max + 1;
}

export function createOrder(db: DemoDB, input: CreateOrderInput): Order {
  const store = db.stores.find((s) => s.id === input.storeId);
  if (!store) throw new DemoError('门店不存在', 404, 'STORE_NOT_FOUND');
  if (input.source === 'customer' && store.status !== 'open') {
    throw new DemoError('门店当前休息中，暂时无法下单', 400, 'STORE_CLOSED');
  }
  if (!Array.isArray(input.items) || input.items.length === 0) throw new DemoError('购物车是空的，请先选择菜品');
  if (input.items.length > 60) throw new DemoError('单笔订单菜品过多');

  let table: DemoDB['tables'][number] | null = null;
  if (input.orderType === 'dine_in') {
    if (!input.tableId) throw new DemoError('请先扫码选择桌台，或选择到店自取');
    table = db.tables.find((t) => t.id === input.tableId && t.storeId === input.storeId) || null;
    if (!table) throw new DemoError('桌台不存在', 404, 'TABLE_NOT_FOUND');
  }
  if (input.orderType !== 'dine_in' && input.orderType !== 'takeaway') throw new DemoError('不支持的订单类型');

  const now = input.createdAt || new Date().toISOString();
  const dishQty = new Map<number, number>();
  const builtItems: Order['items'] = [];
  let itemId = nextItemId(db);

  for (const rawItem of input.items) {
    const dishId = Number(rawItem.dishId);
    const quantity = Math.floor(Number(rawItem.quantity));
    if (!dishId || !Number.isFinite(quantity) || quantity < 1 || quantity > 99) throw new DemoError('菜品数量不合法');
    const dish = db.dishes.find((d) => d.id === dishId && d.storeId === input.storeId);
    if (!dish) throw new DemoError('部分菜品已下架，请刷新菜单后重试', 400, 'DISH_NOT_FOUND');
    if (input.source === 'customer' && dish.status !== 'on') throw new DemoError(`「${dish.name}」已下架`, 400, 'DISH_OFF');
    const requestedIds = Array.from(new Set((rawItem.optionIds || []).map((x) => Number(x)).filter(Boolean)));
    const selected: SelectedOption[] = [];
    let delta = 0;
    for (const group of dish.specGroups || []) {
      const groupOptions = group.options || [];
      const picked = groupOptions.filter((o) => requestedIds.includes(o.id));
      if (group.required && picked.length === 0 && groupOptions.length > 0) {
        throw new DemoError(`请选择「${dish.name}」的${group.name}`);
      }
      if (picked.length > 0 && !group.multiple && picked.length > 1) {
        throw new DemoError(`「${dish.name}」的${group.name}只能选择一项`);
      }
      for (const o of picked) {
        delta += o.priceDeltaCents || 0;
        selected.push({
          groupId: group.id,
          groupName: group.name,
          optionId: o.id,
          optionName: o.name,
          priceDeltaCents: o.priceDeltaCents || 0,
        });
      }
    }
    for (const id of requestedIds) {
      if (!(dish.specGroups || []).some((g) => g.options.some((o) => o.id === id))) {
        throw new DemoError(`「${dish.name}」的规格选项已失效，请重新选择`);
      }
    }
    const unitPriceCents = dish.priceCents + delta;
    const note = String(rawItem.note || '').trim().slice(0, 100);
    builtItems.push({
      id: itemId++,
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
    const dish = db.dishes.find((d) => d.id === dishId)!;
    if (input.source === 'customer' && dish.status !== 'on') throw new DemoError(`「${dish.name}」已下架，请刷新菜单后重试`);
    if (dish.stock != null && dish.stock < qty) {
      throw new DemoError(`「${dish.name}」库存不足，仅剩 ${Math.max(dish.stock, 0)} 份`, 409, 'OUT_OF_STOCK');
    }
  }

  const subtotalCents = builtItems.reduce((s, it) => s + it.subtotalCents, 0);
  let discountCents = 0;
  let coupon: DemoDB['coupons'][number] | null = null;
  if (input.couponCode) {
    const validated = validateCoupon(db, input.storeId, input.couponCode, subtotalCents);
    coupon = validated.coupon;
    discountCents = validated.discountCents;
  }
  const packingFeeCents = input.orderType === 'takeaway' ? store.packingFeeCents || 0 : 0;
  const totalCents = Math.max(0, subtotalCents - discountCents + packingFeeCents);

  let status: OrderStatus = 'pending';
  let acceptedAt: string | null = null;
  if (input.paymentMode === 'online') status = 'pending_payment';
  else if (input.source === 'customer' && store.autoAccept) {
    status = 'preparing';
    acceptedAt = now;
  }
  const orderNo = makeOrderNo(db, input.storeId);
  const accessToken = randomToken(24);
  const customerName = String(input.customerName || '').trim().slice(0, 30);
  const note = String(input.note || '').trim().slice(0, 200);
  const dinnerCount =
    input.orderType === 'dine_in' && Number(input.dinnerCount) > 0 ? Math.min(Math.floor(Number(input.dinnerCount)), 99) : null;

  const order: DemoOrder = {
    id: nextId(db.orders),
    orderNo,
    storeId: input.storeId,
    tableId: table ? table.id : null,
    tableName: table ? table.name : '',
    orderType: input.orderType,
    status,
    paymentStatus: 'unpaid',
    paymentMethod: null,
    subtotalCents,
    discountCents,
    packingFeeCents,
    totalCents,
    couponCode: coupon ? coupon.code : null,
    couponTitle: coupon ? coupon.title : null,
    customerName,
    note,
    dinnerCount,
    source: input.source,
    accessToken,
    createdAt: now,
    updatedAt: now,
    acceptedAt,
    readyAt: null,
    completedAt: null,
    cancelledAt: null,
    paidAt: null,
    cancelReason: '',
    items: builtItems,
  };
  db.orders.push(order);
  for (const [dishId, qty] of dishQty) {
    const dish = db.dishes.find((d) => d.id === dishId)!;
    if (dish.stock != null) dish.stock -= qty;
    dish.soldCount += qty;
  }
  if (coupon) coupon.usedCount += 1;
  commit();
  return mapOrder(db, order, { includeAccessToken: input.source === 'customer' });
}

export function payOrder(
  db: DemoDB,
  orderId: number,
  method: string,
  operatorId: number | null = null,
  at?: string,
): Order {
  const allowed = ['wechat', 'alipay', 'cash', 'card'];
  if (!allowed.includes(method)) throw new DemoError('请选择有效的收款方式');
  const order = getOrderById(db, orderId);
  if (!order) throw new DemoError('订单不存在', 404, 'ORDER_NOT_FOUND');
  if (order.status === 'cancelled') throw new DemoError('订单已取消，无法收款');
  if (order.paymentStatus === 'paid') throw new DemoError('订单已支付，请勿重复收款');
  if (order.paymentStatus === 'refunded') throw new DemoError('订单已退款，无法收款');
  if (order.status === 'pending_payment' && method === 'pay_later') throw new DemoError('请选择实际收款方式');
  const store = db.stores.find((s) => s.id === order.storeId);
  const now = at || new Date().toISOString();
  const operator = operatorId != null ? db.users.find((u) => u.id === operatorId) : null;
  db.payments.push({
    id: nextId(db.payments),
    storeId: order.storeId,
    orderId: order.id,
    amountCents: order.totalCents,
    method,
    type: 'payment',
    transactionNo: makeTransactionNo(method === 'cash' ? 'C' : 'T'),
    note: '',
    operatorName: operator?.displayName,
    createdAt: now,
  });
  if (order.status === 'pending_payment') {
    if (store?.autoAccept) {
      order.status = 'preparing';
      order.acceptedAt = now;
    } else {
      order.status = 'pending';
    }
  }
  order.paymentStatus = 'paid';
  order.paymentMethod = method;
  order.paidAt = now;
  order.updatedAt = now;
  commit();
  return mapOrder(db, order, { includePayments: true, includeAccessToken: true });
}

function cancelOrderInternal(db: DemoDB, orderId: number, reason: string, operatorId: number | null): Order {
  const order = getOrderById(db, orderId);
  if (!order) throw new DemoError('订单不存在', 404, 'ORDER_NOT_FOUND');
  if (order.status === 'cancelled') throw new DemoError('订单已经取消');
  if (order.status === 'completed') throw new DemoError('已完成订单不可取消');
  const now = new Date().toISOString();
  const operator = operatorId != null ? db.users.find((u) => u.id === operatorId) : null;
  if (order.paymentStatus === 'paid') {
    db.payments.push({
      id: nextId(db.payments),
      storeId: order.storeId,
      orderId: order.id,
      amountCents: -Math.abs(order.totalCents),
      method: order.paymentMethod || 'cash',
      type: 'refund',
      transactionNo: makeTransactionNo('R'),
      note: '订单取消自动退款',
      operatorName: operator?.displayName,
      createdAt: now,
    });
    order.paymentStatus = 'refunded';
  }
  order.status = 'cancelled';
  order.cancelledAt = now;
  order.cancelReason = String(reason || '').slice(0, 200);
  order.updatedAt = now;
  for (const item of order.items) {
    if (item.dishId != null) {
      const dish = db.dishes.find((d) => d.id === item.dishId);
      if (dish) {
        if (dish.stock != null) dish.stock += item.quantity;
        dish.soldCount = Math.max(0, dish.soldCount - item.quantity);
      }
    }
  }
  if (order.couponCode) {
    const coupon = db.coupons.find((c) => c.storeId === order.storeId && c.code === order.couponCode);
    if (coupon) coupon.usedCount = Math.max(0, coupon.usedCount - 1);
  }
  commit();
  return mapOrder(db, order, { includePayments: true, includeAccessToken: true });
}

export function cancelOrder(db: DemoDB, orderId: number, reason: string, operatorId: number | null = null): Order {
  return cancelOrderInternal(db, orderId, reason, operatorId);
}

export function transitionOrder(
  db: DemoDB,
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
  const order = getOrderById(db, orderId);
  if (!order) throw new DemoError('订单不存在', 404, 'ORDER_NOT_FOUND');
  if (target === 'cancelled') return cancelOrderInternal(db, orderId, opts.reason || '商家取消订单', opts.operatorId ?? null);
  if (!(transitions[order.status] || []).includes(target)) {
    throw new DemoError('当前订单状态无法执行该操作', 409, 'INVALID_TRANSITION');
  }
  const now = opts.at || new Date().toISOString();
  if (target === 'preparing') {
    order.status = 'preparing';
    order.acceptedAt = now;
    order.updatedAt = now;
  } else if (target === 'ready') {
    order.status = 'ready';
    order.readyAt = now;
    order.updatedAt = now;
  } else if (target === 'completed') {
    order.status = 'completed';
    order.completedAt = now;
    order.updatedAt = now;
  }
  commit();
  return mapOrder(db, order, { includePayments: true, includeAccessToken: true });
}

export function expireStalePendingPayments(db: DemoDB, storeId: number, minutes = 15): number {
  const threshold = new Date(Date.now() - minutes * 60 * 1000).toISOString();
  const stale = db.orders.filter(
    (o) => o.storeId === storeId && o.status === 'pending_payment' && o.createdAt < threshold,
  );
  for (const o of stale) cancelOrderInternal(db, o.id, '超时未支付，系统自动取消', null);
  return stale.length;
}

export function tablesWithState(db: DemoDB, storeId: number) {
  const tables = db.tables
    .filter((t) => t.storeId === storeId)
    .sort((a, b) => a.sort - b.sort || a.id - b.id);
  const active = db.orders.filter(
    (o) =>
      o.storeId === storeId &&
      o.tableId != null &&
      !['pending_payment', 'cancelled'].includes(o.status) &&
      (o.status !== 'completed' || o.paymentStatus === 'unpaid'),
  );
  return tables.map((row) => {
    const orders = active.filter((o) => o.tableId === row.id);
    const hasInProgress = orders.some((o) => ['pending', 'preparing', 'ready'].includes(o.status));
    const unpaidCents = orders.filter((o) => o.paymentStatus === 'unpaid').reduce((s, o) => s + o.totalCents, 0);
    const state: 'idle' | 'dining' | 'billing' = orders.length === 0 ? 'idle' : hasInProgress ? 'dining' : 'billing';
    const { storeId: _s, createdAt: _c, ...base } = row;
    return {
      ...clone(base),
      state,
      activeOrderCount: orders.length,
      activeTotalCents: orders.reduce((s, o) => s + o.totalCents, 0),
      unpaidCents,
    };
  });
}

export function rangeData(db: DemoDB, storeId: number, range: string) {
  const now = new Date();
  let days = 7;
  let startDate = startOfDay(addDays(now, -6));
  let endDate = endOfDay(now);
  let normalized = range;
  let fromIso = '';
  let toIso = '';
  if (range === 'today') {
    days = 1;
    startDate = startOfDay(now);
    endDate = endOfDay(now);
    normalized = 'today';
  } else if (range === '30d') {
    days = 30;
    startDate = startOfDay(addDays(now, -29));
    endDate = endOfDay(now);
    normalized = '30d';
  } else if (range === 'custom') {
    normalized = 'custom';
  } else {
    normalized = '7d';
  }
  fromIso = startDate.toISOString();
  toIso = endDate.toISOString();
  const payments = db.payments.filter(
    (p) => p.storeId === storeId && p.createdAt >= fromIso && p.createdAt <= toIso,
  );
  const salesOrders = db.orders.filter(
    (o) =>
      o.storeId === storeId &&
      o.createdAt >= fromIso &&
      o.createdAt <= toIso &&
      !['cancelled', 'pending_payment'].includes(o.status),
  );
  return { normalized, startDate, endDate, days, fromIso, toIso, payments, salesOrders };
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

void dateKey;
void shiftIso;
