import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { Dish } from '@shared/types';
import { buildSpec, defaultOptionIds } from '../../lib/cart';
import { money } from '../../lib/format';
import { cn } from '../../lib/utils';
import { Button, Modal } from '../ui';

export interface DishAddPayload {
  dish: Dish;
  optionIds: number[];
  specText: string;
  note: string;
  quantity: number;
  unitPriceCents: number;
}

export function DishModal({
  dish,
  open,
  onClose,
  onAdd,
  cartCountForDish,
}: {
  dish: Dish | null;
  open: boolean;
  onClose: () => void;
  onAdd: (payload: DishAddPayload) => void;
  cartCountForDish?: number;
}) {
  const [optionIds, setOptionIds] = useState<number[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (dish && open) {
      setOptionIds(defaultOptionIds(dish));
      setQuantity(1);
      setNote('');
      setError('');
    }
  }, [dish, open]);

  const spec = useMemo(() => {
    if (!dish) return { unitPriceCents: 0, specText: '', valid: false };
    return buildSpec(dish, optionIds);
  }, [dish, optionIds]);

  if (!dish) return null;
  const soldOut = !dish.available;

  function toggleOption(groupId: number, optId: number, multiple: boolean, required: boolean) {
    setError('');
    setOptionIds((prev) => {
      const group = dish!.specGroups.find((g) => g.id === groupId);
      if (!group) return prev;
      const groupOptIds = group.options.map((o) => o.id);
      const picked = prev.filter((id) => groupOptIds.includes(id));
      if (multiple) {
        return picked.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId];
      }
      if (picked.includes(optId)) {
        if (required) return prev;
        return prev.filter((id) => id !== optId);
      }
      return [...prev.filter((id) => !groupOptIds.includes(id)), optId];
    });
  }

  function handleAdd() {
    if (soldOut) return;
    if (!spec.valid) {
      const missing = dish!.specGroups.find((g) => {
        const picked = g.options.filter((o) => optionIds.includes(o.id));
        return (g.required && picked.length === 0 && g.options.length > 0) || (!g.multiple && picked.length > 1);
      });
      setError(missing ? `请选择「${missing.name}」` : '请检查所选规格');
      return;
    }
    onAdd({
      dish: dish!,
      optionIds,
      specText: spec.specText,
      note: note.trim().slice(0, 80),
      quantity,
      unitPriceCents: spec.unitPriceCents,
    });
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      hideClose
      size="md"
      bodyClassName="!px-0 !py-0"
      footer={
        <div className="flex w-full items-center gap-3">
          <div className="flex-1 leading-tight">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] text-ink/45">合计</span>
              <span className="font-serif text-xl font-bold text-brand tabular">{money(spec.unitPriceCents * quantity)}</span>
            </div>
            {cartCountForDish ? (
              <span className="text-[11px] text-ink/40">购物车中已有 {cartCountForDish} 份</span>
            ) : (
              <span className="text-[11px] text-ink/40">现点现做，请耐心等待</span>
            )}
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-line bg-white p-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/60 transition hover:bg-cream disabled:opacity-30"
              disabled={quantity <= 1}
              aria-label="减少数量"
            >
              <Minus size={15} />
            </button>
            <span className="w-7 text-center text-sm font-semibold tabular">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(99, q + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white transition hover:bg-brand-dark"
              aria-label="增加数量"
            >
              <Plus size={15} />
            </button>
          </div>
          <Button size="md" onClick={handleAdd} disabled={soldOut} className="min-w-[128px]">
            {soldOut ? '已售罄' : '加入购物车'}
          </Button>
        </div>
      }
    >
      <div className="relative">
        <div className="relative h-52 w-full overflow-hidden bg-cream-deep sm:h-60">
          {dish.image ? (
            <img src={dish.image} alt={dish.name} className={cn('h-full w-full object-cover', soldOut && 'grayscale')} />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#EADCCB] to-[#D8C3AA] font-serif text-5xl text-white/80">
              {dish.name.slice(0, 1)}
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-ink/35 via-transparent to-ink/10" />
          <div className="absolute bottom-3 left-5 flex flex-wrap gap-1.5">
            {dish.tags.map((tag, i) => (
              <span
                key={tag}
                className={cn(
                  'rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur',
                  i === 0 ? 'bg-brand text-white' : 'bg-white/85 text-ink/70',
                )}
              >
                {tag}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-ink/45 text-white backdrop-blur transition hover:bg-ink/65"
            aria-label="关闭"
          >
            <X size={18} />
          </button>
          {soldOut && (
            <div className="absolute inset-0 flex items-center justify-center bg-ink/40">
              <span className="rounded-full bg-white/90 px-4 py-1.5 font-serif text-sm font-bold text-ink">今日已售罄</span>
            </div>
          )}
        </div>

        <div className="px-5 pb-5 pt-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-[22px] font-bold leading-tight text-ink">{dish.name}</h2>
              {dish.description && <p className="mt-2 text-[13px] leading-relaxed text-ink/55">{dish.description}</p>}
            </div>
            <div className="shrink-0 text-right">
              <div className="flex items-baseline justify-end gap-1">
                <span className="text-sm font-medium text-brand">¥</span>
                <span className="font-serif text-2xl font-bold text-brand tabular">{(dish.priceCents / 100).toFixed(dish.priceCents % 100 === 0 ? 0 : 2)}</span>
              </div>
              {dish.originalPriceCents && dish.originalPriceCents > dish.priceCents && (
                <div className="text-xs text-ink/35 line-through tabular">{money(dish.originalPriceCents)}</div>
              )}
              {dish.soldCount > 0 && <div className="mt-0.5 text-[11px] text-ink/35">已售 {dish.soldCount} 份</div>}
            </div>
          </div>

          {dish.specGroups.length > 0 && (
            <div className="mt-5 space-y-5">
              {dish.specGroups.map((group) => (
                <div key={group.id}>
                  <div className="mb-2.5 flex items-center gap-2">
                    <span className="text-sm font-semibold text-ink">{group.name}</span>
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[10px] font-medium',
                        group.required ? 'bg-brand/10 text-brand-dark' : 'bg-ink/[0.05] text-ink/40',
                      )}
                    >
                      {group.required ? '必选' : '可选'}
                      {group.multiple ? ' · 多选' : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {group.options.map((opt) => {
                      const active = optionIds.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleOption(group.id, opt.id, group.multiple, group.required)}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[13px] font-medium transition-all active:scale-[0.97]',
                            active
                              ? 'border-ink bg-ink text-cream shadow-sm'
                              : 'border-line bg-white text-ink/70 hover:border-ink/30',
                          )}
                        >
                          {opt.name}
                          {opt.priceDeltaCents > 0 && (
                            <span className={cn('text-xs tabular', active ? 'text-cream/70' : 'text-brand')}>
                              +{money(opt.priceDeltaCents)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5">
            <label className="mb-2 block text-sm font-semibold text-ink">
              口味备注 <span className="ml-1 text-xs font-normal text-ink/35">选填</span>
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={80}
              placeholder="例如：少盐、不要香菜、米饭晚点上"
              className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm placeholder:text-ink/30 focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10"
            />
          </div>

          {error && (
            <div className="mt-4 rounded-xl bg-[#FBEAE7] px-3.5 py-2.5 text-[13px] font-medium text-[#A63727]">{error}</div>
          )}
        </div>
      </div>
    </Modal>
  );
}
