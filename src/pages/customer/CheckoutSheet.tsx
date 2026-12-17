import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import type { Coupon, Order, PublicStore } from '@shared/types';
import { api } from '../../lib/api';
import { calcCouponDiscount, couponRuleText, cartSubtotal, type CartLine } from '../../lib/cart';
import { money } from '../../lib/format';
import { cn, sleep } from '../../lib/utils';
import { Button, Modal } from '../../components/ui';
import { useToast } from '../../lib/toast';

type PayChoice = 'wechat' | 'alipay' | 'pay_later';

const PAY_OPTIONS: { value: PayChoice; label: string; desc: string; mark: string; markCls: string }[] = [
  { value: 'wechat', label: '微信支付', desc: '在线支付后后厨立即接单', mark: '微', markCls: 'bg-[#1FA35A]' },
  { value: 'alipay', label: '支付宝', desc: '在线支付后后厨立即接单', mark: '支', markCls: 'bg-[#1677FF]' },
];

export function CheckoutSheet({
  store,
  table,
  tableToken,
  lines,
  coupons,
  orderType,
  onClose,
  onOrderCreated,
  onDone,
}: {
  store: PublicStore;
  table: { id: number; name: string; capacity: number; area: string } | null;
  tableToken?: string;
  lines: CartLine[];
  coupons: Coupon[];
  orderType: 'dine_in' | 'takeaway';
  onClose: () => void;
  onOrderCreated: (order: Order) => void;
  onDone: (order: Order) => void;
}) {
  const toast = useToast();
  const [dinnerCount, setDinnerCount] = useState(2);
  const [customerName, setCustomerName] = useState('');
  const [note, setNote] = useState('');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [manualCoupon, setManualCoupon] = useState<Coupon | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [applyingCode, setApplyingCode] = useState(false);
  const [payChoice, setPayChoice] = useState<PayChoice>('wechat');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paySuccess, setPaySuccess] = useState(false);
  const [payError, setPayError] = useState('');

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const subtotalCents = cartSubtotal(lines);
  const packingFeeCents = orderType === 'takeaway' ? store.packingFeeCents : 0;

  const activeCoupon = useMemo(() => {
    if (!selectedCode) return null;
    if (manualCoupon && manualCoupon.code === selectedCode) return manualCoupon;
    return coupons.find((c) => c.code === selectedCode) || null;
  }, [selectedCode, manualCoupon, coupons]);

  const discountCents = activeCoupon ? calcCouponDiscount(activeCoupon, subtotalCents) : 0;
  const totalCents = Math.max(0, subtotalCents - discountCents + packingFeeCents);

  const payOptions = useMemo(() => {
    const opts = [...PAY_OPTIONS];
    if (orderType === 'dine_in' && store.allowPayLater) {
      opts.push({
        value: 'pay_later',
        label: '餐后付款',
        desc: '用餐结束后到收银台结账，支持现金或扫码',
        mark: '后',
        markCls: 'bg-[#B98532]',
      });
    }
    return opts;
  }, [orderType, store.allowPayLater]);

  function selectCoupon(code: string | null) {
    setSelectedCode(code);
    if (!code) setManualCoupon(null);
  }

  async function applyCode() {
    const code = codeInput.trim().toUpperCase();
    if (!code) {
      toast.error('请输入优惠码');
      return;
    }
    setApplyingCode(true);
    try {
      const res = await api<{ coupon: Coupon; discountCents: number }>('/api/public/coupons/validate', {
        method: 'POST',
        body: { storeId: store.id, tableToken, code, subtotalCents },
      });
      setSelectedCode(res.coupon.code);
      setManualCoupon(res.coupon);
      setCodeInput('');
      toast.success(`已使用「${res.coupon.title}」，优惠 ${money(res.discountCents)}`);
    } catch (err: any) {
      toast.error(err?.message || '优惠码不可用');
    } finally {
      setApplyingCode(false);
    }
  }

  async function submitOrder() {
    if (submitting || !lines.length) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api<{ order: Order }>('/api/public/orders', {
        method: 'POST',
        body: {
          storeId: store.id,
          tableToken,
          orderType,
          items: lines.map((l) => ({
            dishId: l.dishId,
            quantity: l.quantity,
            optionIds: l.optionIds,
            note: l.note,
          })),
          couponCode: selectedCode || undefined,
          note,
          customerName: orderType === 'takeaway' ? customerName : '',
          dinnerCount: orderType === 'dine_in' ? dinnerCount : null,
          paymentMethod: payChoice,
        },
      });
      const order = res.order;
      setCreatedOrder(order);
      onOrderCreated(order);
      if (payChoice === 'pay_later') {
        onDone(order);
        return;
      }
      setPayError('');
      setPaySuccess(false);
      setPaying(false);
      setPayOpen(true);
    } catch (err: any) {
      setError(err?.message || '下单失败，请稍后重试');
      if (err?.code === 'COUPON_NOT_FOUND' || err?.code === 'OUT_OF_STOCK' || err?.status === 400) {
        // 提示已通过错误条展示，保留在当前页方便调整
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmPay() {
    if (!createdOrder || paying || paySuccess) return;
    if (payChoice !== 'wechat' && payChoice !== 'alipay') return;
    setPaying(true);
    setPayError('');
    try {
      await sleep(650);
      const res = await api<{ order: Order }>(`/api/public/orders/${createdOrder.orderNo}/pay`, {
        method: 'POST',
        body: { token: createdOrder.accessToken, method: payChoice },
      });
      setPaySuccess(true);
      setPaying(false);
      window.setTimeout(() => onDone(res.order), 850);
    } catch (err: any) {
      setPayError(err?.message || '支付失败，请重试');
      setPaying(false);
    }
  }

  function postponePay() {
    if (!createdOrder || paying || paySuccess) return;
    setPayOpen(false);
    onDone(createdOrder);
  }

  const payInfo = payOptions.find((p) => p.value === payChoice) || PAY_OPTIONS[0];

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-cream animate-sheet-up">
      <header className="flex shrink-0 items-center justify-between border-b border-line/70 bg-cream/95 px-4 py-3 backdrop-blur sm:px-6">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-sm text-ink/65 transition hover:bg-ink/[0.05] hover:text-ink"
        >
          <ArrowLeft size={18} /> 返回菜单
        </button>
        <h1 className="font-serif text-[17px] font-bold text-ink">确认订单</h1>
        <span className="w-[76px] text-right text-xs text-ink/40">{orderType === 'dine_in' ? (table ? `${table.name} 桌` : '堂食') : '到店自取'}</span>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-4 px-4 py-4 sm:px-6 sm:py-6">
          {/* 就餐方式 */}
          <section className="rounded-2xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03]">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                {orderType === 'dine_in' ? <Utensils size={20} /> : <ShoppingBag size={20} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-[15px] font-semibold text-ink">
                    {orderType === 'dine_in' ? '堂食' : '到店自取'}
                  </h2>
                  {orderType === 'dine_in' && table && (
                    <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-cream">{table.name} 桌</span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-ink/45">
                  {orderType === 'dine_in'
                    ? `${table?.area || '大厅'} · 下单后厨师现做，服务员为您上菜`
                    : '下单后到店前台报取餐号取餐' + (packingFeeCents > 0 ? ` · 打包费 ${money(packingFeeCents)}` : '')}
                </p>
              </div>
              {orderType === 'dine_in' ? (
                <div className="flex items-center gap-1 rounded-xl border border-line bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setDinnerCount((n) => Math.max(1, n - 1))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-ink/55 transition hover:bg-cream"
                    aria-label="减少人数"
                  >
                    <Minus size={13} />
                  </button>
                  <span className="flex items-center gap-1 px-0.5 text-[13px] font-semibold tabular">
                    <Users size={13} className="text-ink/40" />
                    {dinnerCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDinnerCount((n) => Math.min(30, n + 1))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-ink/55 transition hover:bg-cream"
                    aria-label="增加人数"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              ) : null}
            </div>
            {orderType === 'takeaway' && (
              <div className="mt-3 border-t border-dashed border-line pt-3">
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  maxLength={20}
                  placeholder="取餐称呼（选填），例如：王女士"
                  className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm placeholder:text-ink/30 focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10"
                />
              </div>
            )}
          </section>

          {/* 菜品清单 */}
          <section className="rounded-2xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-base font-bold text-ink">已选菜品</h2>
              <span className="text-xs text-ink/40">共 {lines.reduce((s, l) => s + l.quantity, 0)} 份</span>
            </div>
            <div className="space-y-3.5">
              {lines.map((line) => (
                <div key={line.key} className="flex items-center gap-3">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-cream-deep">
                    {line.image ? (
                      <img src={line.image} alt={line.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-serif text-lg text-ink/25">
                        {line.name.slice(0, 1)}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold text-ink">{line.name}</h3>
                      <span className="shrink-0 text-sm font-semibold text-ink tabular">{money(line.unitPriceCents * line.quantity)}</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-ink/45">
                        {line.specText || '标准份'}
                        {line.note ? ` · 备注：${line.note}` : ''}
                      </p>
                      <span className="shrink-0 text-xs text-ink/40 tabular">× {line.quantity}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 优惠券 */}
          <section className="rounded-2xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 font-serif text-base font-bold text-ink">
                <Tag size={16} className="text-brand" /> 优惠券
              </h2>
              {activeCoupon && (
                <button
                  type="button"
                  onClick={() => selectCoupon(null)}
                  className="text-xs text-ink/45 underline decoration-dotted underline-offset-2 transition hover:text-brand"
                >
                  不使用优惠
                </button>
              )}
            </div>

            {coupons.length > 0 ? (
              <div className="space-y-2.5">
                {coupons.map((coupon) => {
                  const selected = selectedCode === coupon.code;
                  const eligible = subtotalCents >= coupon.minSpendCents;
                  const gap = coupon.minSpendCents - subtotalCents;
                  return (
                    <button
                      key={coupon.id}
                      type="button"
                      disabled={!eligible}
                      onClick={() => selectCoupon(selected ? null : coupon.code)}
                      className={cn(
                        'flex w-full items-stretch overflow-hidden rounded-xl border text-left transition-all',
                        selected
                          ? 'border-brand bg-brand/[0.045] shadow-sm shadow-brand/10'
                          : 'border-line bg-white hover:border-ink/25',
                        !eligible && 'cursor-not-allowed opacity-55',
                      )}
                    >
                      <div
                        className={cn(
                          'flex w-[88px] shrink-0 flex-col items-center justify-center border-r border-dashed px-2 py-3',
                          selected ? 'border-brand/30 bg-brand text-white' : 'border-line bg-cream/70 text-brand-dark',
                        )}
                      >
                        {coupon.type === 'fixed' ? (
                          <>
                            <span className="font-serif text-[22px] font-bold leading-none tabular">
                              <span className="text-xs font-medium">¥</span>
                              {Number((coupon.value / 100).toFixed(1))}
                            </span>
                            <span className="mt-1 text-[10px] opacity-80">{coupon.minSpendCents > 0 ? `满${coupon.minSpendCents / 100}可用` : '无门槛'}</span>
                          </>
                        ) : (
                          <>
                            <span className="font-serif text-[22px] font-bold leading-none tabular">
                              {Number(coupon.value.toFixed(1))}
                              <span className="text-xs font-medium">折</span>
                            </span>
                            <span className="mt-1 text-[10px] opacity-80">{coupon.minSpendCents > 0 ? `满${coupon.minSpendCents / 100}可用` : '无门槛'}</span>
                          </>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 px-3 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="truncate text-[13px] font-semibold text-ink">{coupon.title}</h3>
                          {selected ? (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-white">
                              <Check size={12} strokeWidth={3} />
                            </span>
                          ) : (
                            <span className="h-5 w-5 shrink-0 rounded-full border border-line" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-ink/45">{couponRuleText(coupon)}</p>
                        {!eligible ? (
                          <p className="mt-1 text-[11px] font-medium text-brand-dark">再点 {money(gap)} 可用</p>
                        ) : selected ? (
                          <p className="mt-1 text-[11px] font-medium text-jade">本单可减 {money(calcCouponDiscount(coupon, subtotalCents))}</p>
                        ) : (
                          <p className="mt-1 text-[11px] text-ink/35">点击选用 · 券码 {coupon.code}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl bg-cream/70 px-3 py-3 text-xs text-ink/45">本店暂无可用优惠券，输入优惠码试试看。</p>
            )}

            <div className="mt-3 flex gap-2">
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                maxLength={16}
                placeholder="输入优惠码"
                className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm uppercase tracking-wide placeholder:normal-case placeholder:tracking-normal placeholder:text-ink/30 focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10"
              />
              <Button variant="outline" size="md" onClick={applyCode} loading={applyingCode} className="px-4">
                使用
              </Button>
            </div>
            {activeCoupon && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-jade">
                <Sparkles size={13} /> 已选用「{activeCoupon.title}」，本单优惠 {money(discountCents)}
              </p>
            )}
          </section>

          {/* 备注 */}
          <section className="rounded-2xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03]">
            <h2 className="mb-2.5 font-serif text-base font-bold text-ink">
              订单备注 <span className="ml-1 text-xs font-normal text-ink/35">选填</span>
            </h2>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              rows={2}
              placeholder="忌口、餐具需求、上菜顺序等，例如：不吃香菜，需要两份餐具"
              className="w-full resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm leading-relaxed placeholder:text-ink/30 focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10"
            />
            <div className="mt-1 text-right text-[11px] text-ink/30">{note.length}/200</div>
          </section>

          {/* 支付方式 */}
          <section className="rounded-2xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03]">
            <h2 className="mb-3 font-serif text-base font-bold text-ink">支付方式</h2>
            <div className="space-y-2.5">
              {payOptions.map((opt) => {
                const active = payChoice === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPayChoice(opt.value)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all',
                      active ? 'border-brand bg-brand/[0.045] shadow-sm shadow-brand/10' : 'border-line bg-white hover:border-ink/25',
                    )}
                  >
                    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white', opt.markCls)}>
                      {opt.mark}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink">{opt.label}</span>
                      <span className="mt-0.5 block text-[11px] text-ink/45">{opt.desc}</span>
                    </span>
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition',
                        active ? 'border-brand bg-brand text-white' : 'border-line bg-white',
                      )}
                    >
                      {active && <Check size={12} strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 金额明细 */}
          <section className="rounded-2xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03]">
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between text-ink/60">
                <span>商品小计</span>
                <span className="tabular text-ink">{money(subtotalCents)}</span>
              </div>
              {discountCents > 0 && (
                <div className="flex items-center justify-between text-brand-dark">
                  <span>优惠券{activeCoupon ? ` · ${activeCoupon.title}` : ''}</span>
                  <span className="tabular">-{money(discountCents)}</span>
                </div>
              )}
              {packingFeeCents > 0 && (
                <div className="flex items-center justify-between text-ink/60">
                  <span>打包费</span>
                  <span className="tabular text-ink">+{money(packingFeeCents)}</span>
                </div>
              )}
              <div className="border-t border-dashed border-line pt-3">
                <div className="flex items-end justify-between">
                  <span className="text-sm font-medium text-ink">应付金额</span>
                  <div className="text-right">
                    <span className="font-serif text-2xl font-bold text-brand tabular">{money(totalCents)}</span>
                    {discountCents > 0 && (
                      <p className="text-[11px] text-jade">已为您省下 {money(discountCents)}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {error && (
            <div className="rounded-xl border border-[#F0CCC7] bg-[#FBEAE7] px-4 py-3 text-sm font-medium text-[#A63727]">
              {error}
            </div>
          )}

          <p className="flex items-center justify-center gap-1.5 pb-3 text-[11px] text-ink/35">
            <ShieldCheck size={13} /> 下单即表示同意餐厅按订单内容备餐，食材现做请耐心等待
          </p>
        </div>
      </div>

      {/* 底部提交栏 */}
      <div className="shrink-0 border-t border-line/70 bg-paper/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex items-baseline gap-1.5">
              <span className="text-xs text-ink/45">合计</span>
              <span className="font-serif text-[23px] font-bold text-ink tabular">{money(totalCents)}</span>
            </div>
            {discountCents > 0 && <span className="text-[11px] text-jade">已优惠 {money(discountCents)}</span>}
          </div>
          <Button size="lg" onClick={submitOrder} loading={submitting} disabled={!lines.length} className="min-w-[150px]">
            {payChoice === 'pay_later' ? '提交订单' : '去支付'}
            {!submitting && <ChevronRight size={17} />}
          </Button>
        </div>
      </div>

      {/* 支付弹层 */}
      <Modal
        open={payOpen}
        onClose={postponePay}
        size="sm"
        hideClose={paying || paySuccess}
        title={paySuccess ? undefined : '确认支付'}
        footer={
          paySuccess ? undefined : (
            <div className="flex w-full flex-col gap-2">
              <Button size="lg" onClick={confirmPay} loading={paying} className="w-full">
                {paying ? '支付处理中…' : `确认支付 ${money(createdOrder?.totalCents || 0)}`}
              </Button>
              <Button variant="ghost" size="sm" onClick={postponePay} disabled={paying} className="w-full">
                暂不支付，稍后处理
              </Button>
            </div>
          )
        }
      >
        {paySuccess ? (
          <div className="flex flex-col items-center py-7 text-center">
            <span className="animate-check flex h-16 w-16 items-center justify-center rounded-full bg-jade text-white">
              <Check size={32} strokeWidth={2.5} />
            </span>
            <h3 className="mt-4 font-serif text-xl font-bold text-ink">支付成功</h3>
            <p className="mt-1 text-sm text-ink/50">订单已发送至后厨，正在为您跳转…</p>
            <p className="mt-3 font-serif text-2xl font-bold text-ink tabular">{money(createdOrder?.totalCents || 0)}</p>
          </div>
        ) : (
          <div>
            <div className="flex flex-col items-center pb-4 pt-1 text-center">
              <span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl text-lg font-bold text-white', payInfo.markCls)}>
                {payInfo.mark}
              </span>
              <p className="mt-3 text-xs text-ink/45">{payInfo.label}</p>
              <p className="mt-1 font-serif text-[34px] font-bold leading-none text-ink tabular">
                {money(createdOrder?.totalCents || 0)}
              </p>
              {createdOrder && (
                <p className="mt-2 text-xs text-ink/40">
                  订单号 {createdOrder.orderNo} · {store.name}
                </p>
              )}
            </div>
            <div className="rounded-2xl border border-dashed border-line bg-cream/60 px-4 py-3 text-center">
              <p className="text-xs font-medium text-ink/65">演示支付环境</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink/40">
                点击确认即模拟支付成功，不会产生真实扣款。正式上线可在服务端接入微信支付 / 支付宝官方接口。
              </p>
            </div>
            {payError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#FBEAE7] px-3.5 py-2.5 text-xs font-medium text-[#A63727]">
                <X size={15} className="mt-0.5 shrink-0" /> {payError}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
