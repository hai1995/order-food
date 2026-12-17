import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Banknote,
  Check,
  CheckCheck,
  ChefHat,
  Clock,
  CreditCard,
  Printer,
  QrCode,
  ReceiptText,
  RefreshCw,
  Smartphone,
  Store,
  Users,
} from 'lucide-react';
import type { Order } from '@shared/types';
import { api } from '../../lib/api';
import { formatDateTime, formatTime, money } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { useAuth } from '../../lib/auth';
import { printReceipt } from '../../lib/printReceipt';
import { Badge, Button, Modal, OrderStatusBadge, PaymentBadge, Spinner } from '../ui';

const PAY_METHODS = [
  { value: 'wechat', label: '微信', icon: QrCode, cls: 'bg-[#1FA35A]' },
  { value: 'alipay', label: '支付宝', icon: Smartphone, cls: 'bg-[#1677FF]' },
  { value: 'cash', label: '现金', icon: Banknote, cls: 'bg-[#B98532]' },
  { value: 'card', label: '银行卡', icon: CreditCard, cls: 'bg-ink' },
] as const;

export function OrderDetailModal({
  orderId,
  open,
  onClose,
  onChanged,
}: {
  orderId: number | null;
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const toast = useToast();
  const { activeStoreId, role } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState('');
  const [payMethod, setPayMethod] = useState<string>('wechat');
  const [cancelMode, setCancelMode] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    if (!orderId || !activeStoreId) return;
    setLoading(true);
    try {
      const res = await api<{ order: Order }>(`/api/merchant/orders/${orderId}`, { storeId: activeStoreId });
      setOrder(res.order);
    } catch (err: any) {
      toast.error(err?.message || '订单加载失败');
    } finally {
      setLoading(false);
    }
  }, [orderId, activeStoreId, toast]);

  useEffect(() => {
    if (open && orderId) {
      setOrder(null);
      setCancelMode(false);
      setCancelReason('');
      setPayMethod('wechat');
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orderId]);

  async function transition(status: string, reason?: string) {
    if (!order || !activeStoreId) return;
    setActing(status);
    try {
      const res = await api<{ order: Order }>(`/api/merchant/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status, reason },
        storeId: activeStoreId,
      });
      setOrder(res.order);
      setCancelMode(false);
      toast.success(
        status === 'preparing'
          ? '已接单，后厨开始制作'
          : status === 'ready'
            ? order.orderType === 'takeaway'
              ? '已出餐，等待顾客取餐'
              : '已出餐，请尽快上菜'
            : status === 'completed'
              ? '订单已完成'
              : '订单已取消',
      );
      onChanged?.();
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setActing('');
    }
  }

  async function collect() {
    if (!order || !activeStoreId) return;
    setActing('pay');
    try {
      const res = await api<{ order: Order }>(`/api/merchant/orders/${order.id}/pay`, {
        method: 'POST',
        body: { method: payMethod },
        storeId: activeStoreId,
      });
      setOrder(res.order);
      toast.success(`已收款 ${money(order.totalCents)}`);
      onChanged?.();
    } catch (err: any) {
      toast.error(err?.message || '收款失败');
    } finally {
      setActing('');
    }
  }

  async function handlePrint() {
    if (!order || !activeStoreId) return;
    try {
      await printReceipt(order, activeStoreId);
    } catch (err: any) {
      toast.error(err?.message || '打印失败');
    }
  }

  const canOperate = role !== 'kitchen';
  const unpaid = order && order.paymentStatus === 'unpaid' && !['cancelled', 'pending_payment'].includes(order.status);
  const canCancel = order && ['pending', 'preparing', 'ready', 'pending_payment'].includes(order.status) && canOperate;

  const timeline = order
    ? [
        { label: '下单', at: order.createdAt, done: true },
        { label: '接单', at: order.acceptedAt, done: !!order.acceptedAt },
        { label: '出餐', at: order.readyAt, done: !!order.readyAt },
        { label: '完成', at: order.completedAt, done: !!order.completedAt },
      ].filter((t) => t.done || !order.cancelledAt)
    : [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={
        order ? (
          <span className="flex items-center gap-2">
            <ReceiptText size={18} className="text-brand" />
            <span className="font-mono text-base tracking-wide">{order.orderNo}</span>
          </span>
        ) : (
          '订单详情'
        )
      }
      subtitle={
        order
          ? `${order.orderType === 'dine_in' ? `堂食 · ${order.tableName} 桌` : '到店自取'} · ${formatDateTime(order.createdAt)} · ${order.source === 'cashier' ? '收银开单' : '顾客自助'}`
          : undefined
      }
      footer={
        order ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handlePrint}>
                <Printer size={14} /> 打印小票
              </Button>
              {canCancel && !cancelMode && (
                <Button variant="ghost" size="sm" onClick={() => setCancelMode(true)} className="text-[#A63727] hover:bg-[#FBEAE7]">
                  <Ban size={14} /> 取消订单
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              {cancelMode ? (
                <>
                  <Button variant="outline" size="sm" onClick={() => setCancelMode(false)}>
                    返回
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={acting === 'cancelled'}
                    onClick={() => transition('cancelled', cancelReason || '商家取消订单')}
                  >
                    确认取消
                  </Button>
                </>
              ) : order.status === 'pending' && canOperate ? (
                <Button size="sm" loading={acting === 'preparing'} onClick={() => transition('preparing')}>
                  <ChefHat size={15} /> 接单制作
                </Button>
              ) : order.status === 'preparing' && canOperate ? (
                <Button size="sm" variant="jade" loading={acting === 'ready'} onClick={() => transition('ready')}>
                  <CheckCheck size={15} /> 出餐完成
                </Button>
              ) : order.status === 'ready' && canOperate ? (
                <Button size="sm" loading={acting === 'completed'} onClick={() => transition('completed')}>
                  <Check size={15} /> {order.orderType === 'takeaway' ? '已取餐完成' : '已上菜完成'}
                </Button>
              ) : null}
            </div>
          </div>
        ) : undefined
      }
    >
      {loading && !order ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size={24} />
        </div>
      ) : !order ? (
        <div className="py-12 text-center text-sm text-ink/45">订单信息不存在</div>
      ) : (
        <div className="space-y-4">
          {/* 状态条 */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-cream/50 px-4 py-3">
            <OrderStatusBadge status={order.status} />
            <PaymentBadge status={order.paymentStatus} method={order.paymentMethod} />
            {order.orderType === 'dine_in' && order.dinnerCount ? (
              <Badge tone="gray">
                <Users size={12} /> {order.dinnerCount} 位
              </Badge>
            ) : null}
            {order.customerName && <Badge tone="gray">顾客：{order.customerName}</Badge>}
            <button
              type="button"
              onClick={load}
              className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-ink/45 transition hover:bg-ink/[0.05] hover:text-ink"
            >
              <RefreshCw size={13} className={cn(loading && 'animate-spin')} /> 刷新
            </button>
          </div>

          {order.cancelledAt && (
            <div className="rounded-xl border border-[#F0CCC7] bg-[#FBEAE7] px-4 py-3 text-sm text-[#A63727]">
              订单已于 {formatDateTime(order.cancelledAt)} 取消{order.cancelReason ? `：${order.cancelReason}` : ''}
            </div>
          )}

          {cancelMode && (
            <div className="rounded-2xl border border-[#F0CCC7] bg-[#FBEAE7]/60 p-3.5">
              <label className="mb-2 block text-[13px] font-medium text-[#A63727]">取消原因（选填）</label>
              <input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="例如：菜品售罄、顾客临时取消"
                maxLength={80}
                className="w-full rounded-xl border border-[#F0CCC7] bg-white px-3 py-2 text-sm focus:border-[#B23A2A] focus:outline-none"
              />
              {order.paymentStatus === 'paid' && (
                <p className="mt-2 text-xs text-[#A63727]">该订单已收款，取消后将自动生成退款记录。</p>
              )}
            </div>
          )}

          {/* 菜品 */}
          <section>
            <h4 className="mb-2.5 font-serif text-[15px] font-bold text-ink">
              菜品明细 <span className="ml-1 text-xs font-normal text-ink/40">共 {order.items.reduce((s, i) => s + i.quantity, 0)} 份</span>
            </h4>
            <div className="overflow-hidden rounded-2xl border border-line bg-white">
              {order.items.map((item, idx) => (
                <div key={item.id} className={cn('flex items-start gap-3 px-3.5 py-3', idx > 0 && 'border-t border-line/70')}>
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-cream-deep">
                    {item.image ? (
                      <img src={item.image} alt={item.dishName} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-serif text-sm text-ink/25">{item.dishName.slice(0, 1)}</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{item.dishName}</span>
                      <span className="shrink-0 text-sm font-semibold tabular text-ink">{money(item.subtotalCents)}</span>
                    </div>
                    {(item.specText || item.note) && (
                      <p className="mt-0.5 text-xs text-ink/45">
                        {item.specText}
                        {item.specText && item.note ? ' · ' : ''}
                        {item.note && <span className="text-brand-dark/80">备注：{item.note}</span>}
                      </p>
                    )}
                    <p className="mt-0.5 text-[11px] text-ink/35 tabular">
                      {money(item.unitPriceCents)} × {item.quantity}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            {order.note && (
              <div className="mt-2.5 rounded-xl border border-dashed border-brand/30 bg-brand/[0.04] px-3.5 py-2.5 text-[13px] text-brand-dark">
                <span className="font-semibold">整单备注：</span>
                {order.note}
              </div>
            )}
          </section>

          {/* 金额 */}
          <section className="rounded-2xl border border-line bg-cream/40 px-4 py-3 text-[13px]">
            <div className="flex justify-between py-1 text-ink/55">
              <span>商品小计</span>
              <span className="tabular text-ink/80">{money(order.subtotalCents)}</span>
            </div>
            {order.discountCents > 0 && (
              <div className="flex justify-between py-1 text-brand-dark">
                <span>优惠券{order.couponTitle ? ` · ${order.couponTitle}` : ''}</span>
                <span className="tabular">-{money(order.discountCents)}</span>
              </div>
            )}
            {order.packingFeeCents > 0 && (
              <div className="flex justify-between py-1 text-ink/55">
                <span>打包费</span>
                <span className="tabular text-ink/80">+{money(order.packingFeeCents)}</span>
              </div>
            )}
            <div className="mt-1 flex items-baseline justify-between border-t border-dashed border-line pt-2">
              <span className="font-medium text-ink">应收合计</span>
              <span className="font-serif text-xl font-bold text-brand tabular">{money(order.totalCents)}</span>
            </div>
          </section>

          {/* 收款 */}
          {unpaid && canOperate && (
            <section className="rounded-2xl border border-[#EFDFB7] bg-[#FBF7EC] p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Clock size={15} className="text-[#94631A]" /> 本单待收款 {money(order.totalCents)}
                </h4>
                <span className="text-[11px] text-ink/45">选择收款方式</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {PAY_METHODS.map((m) => {
                  const Icon = m.icon;
                  const active = payMethod === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setPayMethod(m.value)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[13px] font-medium transition',
                        active ? 'border-ink bg-ink text-cream' : 'border-line bg-white text-ink/65 hover:border-ink/30',
                      )}
                    >
                      <Icon size={15} /> {m.label}
                    </button>
                  );
                })}
                <Button size="sm" className="ml-auto" loading={acting === 'pay'} onClick={collect}>
                  确认收款 {money(order.totalCents)}
                </Button>
              </div>
            </section>
          )}

          {/* 支付记录 */}
          {order.payments && order.payments.length > 0 && (
            <section>
              <h4 className="mb-2 font-serif text-[15px] font-bold text-ink">收退款记录</h4>
              <div className="space-y-1.5">
                {order.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className={cn('flex h-6 w-6 items-center justify-center rounded-md text-white', p.type === 'refund' ? 'bg-[#B23A2A]' : 'bg-jade')}>
                        {p.type === 'refund' ? <Ban size={12} /> : <Check size={13} />}
                      </span>
                      <div>
                        <p className="font-medium text-ink">
                          {p.type === 'refund' ? '退款' : '收款'} · {p.method === 'cash' ? '现金' : p.method === 'card' ? '银行卡' : p.method === 'wechat' ? '微信' : p.method === 'alipay' ? '支付宝' : p.method}
                        </p>
                        <p className="text-ink/40">
                          {formatDateTime(p.createdAt)} · {p.transactionNo}
                          {p.operatorName ? ` · ${p.operatorName}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className={cn('font-semibold tabular', p.type === 'refund' ? 'text-[#A63727]' : 'text-ink')}>{money(p.amountCents)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 时间线 */}
          <section className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-ink/45">
            <span className="inline-flex items-center gap-1">
              <Store size={12} /> 下单 {formatTime(order.createdAt)}
            </span>
            {order.acceptedAt && (
              <span className="inline-flex items-center gap-1">
                <ChefHat size={12} /> 接单 {formatTime(order.acceptedAt)}
              </span>
            )}
            {order.readyAt && (
              <span className="inline-flex items-center gap-1">
                <CheckCheck size={12} /> 出餐 {formatTime(order.readyAt)}
              </span>
            )}
            {order.completedAt && (
              <span className="inline-flex items-center gap-1">
                <Check size={12} /> 完成 {formatTime(order.completedAt)}
              </span>
            )}
            {order.paidAt && (
              <span className="inline-flex items-center gap-1">
                <Banknote size={12} /> 收款 {formatTime(order.paidAt)}
              </span>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}
