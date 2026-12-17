import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { db, nowIso, UPLOAD_DIR } from '../../db';
import { requireRoles } from '../../auth';
import { AppError } from '../../lib/errors';
import { h } from '../../lib/http';
import { mapCategory, parseTags, cleanImageUrl } from '../../lib/helpers';
import { loadMenu } from '../../lib/menu';

const router = Router();

const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME[file.mimetype] || '.jpg';
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${ext}`;
    cb(null, name);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      cb(new AppError('仅支持 JPG / PNG / WebP 格式的图片', 400, 'INVALID_FILE'));
      return;
    }
    cb(null, true);
  },
});

function cleanName(v: unknown, max = 30): string {
  const s = String(v ?? '').trim();
  if (!s) throw new AppError('名称不能为空');
  if (s.length > max) throw new AppError(`名称不能超过 ${max} 个字`);
  return s;
}

function normalizeSpecGroups(raw: any) {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 8) throw new AppError('单个菜品最多配置 8 组规格');
  return raw.map((g: any) => {
    const name = String(g?.name || '').trim().slice(0, 20);
    if (!name) throw new AppError('规格分组名称不能为空');
    const optionsRaw = Array.isArray(g?.options) ? g.options : [];
    if (!optionsRaw.length) throw new AppError(`规格组「${name}」至少需要一个选项`);
    if (optionsRaw.length > 20) throw new AppError(`规格组「${name}」选项过多`);
    const options: { name: string; priceDeltaCents: number }[] = optionsRaw.map((o: any) => {
      const oname = String(o?.name || '').trim().slice(0, 20);
      if (!oname) throw new AppError(`规格组「${name}」的选项名称不能为空`);
      const delta = Math.round(Number(o?.priceDeltaCents || 0));
      if (!Number.isFinite(delta) || delta < 0 || delta > 100000) throw new AppError('规格加价不合法');
      return { name: oname, priceDeltaCents: delta };
    });
    return {
      name,
      required: !!g?.required,
      multiple: !!g?.multiple,
      options,
    };
  });
}

function writeSpecGroups(dishId: number, groups: ReturnType<typeof normalizeSpecGroups>) {
  db.prepare('DELETE FROM dish_spec_groups WHERE dish_id = ?').run(dishId);
  const insertGroup = db.prepare('INSERT INTO dish_spec_groups (dish_id, name, required, multiple, sort) VALUES (?, ?, ?, ?, ?)');
  const insertOption = db.prepare('INSERT INTO dish_spec_options (group_id, name, price_delta_cents, sort) VALUES (?, ?, ?, ?)');
  groups.forEach((g, gi) => {
    const gid = Number(insertGroup.run(dishId, g.name, g.required ? 1 : 0, g.multiple ? 1 : 0, gi).lastInsertRowid);
    g.options.forEach((o, oi) => {
      insertOption.run(gid, o.name, o.priceDeltaCents, oi);
    });
  });
}

function parseNullableStock(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > 99999) throw new AppError('库存数量需为 0 - 99999 的整数');
  return n;
}

router.get(
  '/menu',
  h((req, res) => {
    const menu = loadMenu(req.auth!.storeId, true);
    res.json(menu);
  }),
);

router.post(
  '/categories',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const name = cleanName(req.body?.name, 20);
    const description = String(req.body?.description || '').trim().slice(0, 60);
    const sort = Number.isFinite(Number(req.body?.sort)) ? Math.floor(Number(req.body.sort)) : 0;
    const active = req.body?.active === undefined ? 1 : req.body.active ? 1 : 0;
    const info = db
      .prepare('INSERT INTO categories (store_id, name, description, sort, active) VALUES (?, ?, ?, ?, ?)')
      .run(storeId, name, description, sort, active);
    const row = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(info.lastInsertRowid)) as any;
    res.status(201).json({ category: { ...mapCategory(row), dishCount: 0 } });
  }),
);

router.patch(
  '/categories/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM categories WHERE id = ? AND store_id = ?').get(id, storeId) as any;
    if (!row) throw new AppError('分类不存在', 404);
    const name = req.body?.name !== undefined ? cleanName(req.body.name, 20) : row.name;
    const description = req.body?.description !== undefined ? String(req.body.description || '').trim().slice(0, 60) : row.description;
    const sort = req.body?.sort !== undefined && Number.isFinite(Number(req.body.sort)) ? Math.floor(Number(req.body.sort)) : row.sort;
    const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : row.active;
    db.prepare('UPDATE categories SET name = ?, description = ?, sort = ?, active = ? WHERE id = ?').run(name, description, sort, active, id);
    const fresh = db.prepare('SELECT * FROM categories WHERE id = ?').get(id) as any;
    const dishCount = (db.prepare('SELECT COUNT(*) AS c FROM dishes WHERE category_id = ?').get(id) as any).c;
    res.json({ category: { ...mapCategory(fresh), dishCount } });
  }),
);

router.delete(
  '/categories/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM categories WHERE id = ? AND store_id = ?').get(id, storeId) as any;
    if (!row) throw new AppError('分类不存在', 404);
    const count = (db.prepare('SELECT COUNT(*) AS c FROM dishes WHERE category_id = ?').get(id) as any).c;
    if (count > 0) throw new AppError('该分类下还有菜品，请先移动或删除菜品', 409, 'CATEGORY_NOT_EMPTY');
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    res.json({ ok: true });
  }),
);

router.post(
  '/dishes',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const body = req.body || {};
    const name = cleanName(body.name, 30);
    const categoryId = body.categoryId ? Number(body.categoryId) : null;
    if (categoryId) {
      const cat = db.prepare('SELECT id FROM categories WHERE id = ? AND store_id = ?').get(categoryId, storeId);
      if (!cat) throw new AppError('所选分类不存在');
    }
    const priceCents = Math.round(Number(body.priceCents));
    if (!Number.isFinite(priceCents) || priceCents < 0 || priceCents > 10000000) throw new AppError('请输入正确的价格');
    const originalRaw = body.originalPriceCents;
    const originalPriceCents =
      originalRaw === null || originalRaw === undefined || originalRaw === ''
        ? null
        : Math.round(Number(originalRaw));
    if (originalPriceCents != null && (!Number.isFinite(originalPriceCents) || originalPriceCents < 0)) {
      throw new AppError('划线价不合法');
    }
    const stock = parseNullableStock(body.stock);
    const status = body.status === 'off' ? 'off' : 'on';
    const tags = parseTags(body.tags);
    const sort = Number.isFinite(Number(body.sort)) ? Math.floor(Number(body.sort)) : 0;
    const image = cleanImageUrl(body.image);
    const description = String(body.description || '').trim().slice(0, 200);
    const groups = normalizeSpecGroups(body.specGroups);

    const run = db.transaction(() => {
      const now = nowIso();
      const info = db
        .prepare(
          `INSERT INTO dishes (store_id, category_id, name, description, image, price_cents, original_price_cents, stock, sold_count, status, tags, sort, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
        )
        .run(storeId, categoryId, name, description, image, priceCents, originalPriceCents, stock, status, JSON.stringify(tags), sort, now, now);
      const dishId = Number(info.lastInsertRowid);
      writeSpecGroups(dishId, groups);
      return dishId;
    });
    const dishId = run();
    const menu = loadMenu(storeId, true);
    const dish = menu.dishes.find((d) => d.id === dishId);
    res.status(201).json({ dish });
  }),
);

router.patch(
  '/dishes/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM dishes WHERE id = ? AND store_id = ?').get(id, storeId) as any;
    if (!row) throw new AppError('菜品不存在', 404);
    const body = req.body || {};
    const name = body.name !== undefined ? cleanName(body.name, 30) : row.name;
    let categoryId = row.category_id;
    if (body.categoryId !== undefined) {
      categoryId = body.categoryId ? Number(body.categoryId) : null;
      if (categoryId) {
        const cat = db.prepare('SELECT id FROM categories WHERE id = ? AND store_id = ?').get(categoryId, storeId);
        if (!cat) throw new AppError('所选分类不存在');
      }
    }
    let priceCents = row.price_cents;
    if (body.priceCents !== undefined) {
      priceCents = Math.round(Number(body.priceCents));
      if (!Number.isFinite(priceCents) || priceCents < 0 || priceCents > 10000000) throw new AppError('请输入正确的价格');
    }
    let originalPriceCents = row.original_price_cents;
    if (body.originalPriceCents !== undefined) {
      originalPriceCents =
        body.originalPriceCents === null || body.originalPriceCents === ''
          ? null
          : Math.round(Number(body.originalPriceCents));
      if (originalPriceCents != null && (!Number.isFinite(originalPriceCents) || originalPriceCents < 0)) {
        throw new AppError('划线价不合法');
      }
    }
    const stock = body.stock !== undefined ? parseNullableStock(body.stock) : row.stock;
    const status = body.status !== undefined ? (body.status === 'off' ? 'off' : 'on') : row.status;
    const tags = body.tags !== undefined ? parseTags(body.tags) : parseTags(row.tags);
    const sort = body.sort !== undefined && Number.isFinite(Number(body.sort)) ? Math.floor(Number(body.sort)) : row.sort;
    const image = body.image !== undefined ? cleanImageUrl(body.image) : row.image;
    const description = body.description !== undefined ? String(body.description || '').trim().slice(0, 200) : row.description;
    const groups = body.specGroups !== undefined ? normalizeSpecGroups(body.specGroups) : null;

    const run = db.transaction(() => {
      db.prepare(
        `UPDATE dishes SET category_id = ?, name = ?, description = ?, image = ?, price_cents = ?, original_price_cents = ?,
         stock = ?, status = ?, tags = ?, sort = ?, updated_at = ? WHERE id = ?`,
      ).run(categoryId, name, description, image, priceCents, originalPriceCents, stock, status, JSON.stringify(tags), sort, nowIso(), id);
      if (groups) writeSpecGroups(id, groups);
    });
    run();
    const menu = loadMenu(storeId, true);
    const dish = menu.dishes.find((d) => d.id === id);
    res.json({ dish });
  }),
);

router.patch(
  '/dishes/:id/availability',
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM dishes WHERE id = ? AND store_id = ?').get(id, storeId) as any;
    if (!row) throw new AppError('菜品不存在', 404);
    const status = req.body?.status !== undefined ? (req.body.status === 'off' ? 'off' : 'on') : row.status;
    const stock = req.body?.stock !== undefined ? parseNullableStock(req.body.stock) : row.stock;
    db.prepare('UPDATE dishes SET status = ?, stock = ?, updated_at = ? WHERE id = ?').run(status, stock, nowIso(), id);
    const menu = loadMenu(storeId, true);
    const dish = menu.dishes.find((d) => d.id === id);
    res.json({ dish });
  }),
);

router.delete(
  '/dishes/:id',
  requireRoles('owner', 'manager'),
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const id = Number(req.params.id);
    const row = db.prepare('SELECT id FROM dishes WHERE id = ? AND store_id = ?').get(id, storeId);
    if (!row) throw new AppError('菜品不存在', 404);
    db.prepare('DELETE FROM dishes WHERE id = ?').run(id);
    res.json({ ok: true });
  }),
);

router.post(
  '/upload',
  requireRoles('owner', 'manager'),
  (req, res, next) => {
    upload.single('file')(req, res, (err: any) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          const msg = err.code === 'LIMIT_FILE_SIZE' ? '图片不能超过 5MB' : '图片上传失败';
          return res.status(400).json({ error: msg, code: 'UPLOAD_FAILED' });
        }
        return next(err);
      }
      if (!req.file) return res.status(400).json({ error: '请选择要上传的图片', code: 'NO_FILE' });
      return res.json({ url: `/uploads/${path.basename(req.file.filename)}` });
    });
  },
);

export default router;
