import { Router } from 'express';
import { db, nowIso } from '../../db';
import { AppError } from '../../lib/errors';
import { h } from '../../lib/http';
import { mapRequest } from '../../lib/helpers';

const router = Router();

router.get(
  '/service-requests',
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const status = String(req.query.status || 'pending');
    const where = ['r.store_id = ?'];
    const params: any[] = [storeId];
    if (status === 'pending' || status === 'handled') {
      where.push('r.status = ?');
      params.push(status);
    }
    const rows = db
      .prepare(
        `SELECT r.*, o.order_no FROM service_requests r LEFT JOIN orders o ON o.id = r.order_id
         WHERE ${where.join(' AND ')} ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 80`,
      )
      .all(...params) as any[];
    const pendingCount = (db.prepare("SELECT COUNT(*) AS c FROM service_requests WHERE store_id = ? AND status = 'pending'").get(storeId) as any).c;
    res.json({ requests: rows.map(mapRequest), pendingCount: Number(pendingCount) });
  }),
);

router.patch(
  '/service-requests/:id/handle',
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM service_requests WHERE id = ? AND store_id = ?').get(id, storeId) as any;
    if (!row) throw new AppError('服务呼叫不存在', 404);
    if (row.status !== 'handled') {
      db.prepare("UPDATE service_requests SET status = 'handled', handled_at = ?, handled_by = ? WHERE id = ?").run(
        nowIso(),
        req.auth!.user.id,
        id,
      );
    }
    const fresh = db
      .prepare('SELECT r.*, o.order_no FROM service_requests r LEFT JOIN orders o ON o.id = r.order_id WHERE r.id = ?')
      .get(id) as any;
    res.json({ request: mapRequest(fresh) });
  }),
);

export default router;
