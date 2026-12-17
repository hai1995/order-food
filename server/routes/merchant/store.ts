import { Router } from 'express';
import { db, nowIso } from '../../db';
import { requireRoles } from '../../auth';
import { AppError } from '../../lib/errors';
import { h } from '../../lib/http';
import { cleanImageUrl, mapStore } from '../../lib/helpers';
import { hashPassword } from '../../lib/password';

const router = Router();

router.get(
  '/store',
  h((req, res) => {
    const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(req.auth!.storeId) as any;
    if (!row) throw new AppError('门店不存在', 404);
    res.json({ store: mapStore(row), role: req.auth!.role });
  }),
);

router.patch(
  '/store',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId) as any;
    if (!row) throw new AppError('门店不存在', 404);
    const b = req.body || {};
    const name = b.name !== undefined ? String(b.name).trim().slice(0, 40) : row.name;
    if (!name) throw new AppError('门店名称不能为空');
    const tagline = b.tagline !== undefined ? String(b.tagline || '').trim().slice(0, 60) : row.tagline;
    const description = b.description !== undefined ? String(b.description || '').trim().slice(0, 400) : row.description;
    const phone = b.phone !== undefined ? String(b.phone || '').trim().slice(0, 30) : row.phone;
    const address = b.address !== undefined ? String(b.address || '').trim().slice(0, 120) : row.address;
    const logo = b.logo !== undefined ? cleanImageUrl(b.logo) : row.logo;
    const cover = b.cover !== undefined ? cleanImageUrl(b.cover) : row.cover;
    const notice = b.notice !== undefined ? String(b.notice || '').trim().slice(0, 200) : row.notice;
    const openTime = b.openTime !== undefined ? String(b.openTime || '').trim() : row.open_time;
    const closeTime = b.closeTime !== undefined ? String(b.closeTime || '').trim() : row.close_time;
    if (!/^\d{2}:\d{2}$/.test(openTime) || !/^\d{2}:\d{2}$/.test(closeTime)) throw new AppError('营业时间格式应为 HH:MM');
    const status = b.status !== undefined ? (b.status === 'closed' ? 'closed' : 'open') : row.status;
    const autoAccept = b.autoAccept !== undefined ? (b.autoAccept ? 1 : 0) : row.auto_accept;
    const allowPayLater = b.allowPayLater !== undefined ? (b.allowPayLater ? 1 : 0) : row.allow_pay_later;
    let packingFeeCents = row.packing_fee_cents;
    if (b.packingFeeCents !== undefined) {
      packingFeeCents = Math.round(Number(b.packingFeeCents));
      if (!Number.isFinite(packingFeeCents) || packingFeeCents < 0 || packingFeeCents > 100000) throw new AppError('打包费不合法');
    }
    const receiptFooter = b.receiptFooter !== undefined ? String(b.receiptFooter || '').trim().slice(0, 120) : row.receipt_footer;
    db.prepare(
      `UPDATE stores SET name = ?, tagline = ?, description = ?, phone = ?, address = ?, logo = ?, cover = ?, notice = ?,
       open_time = ?, close_time = ?, status = ?, auto_accept = ?, allow_pay_later = ?, packing_fee_cents = ?, receipt_footer = ?
       WHERE id = ?`,
    ).run(
      name,
      tagline,
      description,
      phone,
      address,
      logo,
      cover,
      notice,
      openTime,
      closeTime,
      status,
      autoAccept,
      allowPayLater,
      packingFeeCents,
      receiptFooter,
      storeId,
    );
    const fresh = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId) as any;
    res.json({ store: mapStore(fresh) });
  }),
);

router.get(
  '/staff',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.active, u.created_at, ss.role
         FROM store_staff ss JOIN users u ON u.id = ss.user_id
         WHERE ss.store_id = ? ORDER BY CASE ss.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 WHEN 'cashier' THEN 2 ELSE 3 END, u.id ASC`,
      )
      .all(storeId) as any[];
    const staff = rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      active: !!r.active,
      createdAt: r.created_at,
      isSelf: r.id === req.auth!.user.id,
    }));
    res.json({ staff, myRole: req.auth!.role });
  }),
);

router.post(
  '/staff',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const myRole = req.auth!.role;
    const username = String(req.body?.username || '').trim();
    const displayName = String(req.body?.displayName || '').trim().slice(0, 20);
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || 'cashier');
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw new AppError('登录账号需为 3-20 位字母、数字或下划线');
    if (!displayName) throw new AppError('请输入员工姓名');
    if (password.length < 6) throw new AppError('初始密码至少 6 位');
    if (!['manager', 'cashier', 'kitchen'].includes(role)) throw new AppError('不支持创建该角色');
    if (role === 'manager' && myRole !== 'owner') throw new AppError('只有老板可以添加店长账号', 403);
    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) throw new AppError('该登录账号已存在', 409, 'USERNAME_TAKEN');
    const run = db.transaction(() => {
      const now = nowIso();
      const info = db
        .prepare('INSERT INTO users (username, password_hash, display_name, active, created_at) VALUES (?, ?, ?, 1, ?)')
        .run(username, hashPassword(password), displayName, now);
      const userId = Number(info.lastInsertRowid);
      db.prepare('INSERT INTO store_staff (store_id, user_id, role, created_at) VALUES (?, ?, ?, ?)').run(storeId, userId, role, now);
      return userId;
    });
    const userId = run();
    res.status(201).json({
      staff: { id: userId, username, displayName, role, active: true, createdAt: nowIso(), isSelf: false },
    });
  }),
);

router.patch(
  '/staff/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const myRole = req.auth!.role;
    const targetId = Number(req.params.id);
    const membership = db.prepare('SELECT * FROM store_staff WHERE store_id = ? AND user_id = ?').get(storeId, targetId) as any;
    if (!membership) throw new AppError('员工不存在', 404);
    if (targetId === req.auth!.user.id) throw new AppError('不能在员工管理中修改自己的账号');
    if (membership.role === 'owner') throw new AppError('不能修改老板账号', 403);
    if (myRole !== 'owner' && membership.role === 'manager') throw new AppError('只有老板可以管理店长账号', 403);

    const b = req.body || {};
    if (b.role !== undefined) {
      const newRole = String(b.role);
      if (!['manager', 'cashier', 'kitchen'].includes(newRole)) throw new AppError('不支持的角色');
      if (newRole === 'manager' && myRole !== 'owner') throw new AppError('只有老板可以设置店长角色', 403);
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as any;
    if (!user) throw new AppError('员工不存在', 404);
    let displayName = user.display_name;
    if (b.displayName !== undefined) {
      displayName = String(b.displayName || '').trim().slice(0, 20);
      if (!displayName) throw new AppError('请输入员工姓名');
    }
    let newPasswordHash: string | null = null;
    if (b.password !== undefined && b.password !== null && b.password !== '') {
      const pw = String(b.password);
      if (pw.length < 6) throw new AppError('新密码至少 6 位');
      newPasswordHash = hashPassword(pw);
    }
    const active = b.active !== undefined ? (b.active ? 1 : 0) : user.active;
    const run = db.transaction(() => {
      db.prepare('UPDATE users SET display_name = ?, active = ? WHERE id = ?').run(displayName, active, targetId);
      if (newPasswordHash) db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newPasswordHash, targetId);
      if (b.role !== undefined) {
        db.prepare('UPDATE store_staff SET role = ? WHERE store_id = ? AND user_id = ?').run(String(b.role), storeId, targetId);
      }
    });
    run();
    const fresh = db
      .prepare('SELECT u.id, u.username, u.display_name, u.active, u.created_at, ss.role FROM store_staff ss JOIN users u ON u.id = ss.user_id WHERE ss.store_id = ? AND u.id = ?')
      .get(storeId, targetId) as any;
    res.json({
      staff: {
        id: fresh.id,
        username: fresh.username,
        displayName: fresh.display_name,
        role: fresh.role,
        active: !!fresh.active,
        createdAt: fresh.created_at,
        isSelf: false,
      },
    });
  }),
);

export default router;
