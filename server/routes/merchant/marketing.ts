import { Router } from 'express';
import { db, nowIso } from '../../db';
import { requireRoles } from '../../auth';
import { AppError } from '../../lib/errors';
import { h } from '../../lib/http';
import { mapCoupon } from '../../lib/helpers';

const router = Router();

function parseOptionalDate(v: unknown, label: string): string | null {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new AppError(`${label}格式不正确`);
  return d.toISOString();
}

function parseOptionalInt(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0) throw new AppError('数值不合法');
  return n;
}

function validatePayload(body: any, storeId: number, existing?: any) {
  const code = String(body.code !== undefined ? body.code : existing?.code || '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z0-9]{2,16}$/.test(code)) throw new AppError('券码需为 2-16 位大写字母或数字');
  const dup = existing
    ? db.prepare('SELECT id FROM coupons WHERE store_id = ? AND UPPER(code) = ? AND id != ?').get(storeId, code, existing.id)
    : db.prepare('SELECT id FROM coupons WHERE store_id = ? AND UPPER(code) = ?').get(storeId, code);
  if (dup) throw new AppError('该券码已存在，请更换');

  const title = String(body.title !== undefined ? body.title : existing?.title || '').trim().slice(0, 30);
  if (!title) throw new AppError('请输入优惠券标题');
  const description = String(body.description !== undefined ? body.description : existing?.description || '').trim().slice(0, 100);
  const type = body.type !== undefined ? String(body.type) : existing?.type;
  if (type !== 'fixed' && type !== 'rate') throw new AppError('优惠类型不正确');

  const rawValue = body.value !== undefined ? Number(body.value) : Number(existing?.value);
  let value: number;
  if (type === 'fixed') {
    value = Math.round(rawValue);
    if (!Number.isFinite(value) || value < 1 || value > 10000000) throw new AppError('立减金额不合法');
  } else {
    value = Number(rawValue);
    if (!Number.isFinite(value) || value <= 0 || value >= 10) throw new AppError('折扣需为 0.1 - 9.9 之间的数字（如 8.8 表示 8.8 折）');
    value = Math.round(value * 10) / 10;
  }
  const minSpendCents = body.minSpendCents !== undefined ? Math.max(0, Math.floor(Number(body.minSpendCents) || 0)) : existing?.min_spend_cents || 0;
  const maxDiscountCents =
    body.maxDiscountCents !== undefined ? parseOptionalInt(body.maxDiscountCents) : existing?.max_discount_cents ?? null;
  const total = body.total !== undefined ? parseOptionalInt(body.total) : existing?.total ?? null;
  const active = body.active !== undefined ? (body.active ? 1 : 0) : existing ? existing.active : 1;
  const startsAt = body.startsAt !== undefined ? parseOptionalDate(body.startsAt, '开始时间') : existing?.starts_at ?? null;
  const endsAt = body.endsAt !== undefined ? parseOptionalDate(body.endsAt, '结束时间') : existing?.ends_at ?? null;
  if (startsAt && endsAt && new Date(startsAt) > new Date(endsAt)) throw new AppError('结束时间必须晚于开始时间');
  return { code, title, description, type, value, minSpendCents, maxDiscountCents, total, active, startsAt, endsAt };
}

router.get(
  '/coupons',
  h((req, res) => {
    const rows = db.prepare('SELECT * FROM coupons WHERE store_id = ? ORDER BY id DESC').all(req.auth!.storeId) as any[];
    res.json({ coupons: rows.map(mapCoupon) });
  }),
);

router.post(
  '/coupons',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const v = validatePayload(req.body || {}, storeId);
    const info = db
      .prepare(
        `INSERT INTO coupons (store_id, code, title, description, type, value, min_spend_cents, max_discount_cents, total, used_count, active, starts_at, ends_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      )
      .run(storeId, v.code, v.title, v.description, v.type, v.value, v.minSpendCents, v.maxDiscountCents, v.total, v.active, v.startsAt, v.endsAt, nowIso());
    const row = db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(info.lastInsertRowid)) as any;
    res.status(201).json({ coupon: mapCoupon(row) });
  }),
);

router.patch(
  '/coupons/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM coupons WHERE id = ? AND store_id = ?').get(id, storeId) as any;
    if (!existing) throw new AppError('优惠券不存在', 404);
    const v = validatePayload(req.body || {}, storeId, existing);
    db.prepare(
      `UPDATE coupons SET code = ?, title = ?, description = ?, type = ?, value = ?, min_spend_cents = ?, max_discount_cents = ?,
       total = ?, active = ?, starts_at = ?, ends_at = ? WHERE id = ?`,
    ).run(v.code, v.title, v.description, v.type, v.value, v.minSpendCents, v.maxDiscountCents, v.total, v.active, v.startsAt, v.endsAt, id);
    const row = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id) as any;
    res.json({ coupon: mapCoupon(row) });
  }),
);

router.delete(
  '/coupons/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM coupons WHERE id = ? AND store_id = ?').get(id, storeId) as any;
    if (!existing) throw new AppError('优惠券不存在', 404);
    if (existing.used_count > 0) throw new AppError('该优惠券已有使用记录，为保留账务记录建议停用而非删除', 409, 'COUPON_IN_USE');
    db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
    res.json({ ok: true });
  }),
);

export default router;
