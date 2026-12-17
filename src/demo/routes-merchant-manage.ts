import type { DemoDB } from './db';
import { DemoError, commit, nextId, nextSpecIds, randomToken } from './db';
import { RequestContext, cleanImageUrl, cleanName, parseTags, requireAuth, requireRole } from './context';
import { loadMenu, mapCoupon, mapDish, tablesWithState } from './logic';

function cleanNameOrThrow(v: unknown, max = 30): string {
  return cleanName(v, max);
}

function parseNullableStock(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > 99999) throw new DemoError('库存数量需为 0 - 99999 的整数');
  return n;
}

function normalizeSpecGroups(db: DemoDB, raw: any) {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 8) throw new DemoError('单个菜品最多配置 8 组规格');
  const ids = nextSpecIds(db);
  let gid = ids.groupId;
  let oid = ids.optionId;
  return raw.map((g: any, gi: number) => {
    const name = String(g?.name || '').trim().slice(0, 20);
    if (!name) throw new DemoError('规格分组名称不能为空');
    const optionsRaw = Array.isArray(g?.options) ? g.options : [];
    if (!optionsRaw.length) throw new DemoError(`规格组「${name}」至少需要一个选项`);
    if (optionsRaw.length > 20) throw new DemoError(`规格组「${name}」选项过多`);
    const options = optionsRaw.map((o: any, oi: number) => {
      const oname = String(o?.name || '').trim().slice(0, 20);
      if (!oname) throw new DemoError(`规格组「${name}」的选项名称不能为空`);
      const delta = Math.round(Number(o?.priceDeltaCents || 0));
      if (!Number.isFinite(delta) || delta < 0 || delta > 100000) throw new DemoError('规格加价不合法');
      return { id: oid++, name: oname, priceDeltaCents: delta, sort: oi };
    });
    return { id: gid++, name, required: !!g?.required, multiple: !!g?.multiple, sort: gi, options };
  });
}

function parseOptionalDate(v: unknown, label: string): string | null {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new DemoError(`${label}格式不正确`);
  return d.toISOString();
}

function parseOptionalInt(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0) throw new DemoError('数值不合法');
  return n;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new DemoError('图片读取失败', 400, 'UPLOAD_FAILED'));
    reader.readAsDataURL(file);
  });
}

export async function handleMerchantManageRoutes(
  ctx: RequestContext,
): Promise<{ status: number; data: any } | null> {
  const { method, pathname, body, db } = ctx;
  if (!pathname.startsWith('/api/merchant/')) return null;
  const sub = pathname.slice('/api/merchant'.length);

  if (method === 'GET' && sub === '/menu') {
    const auth = requireAuth(ctx);
    return { status: 200, data: loadMenu(db, auth.storeId, true) };
  }

  if (method === 'POST' && sub === '/upload') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const file = body as File | undefined;
    if (!file || typeof file === 'string' || !('size' in file)) throw new DemoError('请选择要上传的图片', 400, 'NO_FILE');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new DemoError('仅支持 JPG / PNG / WebP 格式的图片', 400, 'INVALID_FILE');
    }
    if (file.size > 5 * 1024 * 1024) throw new DemoError('图片不能超过 5MB', 400, 'UPLOAD_FAILED');
    const url = await fileToDataUrl(file);
    return { status: 200, data: { url } };
  }

  if (method === 'POST' && sub === '/categories') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const name = cleanNameOrThrow(body?.name, 20);
    const description = String(body?.description || '').trim().slice(0, 60);
    const sort = Number.isFinite(Number(body?.sort)) ? Math.floor(Number(body.sort)) : 0;
    const active = body?.active === undefined ? true : !!body.active;
    const category = {
      id: nextId(db.categories),
      storeId: auth.storeId,
      name,
      description,
      sort,
      active,
      dishCount: 0,
    };
    db.categories.push(category);
    commit();
    const { storeId: _s, ...rest } = category;
    return { status: 201, data: { category: rest } };
  }

  const catMatch = sub.match(/^\/categories\/(\d+)$/);
  if (catMatch && (method === 'PATCH' || method === 'DELETE')) {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const id = Number(catMatch[1]);
    const row = db.categories.find((c) => c.id === id && c.storeId === auth.storeId);
    if (!row) throw new DemoError('分类不存在', 404);
    if (method === 'PATCH') {
      if (body?.name !== undefined) row.name = cleanNameOrThrow(body.name, 20);
      if (body?.description !== undefined) row.description = String(body.description || '').trim().slice(0, 60);
      if (body?.sort !== undefined && Number.isFinite(Number(body.sort))) row.sort = Math.floor(Number(body.sort));
      if (body?.active !== undefined) row.active = !!body.active;
      commit();
      const dishCount = db.dishes.filter((d) => d.categoryId === id).length;
      const { storeId: _s, ...rest } = row;
      return { status: 200, data: { category: { ...rest, dishCount } } };
    }
    const count = db.dishes.filter((d) => d.categoryId === id).length;
    if (count > 0) throw new DemoError('该分类下还有菜品，请先移动或删除菜品', 409, 'CATEGORY_NOT_EMPTY');
    db.categories = db.categories.filter((c) => c.id !== id);
    commit();
    return { status: 200, data: { ok: true } };
  }

  if (method === 'POST' && sub === '/dishes') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const b = body || {};
    const name = cleanNameOrThrow(b.name, 30);
    const categoryId = b.categoryId ? Number(b.categoryId) : null;
    if (categoryId && !db.categories.some((c) => c.id === categoryId && c.storeId === auth.storeId)) {
      throw new DemoError('所选分类不存在');
    }
    const priceCents = Math.round(Number(b.priceCents));
    if (!Number.isFinite(priceCents) || priceCents < 0 || priceCents > 10000000) throw new DemoError('请输入正确的价格');
    const originalRaw = b.originalPriceCents;
    const originalPriceCents = originalRaw === null || originalRaw === undefined || originalRaw === '' ? null : Math.round(Number(originalRaw));
    if (originalPriceCents != null && (!Number.isFinite(originalPriceCents) || originalPriceCents < 0)) {
      throw new DemoError('划线价不合法');
    }
    const stock = parseNullableStock(b.stock);
    const status = b.status === 'off' ? 'off' : 'on';
    const tags = parseTags(b.tags);
    const sort = Number.isFinite(Number(b.sort)) ? Math.floor(Number(b.sort)) : 0;
    const image = cleanImageUrl(b.image);
    const description = String(b.description || '').trim().slice(0, 200);
    const specGroups = normalizeSpecGroups(db, b.specGroups);
    const dish = {
      id: nextId(db.dishes),
      storeId: auth.storeId,
      categoryId,
      name,
      description,
      image,
      priceCents,
      originalPriceCents,
      stock,
      soldCount: 0,
      status: status as 'on' | 'off',
      tags,
      sort,
      available: status === 'on' && (stock == null || stock > 0),
      specGroups,
    };
    db.dishes.push(dish);
    commit();
    return { status: 201, data: { dish: mapDish(dish) } };
  }

  const dishAvailMatch = sub.match(/^\/dishes\/(\d+)\/availability$/);
  if (method === 'PATCH' && dishAvailMatch) {
    const auth = requireAuth(ctx);
    const id = Number(dishAvailMatch[1]);
    const dish = db.dishes.find((d) => d.id === id && d.storeId === auth.storeId);
    if (!dish) throw new DemoError('菜品不存在', 404);
    if (body?.status !== undefined) dish.status = body.status === 'off' ? 'off' : 'on';
    if (body?.stock !== undefined) dish.stock = parseNullableStock(body.stock);
    dish.available = dish.status === 'on' && (dish.stock == null || dish.stock > 0);
    commit();
    return { status: 200, data: { dish: mapDish(dish) } };
  }

  const dishMatch = sub.match(/^\/dishes\/(\d+)$/);
  if (dishMatch && (method === 'PATCH' || method === 'DELETE')) {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const id = Number(dishMatch[1]);
    const dish = db.dishes.find((d) => d.id === id && d.storeId === auth.storeId);
    if (!dish) throw new DemoError('菜品不存在', 404);
    if (method === 'DELETE') {
      db.dishes = db.dishes.filter((d) => d.id !== id);
      commit();
      return { status: 200, data: { ok: true } };
    }
    const b = body || {};
    if (b.name !== undefined) dish.name = cleanNameOrThrow(b.name, 30);
    if (b.categoryId !== undefined) {
      const categoryId = b.categoryId ? Number(b.categoryId) : null;
      if (categoryId && !db.categories.some((c) => c.id === categoryId && c.storeId === auth.storeId)) {
        throw new DemoError('所选分类不存在');
      }
      dish.categoryId = categoryId;
    }
    if (b.priceCents !== undefined) {
      const priceCents = Math.round(Number(b.priceCents));
      if (!Number.isFinite(priceCents) || priceCents < 0 || priceCents > 10000000) throw new DemoError('请输入正确的价格');
      dish.priceCents = priceCents;
    }
    if (b.originalPriceCents !== undefined) {
      const originalPriceCents =
        b.originalPriceCents === null || b.originalPriceCents === '' ? null : Math.round(Number(b.originalPriceCents));
      if (originalPriceCents != null && (!Number.isFinite(originalPriceCents) || originalPriceCents < 0)) {
        throw new DemoError('划线价不合法');
      }
      dish.originalPriceCents = originalPriceCents;
    }
    if (b.stock !== undefined) dish.stock = parseNullableStock(b.stock);
    if (b.status !== undefined) dish.status = b.status === 'off' ? 'off' : 'on';
    if (b.tags !== undefined) dish.tags = parseTags(b.tags);
    if (b.sort !== undefined && Number.isFinite(Number(b.sort))) dish.sort = Math.floor(Number(b.sort));
    if (b.image !== undefined) dish.image = cleanImageUrl(b.image);
    if (b.description !== undefined) dish.description = String(b.description || '').trim().slice(0, 200);
    if (b.specGroups !== undefined) dish.specGroups = normalizeSpecGroups(db, b.specGroups);
    dish.available = dish.status === 'on' && (dish.stock == null || dish.stock > 0);
    commit();
    return { status: 200, data: { dish: mapDish(dish) } };
  }

  if (method === 'GET' && sub === '/tables') {
    const auth = requireAuth(ctx);
    return { status: 200, data: { tables: tablesWithState(db, auth.storeId) } };
  }

  if (method === 'POST' && sub === '/tables') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const name = String(body?.name || '').trim().slice(0, 20);
    if (!name) throw new DemoError('请输入桌台名称');
    const capacity = Math.floor(Number(body?.capacity || 4));
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 100) throw new DemoError('座位数需为 1 - 100');
    const area = String(body?.area || '').trim().slice(0, 20);
    const sort = Number.isFinite(Number(body?.sort)) ? Math.floor(Number(body.sort)) : 0;
    if (db.tables.some((t) => t.storeId === auth.storeId && t.name === name)) throw new DemoError('桌台名称已存在');
    const table = {
      id: nextId(db.tables),
      storeId: auth.storeId,
      name,
      capacity,
      area,
      qrToken: randomToken(9),
      sort,
      createdAt: new Date().toISOString(),
    };
    db.tables.push(table);
    commit();
    return {
      status: 201,
      data: {
        table: {
          id: table.id,
          name: table.name,
          capacity: table.capacity,
          area: table.area,
          qrToken: table.qrToken,
          sort: table.sort,
          state: 'idle',
          activeOrderCount: 0,
          activeTotalCents: 0,
          unpaidCents: 0,
        },
      },
    };
  }

  const tableQrMatch = sub.match(/^\/tables\/(\d+)\/qr-token$/);
  if (method === 'PATCH' && tableQrMatch) {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const id = Number(tableQrMatch[1]);
    const row = db.tables.find((t) => t.id === id && t.storeId === auth.storeId);
    if (!row) throw new DemoError('桌台不存在', 404);
    row.qrToken = randomToken(9);
    commit();
    const tables = tablesWithState(db, auth.storeId);
    return { status: 200, data: { table: tables.find((t) => t.id === id) } };
  }

  const tableMatch = sub.match(/^\/tables\/(\d+)$/);
  if (tableMatch && (method === 'PATCH' || method === 'DELETE')) {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const id = Number(tableMatch[1]);
    const row = db.tables.find((t) => t.id === id && t.storeId === auth.storeId);
    if (!row) throw new DemoError('桌台不存在', 404);
    if (method === 'DELETE') {
      const active = db.orders.filter(
        (o) =>
          o.tableId === id &&
          o.storeId === auth.storeId &&
          !['cancelled', 'pending_payment'].includes(o.status) &&
          (o.status !== 'completed' || o.paymentStatus === 'unpaid'),
      );
      if (active.length) throw new DemoError('该桌台还有进行中的订单，无法删除', 409, 'TABLE_IN_USE');
      db.tables = db.tables.filter((t) => t.id !== id);
      commit();
      return { status: 200, data: { ok: true } };
    }
    if (body?.name !== undefined) {
      const name = String(body.name || '').trim().slice(0, 20);
      if (!name) throw new DemoError('请输入桌台名称');
      if (db.tables.some((t) => t.storeId === auth.storeId && t.name === name && t.id !== id)) {
        throw new DemoError('桌台名称已存在');
      }
      row.name = name;
    }
    if (body?.capacity !== undefined) {
      const capacity = Math.floor(Number(body.capacity));
      if (!Number.isFinite(capacity) || capacity < 1 || capacity > 100) throw new DemoError('座位数需为 1 - 100');
      row.capacity = capacity;
    }
    if (body?.area !== undefined) row.area = String(body.area || '').trim().slice(0, 20);
    if (body?.sort !== undefined && Number.isFinite(Number(body.sort))) row.sort = Math.floor(Number(body.sort));
    commit();
    const tables = tablesWithState(db, auth.storeId);
    return { status: 200, data: { table: tables.find((t) => t.id === id) } };
  }

  if (sub === '/coupons' || /^\/coupons\/\d+$/.test(sub)) {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    if (method === 'GET' && sub === '/coupons') {
      const coupons = db.coupons
        .filter((c) => c.storeId === auth.storeId)
        .slice()
        .sort((a, b) => b.id - a.id)
        .map(mapCoupon);
      return { status: 200, data: { coupons } };
    }
    if (method === 'POST' && sub === '/coupons') {
      const b = body || {};
      const code = String(b.code || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{2,16}$/.test(code)) throw new DemoError('券码需为 2-16 位大写字母或数字');
      if (db.coupons.some((c) => c.storeId === auth.storeId && c.code.toUpperCase() === code)) {
        throw new DemoError('该券码已存在，请更换');
      }
      const title = String(b.title || '').trim().slice(0, 30);
      if (!title) throw new DemoError('请输入优惠券标题');
      const description = String(b.description || '').trim().slice(0, 100);
      const type = String(b.type || '');
      if (type !== 'fixed' && type !== 'rate') throw new DemoError('优惠类型不正确');
      const rawValue = Number(b.value);
      let value: number;
      if (type === 'fixed') {
        value = Math.round(rawValue);
        if (!Number.isFinite(value) || value < 1 || value > 10000000) throw new DemoError('立减金额不合法');
      } else {
        value = Math.round(rawValue * 10) / 10;
        if (!Number.isFinite(value) || value <= 0 || value >= 10) throw new DemoError('折扣需为 0.1 - 9.9 之间的数字（如 8.8 表示 8.8 折）');
      }
      const minSpendCents = Math.max(0, Math.floor(Number(b.minSpendCents) || 0));
      const maxDiscountCents = b.maxDiscountCents !== undefined ? parseOptionalInt(b.maxDiscountCents) : null;
      const total = b.total !== undefined ? parseOptionalInt(b.total) : null;
      const active = b.active === undefined ? true : !!b.active;
      const startsAt = parseOptionalDate(b.startsAt, '开始时间');
      const endsAt = parseOptionalDate(b.endsAt, '结束时间');
      if (startsAt && endsAt && new Date(startsAt) > new Date(endsAt)) throw new DemoError('结束时间必须晚于开始时间');
      const coupon = {
        id: nextId(db.coupons),
        storeId: auth.storeId,
        code,
        title,
        description,
        type: type as 'fixed' | 'rate',
        value,
        minSpendCents,
        maxDiscountCents,
        total,
        usedCount: 0,
        active,
        startsAt,
        endsAt,
        createdAt: new Date().toISOString(),
      };
      db.coupons.push(coupon);
      commit();
      return { status: 201, data: { coupon: mapCoupon(coupon) } };
    }
    const couponMatch = sub.match(/^\/coupons\/(\d+)$/);
    if (couponMatch && (method === 'PATCH' || method === 'DELETE')) {
      const id = Number(couponMatch[1]);
      const existing = db.coupons.find((c) => c.id === id && c.storeId === auth.storeId);
      if (!existing) throw new DemoError('优惠券不存在', 404);
      if (method === 'DELETE') {
        if (existing.usedCount > 0) throw new DemoError('该优惠券已有使用记录，为保留账务记录建议停用而非删除', 409, 'COUPON_IN_USE');
        db.coupons = db.coupons.filter((c) => c.id !== id);
        commit();
        return { status: 200, data: { ok: true } };
      }
      const b = body || {};
      if (b.code !== undefined) {
        const code = String(b.code || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{2,16}$/.test(code)) throw new DemoError('券码需为 2-16 位大写字母或数字');
        if (db.coupons.some((c) => c.storeId === auth.storeId && c.code.toUpperCase() === code && c.id !== id)) {
          throw new DemoError('该券码已存在，请更换');
        }
        existing.code = code;
      }
      if (b.title !== undefined) {
        const title = String(b.title || '').trim().slice(0, 30);
        if (!title) throw new DemoError('请输入优惠券标题');
        existing.title = title;
      }
      if (b.description !== undefined) existing.description = String(b.description || '').trim().slice(0, 100);
      if (b.type !== undefined) {
        if (b.type !== 'fixed' && b.type !== 'rate') throw new DemoError('优惠类型不正确');
        existing.type = b.type;
      }
      if (b.value !== undefined) {
        const rawValue = Number(b.value);
        if (existing.type === 'fixed') {
          const value = Math.round(rawValue);
          if (!Number.isFinite(value) || value < 1 || value > 10000000) throw new DemoError('立减金额不合法');
          existing.value = value;
        } else {
          const value = Math.round(rawValue * 10) / 10;
          if (!Number.isFinite(value) || value <= 0 || value >= 10) throw new DemoError('折扣需为 0.1 - 9.9 之间的数字（如 8.8 表示 8.8 折）');
          existing.value = value;
        }
      }
      if (b.minSpendCents !== undefined) existing.minSpendCents = Math.max(0, Math.floor(Number(b.minSpendCents) || 0));
      if (b.maxDiscountCents !== undefined) existing.maxDiscountCents = parseOptionalInt(b.maxDiscountCents);
      if (b.total !== undefined) existing.total = parseOptionalInt(b.total);
      if (b.active !== undefined) existing.active = !!b.active;
      if (b.startsAt !== undefined) existing.startsAt = parseOptionalDate(b.startsAt, '开始时间');
      if (b.endsAt !== undefined) existing.endsAt = parseOptionalDate(b.endsAt, '结束时间');
      if (existing.startsAt && existing.endsAt && new Date(existing.startsAt) > new Date(existing.endsAt)) {
        throw new DemoError('结束时间必须晚于开始时间');
      }
      commit();
      return { status: 200, data: { coupon: mapCoupon(existing) } };
    }
  }

  if (method === 'GET' && sub === '/store') {
    const auth = requireAuth(ctx);
    const store = db.stores.find((s) => s.id === auth.storeId);
    if (!store) throw new DemoError('门店不存在', 404);
    return { status: 200, data: { store: { ...store, isOpen: store.status === 'open' }, role: auth.role } };
  }

  if (method === 'PATCH' && sub === '/store') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const store = db.stores.find((s) => s.id === auth.storeId);
    if (!store) throw new DemoError('门店不存在', 404);
    const b = body || {};
    if (b.name !== undefined) {
      const name = String(b.name).trim().slice(0, 40);
      if (!name) throw new DemoError('门店名称不能为空');
      store.name = name;
    }
    if (b.tagline !== undefined) store.tagline = String(b.tagline || '').trim().slice(0, 60);
    if (b.description !== undefined) store.description = String(b.description || '').trim().slice(0, 400);
    if (b.phone !== undefined) store.phone = String(b.phone || '').trim().slice(0, 30);
    if (b.address !== undefined) store.address = String(b.address || '').trim().slice(0, 120);
    if (b.logo !== undefined) store.logo = cleanImageUrl(b.logo);
    if (b.cover !== undefined) store.cover = cleanImageUrl(b.cover);
    if (b.notice !== undefined) store.notice = String(b.notice || '').trim().slice(0, 200);
    if (b.openTime !== undefined) store.openTime = String(b.openTime || '').trim();
    if (b.closeTime !== undefined) store.closeTime = String(b.closeTime || '').trim();
    if (!/^\d{2}:\d{2}$/.test(store.openTime) || !/^\d{2}:\d{2}$/.test(store.closeTime)) {
      throw new DemoError('营业时间格式应为 HH:MM');
    }
    if (b.status !== undefined) store.status = b.status === 'closed' ? 'closed' : 'open';
    if (b.autoAccept !== undefined) store.autoAccept = !!b.autoAccept;
    if (b.allowPayLater !== undefined) store.allowPayLater = !!b.allowPayLater;
    if (b.packingFeeCents !== undefined) {
      const fee = Math.round(Number(b.packingFeeCents));
      if (!Number.isFinite(fee) || fee < 0 || fee > 100000) throw new DemoError('打包费不合法');
      store.packingFeeCents = fee;
    }
    if (b.receiptFooter !== undefined) store.receiptFooter = String(b.receiptFooter || '').trim().slice(0, 120);
    store.isOpen = store.status === 'open';
    commit();
    return { status: 200, data: { store: { ...store } } };
  }

  if (method === 'GET' && sub === '/staff') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const order: Record<string, number> = { owner: 0, manager: 1, cashier: 2, kitchen: 3 };
    const staff = db.memberships
      .filter((m) => m.storeId === auth.storeId)
      .map((m) => {
        const u = db.users.find((x) => x.id === m.userId);
        return u
          ? {
              id: u.id,
              username: u.username,
              displayName: u.displayName,
              role: m.role,
              active: u.active,
              createdAt: u.createdAt,
              isSelf: u.id === auth.userId,
            }
          : null;
      })
      .filter(Boolean)
      .sort((a: any, b: any) => (order[a.role] - order[b.role]) || a.id - b.id);
    return { status: 200, data: { staff, myRole: auth.role } };
  }

  if (method === 'POST' && sub === '/staff') {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const username = String(body?.username || '').trim();
    const displayName = String(body?.displayName || '').trim().slice(0, 20);
    const password = String(body?.password || '');
    const role = String(body?.role || 'cashier');
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw new DemoError('登录账号需为 3-20 位字母、数字或下划线');
    if (!displayName) throw new DemoError('请输入员工姓名');
    if (password.length < 6) throw new DemoError('初始密码至少 6 位');
    if (!['manager', 'cashier', 'kitchen'].includes(role)) throw new DemoError('不支持创建该角色');
    if (role === 'manager' && auth.role !== 'owner') throw new DemoError('只有老板可以添加店长账号', 403);
    if (db.users.some((u) => u.username === username)) throw new DemoError('该登录账号已存在', 409, 'USERNAME_TAKEN');
    const now = new Date().toISOString();
    const user = {
      id: nextId(db.users),
      username,
      password,
      displayName,
      active: true,
      createdAt: now,
    };
    db.users.push(user);
    db.memberships.push({ storeId: auth.storeId, userId: user.id, role: role as any, createdAt: now });
    commit();
    return {
      status: 201,
      data: { staff: { id: user.id, username, displayName, role, active: true, createdAt: now, isSelf: false } },
    };
  }

  const staffMatch = sub.match(/^\/staff\/(\d+)$/);
  if (method === 'PATCH' && staffMatch) {
    const auth = requireAuth(ctx);
    requireRole(auth, 'owner', 'manager');
    const targetId = Number(staffMatch[1]);
    const membership = db.memberships.find((m) => m.storeId === auth.storeId && m.userId === targetId);
    if (!membership) throw new DemoError('员工不存在', 404);
    if (targetId === auth.userId) throw new DemoError('不能在员工管理中修改自己的账号');
    if (membership.role === 'owner') throw new DemoError('不能修改老板账号', 403);
    if (auth.role !== 'owner' && membership.role === 'manager') throw new DemoError('只有老板可以管理店长账号', 403);
    const b = body || {};
    if (b.role !== undefined) {
      const newRole = String(b.role);
      if (!['manager', 'cashier', 'kitchen'].includes(newRole)) throw new DemoError('不支持的角色');
      if (newRole === 'manager' && auth.role !== 'owner') throw new DemoError('只有老板可以设置店长角色', 403);
    }
    const user = db.users.find((u) => u.id === targetId);
    if (!user) throw new DemoError('员工不存在', 404);
    if (b.displayName !== undefined) {
      const displayName = String(b.displayName || '').trim().slice(0, 20);
      if (!displayName) throw new DemoError('请输入员工姓名');
      user.displayName = displayName;
    }
    if (b.password !== undefined && b.password !== null && b.password !== '') {
      const pw = String(b.password);
      if (pw.length < 6) throw new DemoError('新密码至少 6 位');
      user.password = pw;
    }
    if (b.active !== undefined) user.active = !!b.active;
    if (b.role !== undefined) membership.role = String(b.role) as any;
    commit();
    return {
      status: 200,
      data: {
        staff: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          role: membership.role,
          active: user.active,
          createdAt: user.createdAt,
          isSelf: false,
        },
      },
    };
  }

  return null;
}
