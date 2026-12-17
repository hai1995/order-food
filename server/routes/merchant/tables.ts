import { Router } from 'express';
import { db, nowIso, randomToken } from '../../db';
import { requireRoles } from '../../auth';
import { AppError } from '../../lib/errors';
import { h } from '../../lib/http';
import { mapTableBase } from '../../lib/helpers';
import { getTablesWithState } from '../../lib/tables';

const router = Router();

function assertUniqueName(storeId: number, name: string, excludeId?: number) {
  const row = excludeId
    ? db.prepare('SELECT id FROM tables WHERE store_id = ? AND name = ? AND id != ?').get(storeId, name, excludeId)
    : db.prepare('SELECT id FROM tables WHERE store_id = ? AND name = ?').get(storeId, name);
  if (row) throw new AppError('桌台名称已存在');
}

router.get(
  '/tables',
  h((req, res) => {
    res.json({ tables: getTablesWithState(req.auth!.storeId) });
  }),
);

router.post(
  '/tables',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const name = String(req.body?.name || '').trim().slice(0, 20);
    if (!name) throw new AppError('请输入桌台名称');
    const capacity = Math.floor(Number(req.body?.capacity || 4));
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 100) throw new AppError('座位数需为 1 - 100');
    const area = String(req.body?.area || '').trim().slice(0, 20);
    const sort = Number.isFinite(Number(req.body?.sort)) ? Math.floor(Number(req.body.sort)) : 0;
    assertUniqueName(storeId, name);
    const info = db
      .prepare('INSERT INTO tables (store_id, name, capacity, area, qr_token, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(storeId, name, capacity, area, randomToken(9), sort, nowIso());
    const row = db.prepare('SELECT * FROM tables WHERE id = ?').get(Number(info.lastInsertRowid)) as any;
    res.status(201).json({ table: { ...mapTableBase(row), state: 'idle', activeOrderCount: 0, activeTotalCents: 0, unpaidCents: 0 } });
  }),
);

router.patch(
  '/tables/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM tables WHERE id = ? AND store_id = ?').get(id, storeId) as any;
    if (!row) throw new AppError('桌台不存在', 404);
    const name = req.body?.name !== undefined ? String(req.body.name || '').trim().slice(0, 20) : row.name;
    if (!name) throw new AppError('请输入桌台名称');
    const capacity = req.body?.capacity !== undefined ? Math.floor(Number(req.body.capacity)) : row.capacity;
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 100) throw new AppError('座位数需为 1 - 100');
    const area = req.body?.area !== undefined ? String(req.body.area || '').trim().slice(0, 20) : row.area;
    const sort = req.body?.sort !== undefined && Number.isFinite(Number(req.body.sort)) ? Math.floor(Number(req.body.sort)) : row.sort;
    assertUniqueName(storeId, name, id);
    db.prepare('UPDATE tables SET name = ?, capacity = ?, area = ?, sort = ? WHERE id = ?').run(name, capacity, area, sort, id);
    const tables = getTablesWithState(storeId);
    res.json({ table: tables.find((t) => t.id === id) });
  }),
);

router.patch(
  '/tables/:id/qr-token',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT id FROM tables WHERE id = ? AND store_id = ?').get(id, storeId);
    if (!row) throw new AppError('桌台不存在', 404);
    db.prepare('UPDATE tables SET qr_token = ? WHERE id = ?').run(randomToken(9), id);
    const tables = getTablesWithState(storeId);
    res.json({ table: tables.find((t) => t.id === id) });
  }),
);

router.delete(
  '/tables/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT id FROM tables WHERE id = ? AND store_id = ?').get(id, storeId);
    if (!row) throw new AppError('桌台不存在', 404);
    const active = db
      .prepare(
        `SELECT COUNT(*) AS c FROM orders WHERE table_id = ? AND store_id = ?
         AND status NOT IN ('cancelled', 'pending_payment')
         AND (status != 'completed' OR payment_status = 'unpaid')`,
      )
      .get(id, storeId) as any;
    if (active.c > 0) throw new AppError('该桌台还有进行中的订单，无法删除', 409, 'TABLE_IN_USE');
    db.prepare('DELETE FROM tables WHERE id = ?').run(id);
    res.json({ ok: true });
  }),
);

export default router;
