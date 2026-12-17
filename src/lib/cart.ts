import type { Coupon, Dish } from '@shared/types';

export interface CartLine {
  key: string;
  dishId: number;
  name: string;
  image: string;
  basePriceCents: number;
  unitPriceCents: number;
  quantity: number;
  optionIds: number[];
  specText: string;
  note: string;
}

export function makeLineKey(dishId: number, optionIds: number[], note: string): string {
  const sorted = [...optionIds].sort((a, b) => a - b).join('.');
  return `${dishId}|${sorted}|${note.trim()}`;
}

export function buildSpec(dish: Dish, optionIds: number[]): { unitPriceCents: number; specText: string; valid: boolean } {
  let delta = 0;
  const names: string[] = [];
  let valid = true;
  for (const group of dish.specGroups) {
    const picked = group.options.filter((o) => optionIds.includes(o.id));
    if (group.required && picked.length === 0 && group.options.length > 0) valid = false;
    if (!group.multiple && picked.length > 1) valid = false;
    for (const o of picked) {
      delta += o.priceDeltaCents || 0;
      names.push(o.name);
    }
  }
  return { unitPriceCents: dish.priceCents + delta, specText: names.join(' / '), valid };
}

export function defaultOptionIds(dish: Dish): number[] {
  const ids: number[] = [];
  for (const group of dish.specGroups) {
    if (group.required && !group.multiple && group.options.length) {
      ids.push(group.options[0].id);
    }
  }
  return ids;
}

export function calcCouponDiscount(coupon: Coupon, subtotalCents: number): number {
  if (subtotalCents < coupon.minSpendCents) return 0;
  if (coupon.type === 'fixed') {
    return Math.min(Math.round(coupon.value), subtotalCents);
  }
  const rate = Number(coupon.value);
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 10) return 0;
  let discount = Math.round(subtotalCents * (1 - rate / 10));
  if (coupon.maxDiscountCents != null) discount = Math.min(discount, coupon.maxDiscountCents);
  return Math.min(Math.max(discount, 0), subtotalCents);
}

export function couponRuleText(coupon: Coupon): string {
  const parts: string[] = [];
  if (coupon.minSpendCents > 0) parts.push(`满 ${coupon.minSpendCents / 100} 元可用`);
  else parts.push('无门槛');
  if (coupon.type === 'rate' && coupon.maxDiscountCents != null) {
    parts.push(`最高减 ${coupon.maxDiscountCents / 100} 元`);
  }
  return parts.join(' · ');
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((s, l) => s + l.quantity, 0);
}

export function cartSubtotal(lines: CartLine[]): number {
  return lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
}
