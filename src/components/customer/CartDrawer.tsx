import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import type { CartLine } from '../../lib/cart';
import { cartCount, cartSubtotal } from '../../lib/cart';
import { money } from '../../lib/format';
import { cn } from '../../lib/utils';
import { Button, EmptyState, Modal } from '../ui';

export function CartDrawer({
  open,
  onClose,
  lines,
  onChangeQty,
  onRemove,
  onClear,
  onCheckout,
  orderTypeLabel,
}: {
  open: boolean;
  onClose: () => void;
  lines: CartLine[];
  onChangeQty: (key: string, quantity: number) => void;
  onRemove: (key: string) => void;
  onClear: () => void;
  onCheckout: () => void;
  orderTypeLabel: string;
}) {
  const count = cartCount(lines);
  const subtotal = cartSubtotal(lines);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="已选菜品"
      subtitle={count > 0 ? `${orderTypeLabel} · 共 ${count} 份` : orderTypeLabel}
      size="md"
      footer={
        lines.length > 0 ? (
          <div className="flex w-full items-center gap-3">
            <button
              type="button"
              onClick={onClear}
              className="mr-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-ink/40 transition hover:bg-ink/[0.05] hover:text-[#A63727]"
            >
              <Trash2 size={13} /> 清空
            </button>
            <div className="text-right leading-tight">
              <div className="text-[11px] text-ink/45">小计</div>
              <div className="font-serif text-xl font-bold text-ink tabular">{money(subtotal)}</div>
            </div>
            <Button size="md" onClick={onCheckout} className="min-w-[128px]">
              去结算
            </Button>
          </div>
        ) : undefined
      }
    >
      {lines.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag size={24} />}
          title="购物车还是空的"
          description="挑几道喜欢的菜，现点现炒，稍等片刻就好。"
          action={
            <Button variant="outline" size="sm" onClick={onClose}>
              去逛逛菜单
            </Button>
          }
          className="py-8"
        />
      ) : (
        <div className="space-y-4">
          {lines.map((line) => (
            <div key={line.key} className="flex gap-3.5">
              <div className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-2xl bg-cream-deep">
                {line.image ? (
                  <img src={line.image} alt={line.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-serif text-xl text-ink/25">
                    {line.name.slice(0, 1)}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="truncate text-[15px] font-semibold text-ink">{line.name}</h4>
                    {line.specText && <p className="mt-0.5 truncate text-xs text-ink/45">{line.specText}</p>}
                    {line.note && <p className="mt-0.5 truncate text-xs text-brand-dark/80">备注：{line.note}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(line.key)}
                    className="mt-0.5 shrink-0 rounded-lg p-1.5 text-ink/30 transition hover:bg-[#FBEAE7] hover:text-[#A63727]"
                    aria-label="删除"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-semibold text-ink tabular">
                    {money(line.unitPriceCents)}
                    {line.quantity > 1 && <span className="ml-1 text-[11px] font-normal text-ink/35">× {line.quantity}</span>}
                  </span>
                  <div className="flex items-center gap-0.5 rounded-full border border-line bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => onChangeQty(line.key, line.quantity - 1)}
                      className={cn(
                        'flex h-7 w-7 items-center justify-center rounded-full transition',
                        line.quantity <= 1 ? 'text-ink/25' : 'text-ink/60 hover:bg-cream',
                      )}
                      aria-label="减少"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="w-6 text-center text-[13px] font-semibold tabular">{line.quantity}</span>
                    <button
                      type="button"
                      onClick={() => onChangeQty(line.key, line.quantity + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-dark"
                      aria-label="增加"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
