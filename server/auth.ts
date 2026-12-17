import type { NextFunction, Request, Response } from 'express';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthUser, Membership, Role } from '../shared/types';
import { DATA_DIR, db } from './db';
import { hashPassword, verifyPassword } from './lib/password';

const SESSION_COOKIE = 'shike_session';
const SESSION_DAYS = 30;

export interface MerchantAuth {
  user: { id: number; username: string; displayName: string };
  storeId: number;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      auth?: MerchantAuth;
    }
  }
}

function getSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) return process.env.SESSION_SECRET;
  const file = path.join(DATA_DIR, '.session_secret');
  try {
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  } catch {
    // ignore
  }
  const secret = randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(file, secret, { mode: 0o600 });
  } catch {
    // ignore
  }
  return secret;
}

export function signSession(userId: number): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Date.now() + SESSION_DAYS * 86400 * 1000 })).toString('base64url');
  const sig = createHmac('sha256', getSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): number | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = createHmac('sha256', getSecret()).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || typeof data.uid !== 'number' || typeof data.exp !== 'number') return null;
    if (Date.now() > data.exp) return null;
    return data.uid;
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function getMemberships(userId: number): Membership[] {
  const rows = db
    .prepare(
      `SELECT s.id AS store_id, s.name AS store_name, s.slug, s.cover, s.address, s.status, ss.role
       FROM store_staff ss JOIN stores s ON s.id = ss.store_id
       WHERE ss.user_id = ? ORDER BY s.id ASC`,
    )
    .all(userId) as any[];
  return rows.map((r) => ({
    storeId: r.store_id,
    storeName: r.store_name,
    slug: r.slug,
    role: r.role as Role,
    cover: r.cover || null,
    address: r.address || '',
    status: r.status === 'closed' ? 'closed' : 'open',
  }));
}

export function loadAuthUser(userId: number): AuthUser | null {
  const row = db.prepare('SELECT id, username, display_name, active FROM users WHERE id = ?').get(userId) as any;
  if (!row || !row.active) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    memberships: getMemberships(row.id),
  };
}

export function readAuthUser(req: Request): AuthUser | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const uid = verifySessionToken(token);
  if (!uid) return null;
  return loadAuthUser(uid);
}

export function setSessionCookie(res: Response, userId: number) {
  res.cookie(SESSION_COOKIE, signSession(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === '1',
    maxAge: SESSION_DAYS * 86400 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function verifyLogin(username: string, password: string): AuthUser | null {
  const row = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(username.trim()) as any;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return loadAuthUser(row.id);
}

export function requireMerchant(req: Request, res: Response, next: NextFunction) {
  const user = readAuthUser(req);
  if (!user) return res.status(401).json({ error: '请先登录商家账号', code: 'UNAUTHORIZED' });
  const memberships = user.memberships;
  if (!memberships.length) return res.status(403).json({ error: '当前账号未绑定任何门店', code: 'NO_STORE' });
  let storeId = Number(req.headers['x-store-id'] || req.query.storeId || (req.body && req.body.storeId) || 0);
  if (!storeId) storeId = memberships[0].storeId;
  const membership = memberships.find((m) => m.storeId === storeId);
  if (!membership) return res.status(403).json({ error: '无权访问该门店', code: 'FORBIDDEN' });
  req.authUser = user;
  req.auth = {
    user: { id: user.id, username: user.username, displayName: user.displayName },
    storeId,
    role: membership.role,
  };
  return next();
}

export function requireRoles(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ error: '请先登录', code: 'UNAUTHORIZED' });
    if (!roles.includes(req.auth.role)) {
      return res.status(403).json({ error: '当前账号无权执行该操作', code: 'FORBIDDEN' });
    }
    return next();
  };
}

export function updatePassword(userId: number, newPassword: string) {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), userId);
}

export const SESSION_COOKIE_NAME = SESSION_COOKIE;
