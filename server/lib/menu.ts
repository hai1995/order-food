import type { Category, Dish, SpecGroup, SpecOption } from '../../shared/types';
import { db } from '../db';
import { mapCategory, parseTags } from './helpers';

export function loadMenu(storeId: number, includeOff = false): { categories: Category[]; dishes: Dish[] } {
  const categoryRows = db
    .prepare('SELECT * FROM categories WHERE store_id = ? AND (active = 1 OR ? = 1) ORDER BY sort ASC, id ASC')
    .all(storeId, includeOff ? 1 : 0) as any[];
  const dishRows = db
    .prepare('SELECT * FROM dishes WHERE store_id = ? AND (status = \'on\' OR ? = 1) ORDER BY sort ASC, id ASC')
    .all(storeId, includeOff ? 1 : 0) as any[];
  const groupRows = db
    .prepare(
      `SELECT g.* FROM dish_spec_groups g
       JOIN dishes d ON d.id = g.dish_id
       WHERE d.store_id = ? AND (d.status = 'on' OR ? = 1)
       ORDER BY g.sort ASC, g.id ASC`,
    )
    .all(storeId, includeOff ? 1 : 0) as any[];
  const optionRows = db
    .prepare(
      `SELECT o.* FROM dish_spec_options o
       JOIN dish_spec_groups g ON g.id = o.group_id
       JOIN dishes d ON d.id = g.dish_id
       WHERE d.store_id = ? AND (d.status = 'on' OR ? = 1)
       ORDER BY o.sort ASC, o.id ASC`,
    )
    .all(storeId, includeOff ? 1 : 0) as any[];

  const optionsByGroup = new Map<number, SpecOption[]>();
  for (const row of optionRows) {
    const list = optionsByGroup.get(row.group_id) || [];
    list.push({
      id: row.id,
      name: row.name,
      priceDeltaCents: row.price_delta_cents || 0,
      sort: row.sort || 0,
    });
    optionsByGroup.set(row.group_id, list);
  }

  const groupsByDish = new Map<number, SpecGroup[]>();
  for (const row of groupRows) {
    const list = groupsByDish.get(row.dish_id) || [];
    list.push({
      id: row.id,
      name: row.name,
      required: !!row.required,
      multiple: !!row.multiple,
      sort: row.sort || 0,
      options: optionsByGroup.get(row.id) || [],
    });
    groupsByDish.set(row.dish_id, list);
  }

  const dishes: Dish[] = dishRows.map((row) => ({
    id: row.id,
    categoryId: row.category_id ?? null,
    name: row.name,
    description: row.description || '',
    image: row.image || '',
    priceCents: row.price_cents,
    originalPriceCents: row.original_price_cents ?? null,
    stock: row.stock ?? null,
    soldCount: row.sold_count || 0,
    status: row.status === 'off' ? 'off' : 'on',
    tags: parseTags(row.tags),
    sort: row.sort || 0,
    available: row.status === 'on' && (row.stock == null || row.stock > 0),
    specGroups: groupsByDish.get(row.id) || [],
  }));

  const countByCategory = new Map<number, number>();
  for (const d of dishes) {
    if (d.categoryId != null) countByCategory.set(d.categoryId, (countByCategory.get(d.categoryId) || 0) + 1);
  }

  const categories = categoryRows.map((row) => ({
    ...mapCategory(row),
    dishCount: countByCategory.get(row.id) || 0,
  }));

  return { categories, dishes };
}
