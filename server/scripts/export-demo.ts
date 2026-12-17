import '../env';
import fs from 'node:fs';
import path from 'node:path';
import { db, nowIso } from '../db';
import { mapCoupon, mapRequest, mapStore, mapTableBase } from '../lib/helpers';
import { hydrateOrder } from '../lib/orders';
import { loadMenu } from '../lib/menu';

const DEMO_PASSWORDS: Record<string, string> = {
  admin: 'admin123',
  manager: '123456',
  cashier: '123456',
  kitchen: '123456',
};

const users = (db.prepare('SELECT * FROM users ORDER BY id ASC').all() as any[]).map((u) => ({
  id: u.id,
  username: u.username,
  password: DEMO_PASSWORDS[u.username] || '123456',
  displayName: u.display_name,
  active: !!u.active,
  createdAt: u.created_at,
}));

const memberships = (db.prepare('SELECT * FROM store_staff ORDER BY store_id ASC, user_id ASC').all() as any[]).map((m) => ({
  storeId: m.store_id,
  userId: m.user_id,
  role: m.role,
  createdAt: m.created_at,
}));

const stores = (db.prepare('SELECT * FROM stores ORDER BY id ASC').all() as any[]).map(mapStore);

const categories = (db.prepare('SELECT * FROM categories ORDER BY store_id ASC, sort ASC, id ASC').all() as any[]).map((c) => ({
  id: c.id,
  storeId: c.store_id,
  name: c.name,
  description: c.description || '',
  sort: c.sort || 0,
  active: !!c.active,
}));

const dishes: any[] = [];
for (const store of stores) {
  const menu = loadMenu(store.id, true);
  for (const dish of menu.dishes) {
    dishes.push({ ...dish, storeId: store.id });
  }
}

const tables = (db.prepare('SELECT * FROM tables ORDER BY store_id ASC, sort ASC, id ASC').all() as any[]).map((t) => ({
  ...mapTableBase(t),
  storeId: t.store_id,
  createdAt: t.created_at,
}));

const coupons = (db.prepare('SELECT * FROM coupons ORDER BY id ASC').all() as any[]).map((c) => {
  const mapped = mapCoupon(c);
  return {
    id: mapped.id,
    storeId: c.store_id,
    code: mapped.code,
    title: mapped.title,
    description: mapped.description,
    type: mapped.type,
    value: mapped.value,
    minSpendCents: mapped.minSpendCents,
    maxDiscountCents: mapped.maxDiscountCents,
    total: mapped.total,
    usedCount: mapped.usedCount,
    active: mapped.active,
    startsAt: mapped.startsAt,
    endsAt: mapped.endsAt,
    createdAt: c.created_at,
  };
});

const orders = (db.prepare('SELECT * FROM orders ORDER BY id ASC').all() as any[]).map((row) => {
  const order = hydrateOrder(row, { includeAccessToken: true });
  return order;
});

const payments = (
  db
    .prepare(
      `SELECT p.*, u.display_name AS operator_name
       FROM payments p LEFT JOIN users u ON u.id = p.operator_id
       ORDER BY p.id ASC`,
    )
    .all() as any[]
).map((p) => ({
  id: p.id,
  storeId: p.store_id,
  orderId: p.order_id,
  amountCents: p.amount_cents,
  method: p.method,
  type: p.type,
  transactionNo: p.transaction_no,
  operatorName: p.operator_name || undefined,
  note: p.note || '',
  createdAt: p.created_at,
}));

const serviceRequests = (
  db
    .prepare(
      `SELECT r.*, o.order_no FROM service_requests r
       LEFT JOIN orders o ON o.id = r.order_id
       ORDER BY r.id ASC`,
    )
    .all() as any[]
).map(mapRequest);

const snapshot = {
  version: 2,
  exportedAt: nowIso(),
  users,
  memberships,
  stores,
  categories,
  dishes,
  tables,
  coupons,
  orders,
  payments,
  serviceRequests,
};

const outFile = path.resolve(process.cwd(), 'src/demo/snapshot.json');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(snapshot), 'utf8');

console.log(
  `演示快照已生成：${outFile}\n门店 ${stores.length} · 菜品 ${dishes.length} · 桌台 ${tables.length} · 订单 ${orders.length} · 支付 ${payments.length} · 文件 ${(fs.statSync(outFile).size / 1024).toFixed(1)} KB`,
);

db.close();
