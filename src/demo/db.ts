import snapshotJson from './snapshot.json';
import type {
  AuthUser,
  Category,
  Coupon,
  Dish,
  Membership,
  Order,
  Payment,
  PublicStore,
  Role,
  ServiceRequest,
  TableInfo,
} from '@shared/types';

export interface DemoUser {
  id: number;
  username: string;
  password: string;
  displayName: string;
  active: boolean;
  createdAt: string;
}

export interface DemoMembership {
  storeId: number;
  userId: number;
  role: Role;
  createdAt: string;
}

export type DemoStore = PublicStore;
export interface DemoCategory extends Category {
  storeId: number;
}
export interface DemoDish extends Dish {
  storeId: number;
}
export interface DemoTable extends TableInfo {
  storeId: number;
  createdAt: string;
}
export interface DemoCoupon extends Omit<Coupon, 'status'> {
  storeId: number;
  createdAt: string;
}
export interface DemoOrder extends Order {
  accessToken?: string;
}
export interface DemoPayment extends Payment {
  storeId: number;
  orderId: number;
}
export type DemoRequest = ServiceRequest;

export interface DemoDB {
  version: number;
  exportedAt: string;
  users: DemoUser[];
  memberships: DemoMembership[];
  stores: DemoStore[];
  categories: DemoCategory[];
  dishes: DemoDish[];
  tables: DemoTable[];
  coupons: DemoCoupon[];
  orders: DemoOrder[];
  payments: DemoPayment[];
  serviceRequests: DemoRequest[];
}

export class DemoError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'ERROR') {
    super(message);
    this.name = 'DemoError';
    this.status = status;
    this.code = code;
  }
}

export const DB_KEY = 'shike_demo_db_v1';
export const SESSION_KEY = 'shike_demo_session';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function pad2(n: number): string {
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

export function shiftIso(value: string | null | undefined, delta: number): string | null {
  if (!value) return value ?? null;
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return value;
  return new Date(t + delta).toISOString();
}

function shiftAll(db: DemoDB, delta: number) {
  if (!delta) return;
  for (const u of db.users) u.createdAt = shiftIso(u.createdAt, delta)!;
  for (const m of db.memberships) m.createdAt = shiftIso(m.createdAt, delta)!;
  for (const t of db.tables) t.createdAt = shiftIso(t.createdAt, delta)!;
  for (const c of db.coupons) {
    c.createdAt = shiftIso(c.createdAt, delta)!;
    c.startsAt = shiftIso(c.startsAt, delta);
    c.endsAt = shiftIso(c.endsAt, delta);
  }
  for (const o of db.orders) {
    o.createdAt = shiftIso(o.createdAt, delta)!;
    o.updatedAt = shiftIso(o.updatedAt, delta)!;
    o.acceptedAt = shiftIso(o.acceptedAt, delta);
    o.readyAt = shiftIso(o.readyAt, delta);
    o.completedAt = shiftIso(o.completedAt, delta);
    o.cancelledAt = shiftIso(o.cancelledAt, delta);
    o.paidAt = shiftIso(o.paidAt, delta);
  }
  for (const p of db.payments) p.createdAt = shiftIso(p.createdAt, delta)!;
  for (const r of db.serviceRequests) {
    r.createdAt = shiftIso(r.createdAt, delta)!;
    r.handledAt = shiftIso(r.handledAt, delta);
  }
}

function saveDB(db: DemoDB) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    throw new DemoError('演示环境本地存储空间不足，请尝试上传更小的图片', 400, 'STORAGE_FULL');
  }
}

let cache: DemoDB | null = null;

export function getDB(): DemoDB {
  if (cache) return cache;
  const snapshot = snapshotJson as unknown as DemoDB;
  const now = new Date();
  let db: DemoDB | null = null;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoDB;
      if (parsed && parsed.version === snapshot.version) db = parsed;
    }
  } catch {
    db = null;
  }
  if (!db) {
    db = clone(snapshot);
    const delta = now.getTime() - new Date(db.exportedAt).getTime();
    shiftAll(db, delta);
    db.exportedAt = now.toISOString();
    cache = db;
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
    } catch {
      // 忽略首次写入失败
    }
    return db;
  }
  const exported = new Date(db.exportedAt);
  if (dateKey(exported) !== dateKey(now)) {
    const delta = startOfDay(now).getTime() - startOfDay(exported).getTime();
    shiftAll(db, delta);
    db.exportedAt = now.toISOString();
    cache = db;
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
    } catch {
      // ignore
    }
  }
  cache = db;
  return db;
}

export function commit() {
  if (cache) saveDB(cache);
}

export function resetDemoDB() {
  cache = null;
  try {
    localStorage.removeItem(DB_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function nextId(rows: { id: number }[]): number {
  return rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
}

export function nextSpecIds(db: DemoDB): { groupId: number; optionId: number } {
  let groupId = 0;
  let optionId = 0;
  for (const d of db.dishes) {
    for (const g of d.specGroups || []) {
      groupId = Math.max(groupId, g.id);
      for (const o of g.options) optionId = Math.max(optionId, o.id);
    }
  }
  return { groupId: groupId + 1, optionId: optionId + 1 };
}

export function randomToken(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  let binary = '';
  for (const b of arr) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function makeTransactionNo(prefix = 'T'): string {
  const d = new Date();
  const body = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
  return `${prefix}${body}${Math.random().toString(16).slice(2, 6).toUpperCase()}`;
}

export function shiftRange(range: string): { from?: string; to?: string } {
  const now = new Date();
  if (range === 'today') return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString() };
  if (range === '7d') {
    return { from: startOfDay(addDays(now, -6)).toISOString(), to: endOfDay(now).toISOString() };
  }
  return {};
}

export function toMembership(db: DemoDB, m: DemoMembership): Membership {
  const s = db.stores.find((x) => x.id === m.storeId)!;
  return {
    storeId: s.id,
    storeName: s.name,
    slug: s.slug,
    role: m.role,
    cover: s.cover || null,
    address: s.address || '',
    status: s.status,
  };
}

export function getUser(db: DemoDB, userId: number): DemoUser | null {
  return db.users.find((u) => u.id === userId) || null;
}

export function buildAuthUser(db: DemoDB, user: DemoUser): AuthUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    memberships: db.memberships.filter((m) => m.userId === user.id).map((m) => toMembership(db, m)),
  };
}

export function currentUserId(): number | null {
  const raw = localStorage.getItem(SESSION_KEY);
  const id = Number(raw || 0);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export function setSession(userId: number | null) {
  if (userId == null) localStorage.removeItem(SESSION_KEY);
  else localStorage.setItem(SESSION_KEY, String(userId));
}
