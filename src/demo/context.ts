import type { Role } from '@shared/types';
import { assetUrl } from '../lib/url';
import { DemoDB, DemoError, DemoUser, currentUserId, getUser } from './db';

export interface RequestContext {
  db: DemoDB;
  method: string;
  pathname: string;
  query: URLSearchParams;
  body: any;
  headers: Record<string, string>;
}

export interface AuthContext {
  userId: number;
  user: DemoUser;
  storeId: number;
  role: Role;
}

export function requireAuth(ctx: RequestContext): AuthContext {
  const uid = currentUserId();
  if (!uid) throw new DemoError('请先登录商家账号', 401, 'UNAUTHORIZED');
  const user = getUser(ctx.db, uid);
  if (!user || !user.active) throw new DemoError('请先登录商家账号', 401, 'UNAUTHORIZED');
  const memberships = ctx.db.memberships.filter((m) => m.userId === uid);
  if (!memberships.length) throw new DemoError('当前账号未绑定任何门店', 403, 'NO_STORE');
  const bodyStoreId =
    ctx.body && typeof ctx.body === 'object' && !(typeof File !== 'undefined' && ctx.body instanceof File)
      ? Number(ctx.body.storeId || 0)
      : 0;
  let storeId = Number(ctx.headers['x-store-id'] || ctx.query.get('storeId') || bodyStoreId || 0);
  if (!storeId) storeId = memberships[0].storeId;
  const membership = memberships.find((m) => m.storeId === storeId);
  if (!membership) throw new DemoError('无权访问该门店', 403, 'FORBIDDEN');
  return { userId: uid, user, storeId, role: membership.role };
}

export function requireRole(auth: AuthContext, ...roles: Role[]) {
  if (!roles.includes(auth.role)) {
    throw new DemoError('当前账号无权执行该操作', 403, 'FORBIDDEN');
  }
}

function fixString(v: string): string {
  if (v.startsWith('/images/') || v.startsWith('/uploads/')) return assetUrl(v);
  return v;
}

export function prefixImages(value: any): any {
  if (typeof value === 'string') return fixString(value);
  if (Array.isArray(value)) return value.map(prefixImages);
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const key of Object.keys(value)) out[key] = prefixImages(value[key]);
    return out;
  }
  return value;
}

export function cleanImageUrl(v: unknown): string {
  if (typeof v !== 'string') return '';
  const val = v.trim();
  if (!val) return '';
  if (val.startsWith('/') || val.startsWith('http://') || val.startsWith('https://') || val.startsWith('data:')) {
    return val.slice(0, 2000000);
  }
  return '';
}

export function parseTags(input: unknown): string[] {
  if (Array.isArray(input)) return input.map((x) => String(x).trim()).filter(Boolean).slice(0, 6);
  if (typeof input === 'string') {
    return input
      .split(/[,，、\s]+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 6);
  }
  return [];
}

export function cleanName(v: unknown, max = 30): string {
  const s = String(v ?? '').trim();
  if (!s) throw new DemoError('名称不能为空');
  if (s.length > max) throw new DemoError(`名称不能超过 ${max} 个字`);
  return s;
}
