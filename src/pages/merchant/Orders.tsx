import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  CheckCheck,
  ChevronRight,
  ChefHat,
  Clock,
  Printer,
  RefreshCw,
  Search,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Order, OrderStatus } from '@shared/types';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatTime, money, relativeTime } from '../../lib/format';
import { printReceipt } from '../../lib/printReceipt';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Button, EmptyState, OrderStatusBadge, PageLoader, PaymentBadge, Spinner } from '../../components/ui';
import { OrderDetailModal } from '../../components/merchant/OrderDetailModal';

type RangeKey = 'today' | '7d' | 'all';

const RANGES: { value: RangeKey; label: string }[] = [
  { value: 'today', label: '今日' },
  { value: '7d', label: '近 7 天' },
  { value: 'all', label: '全部' },
];

const STATUS_TABS: { value: string; label: string; key: string }[] = [
  { value: '', label: '全部', key: 'all' },
  { value: 'pending', label: '待接单', key: 'pending' },
  { value: 'preparing', label: '制作中', key: 'preparing' },
  { value: 'ready', label: '待上菜', key: 'ready' },
  { value: 'completed', label: '已完成', key: 'completed' },
  { value: 'pending_payment', label: '待支付', key: 'pending_payment' },
  { value: 'cancelled', label: '已取消', key: 'cancelled' },
];

export function Orders() {
  const { activeStoreId, role } = useAuth();
  const toast = useToast();
  const [range, setRange] = useState<RangeKey>('today');
  const [status, setStatus] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actingId, setActingId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const seq = useRef(0);

  const load = useCallback(
    async (silent = false) => {
      if (!activeStoreId) return;
      const mySeq = ++seq.current;
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams({ range });
        if (status) params.set('status', status);
        if (keyword) params.set('keyword', keyword);
        const res = await api<{ orders: Order[]; counts: Record<string, number> }>(`/api/merchant/orders?${params.toString()}`, {
          storeId: activeStoreId,
        });
        if (mySeq !== seq.current) return;
        setOrders(res.orders);
        setCounts(res.counts);
      } catch (err: any) {
        if (!silent) toast.error(err?.message || '订单加载失败');
      } finally {
        if (mySeq === seq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeStoreId, range, status, keyword, toast],
  );

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStoreId, range, status, keyword]);

  useEffect(() => {
    const timer = window.setInterval(() => load(true), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function transition(order: Order, target: OrderStatus, e: React.MouseEvent) {
    e.stopPropagation();
    if (!activeStoreId) return;
    setActingId(order.id);
    try {
      await api(`/api/merchant/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status: target },
        storeId: activeStoreId,
      });
      toast.success(target === 'preparing' ? '已接单' : target === 'ready' ? '已出餐' : '订单已完成');
      load(true);
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setActingId(null);
    }
  }

  async function handlePrint(order: Order, e: React.MouseEvent) {
    e.stopPropagation();
    if (!activeStoreId) return;
    try {
      await printReceipt(order, activeStoreId);
    } catch (err: any) {
      toast.error(err?.message || '打印失败');
    }
  }

  const summary = useMemo(() => {
    const active = orders.filter((o) => ['pending', 'preparing', 'ready'].includes(o.status));
    const unpaid = orders.filter((o) => o.paymentStatus === 'unpaid' && !['cancelled', 'pending_payment'].includes(o.status));
    return {
      totalAmount: active.reduce((s, o) => s + o.totalCents, 0),
      unpaidAmount: unpaid.reduce((s, o) => s + o.totalCents, 0),
    };
  }, [orders]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold text-ink">订单管理</h1>
          <p className="mt-1 text-[13px] text-ink/50">查看并处理堂食与自取订单，支持接单、出餐、收款与打印小票。</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => load(true)} loading={refreshing}>
          {!refreshing && <RefreshCw size={14} />} 刷新
        </Button>
      </div>

      {/* 筛选条 */}
      <div className="rounded-3xl border border-line bg-paper p-3 shadow-sm shadow-ink/[0.03] sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-cream p-1">
            {RANGES.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => setRange(r.value)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-medium transition',
                  range === r.value ? 'bg-ink text-cream shadow-sm' : 'text-ink/55 hover:text-ink',
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <form
            className="relative ml-auto w-full sm:w-64"
            onSubmit={(e) => {
              e.preventDefault();
              setKeyword(keywordInput.trim());
            }}
          >
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/30" />
            <input
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              placeholder="搜索订单号 / 桌台 / 顾客 / 备注"
              className="h-9 w-full rounded-xl border border-line bg-white pl-9 pr-8 text-xs text-ink placeholder:text-ink/30 focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10"
            />
            {keywordInput && (
              <button
                type="button"
                onClick={() => {
                  setKeywordInput('');
                  setKeyword('');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink/30 hover:text-ink"
                aria-label="清除搜索"
              >
                <X size={14} />
              </button>
            )}
          </form>
        </div>

        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto">
          {STATUS_TABS.map((tab) => {
            const count = counts[tab.key] || 0;
            const active = status === tab.value;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatus(tab.value)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition',
                  active ? 'bg-brand text-white shadow-sm shadow-brand/25' : 'bg-cream/70 text-ink/55 hover:bg-cream hover:text-ink',
                )}
              >
                {tab.label}
                <span className={cn('rounded-full px-1.5 py-px text-[10px] tabular', active ? 'bg-white/25' : 'bg-ink/[0.06] text-ink/50')}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 概要 */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-xs text-ink/45">
        <span>
          当前列表 <b className="font-semibold text-ink/75">{orders.length}</b> 单
        </span>
        <span>
          进行中金额 <b className="font-semibold text-ink/75">{money(summary.totalAmount)}</b>
        </span>
        <span>
          待收款 <b className="font-semibold text-[#94631A]">{money(summary.unpaidAmount)}</b>
        </span>
        <span className="hidden items-center gap-1 sm:inline-flex">
          <Clock size={12} /> 每 15 秒自动刷新
        </span>
      </div>

      {/* 列表 */}
      {loading ? (
        <div className="flex items-center justify-center rounded-3xl border border-line bg-paper py-20">
          <Spinner size={24} />
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-3xl border border-line bg-paper">
          <EmptyState
            icon={<UtensilsCrossed size={24} />}
            title="暂无符合条件的订单"
            description="可以尝试切换到「近 7 天」或「全部」，或清空搜索关键词。"
            action={
              (range !== 'today' || status || keyword) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setRange('today');
                    setStatus('');
                    setKeyword('');
                    setKeywordInput('');
                  }}
                >
                  重置筛选
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {orders.map((o) => {
            const canOperate = role !== 'kitchen';
            return (
              <article
                key={o.id}
                onClick={() => setDetailId(o.id)}
                className={cn(
                  'group cursor-pointer rounded-2xl border bg-paper p-3.5 shadow-sm shadow-ink/[0.02] transition hover:border-brand/30 hover:shadow-md sm:p-4',
                  o.status === 'pending' ? 'border-brand/40 ring-1 ring-brand/15' : 'border-line',
                  o.status === 'cancelled' && 'opacity-65',
                )}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <div
                    className={cn(
                      'flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl text-center',
                      o.orderType === 'dine_in' ? 'bg-ink text-cream' : 'bg-brand/10 text-brand-dark',
                    )}
                  >
                    {o.orderType === 'dine_in' ? (
                      <>
                        <span className="font-serif text-[15px] font-bold leading-none">{o.tableName}</span>
                        <span className="mt-0.5 text-[9px] opacity-60">桌</span>
                      </>
                    ) : (
                      <>
                        <UtensilsCrossed size={16} />
                        <span className="mt-0.5 text-[9px] font-semibold">自取</span>
                      </>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-mono text-xs font-semibold text-ink">{o.orderNo}</span>
                      <OrderStatusBadge status={o.status} />
                      <PaymentBadge status={o.paymentStatus} method={o.paymentMethod} />
                      {o.dinnerCount ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-ink/40">
                          <Users size={11} /> {o.dinnerCount} 位
                        </span>
                      ) : null}
                      {o.customerName && <span className="text-[11px] text-ink/45">{o.customerName}</span>}
                      {o.source === 'cashier' && <span className="text-[11px] text-ink/30">收银开单</span>}
                    </div>
                    <p className="mt-1.5 line-clamp-1 text-[13px] text-ink/65">
                      {o.items.map((it) => `${it.dishName}${it.specText ? `(${it.specText})` : ''}×${it.quantity}`).join('、')}
                    </p>
                    {(o.note || o.items.some((it) => it.note)) && (
                      <p className="mt-1 line-clamp-1 text-xs text-brand-dark/75">
                        备注：{o.note || o.items.filter((it) => it.note).map((it) => `${it.dishName} ${it.note}`).join('；')}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-ink/35">
                      {formatTime(o.createdAt)} 下单 · {relativeTime(o.createdAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="font-serif text-xl font-bold text-ink tabular">{money(o.totalCents)}</span>
                    <span className="text-[11px] text-ink/35">{o.items.reduce((s, i) => s + i.quantity, 0)} 份</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-dashed border-line pt-3">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={(e) => handlePrint(o, e)}
                    className="mr-auto"
                  >
                    <Printer size={13} /> 小票
                  </Button>
                  {canOperate && o.status === 'pending' && (
                    <Button size="xs" loading={actingId === o.id} onClick={(e) => transition(o, 'preparing', e)}>
                      <ChefHat size={13} /> 接单
                    </Button>
                  )}
                  {canOperate && o.status === 'preparing' && (
                    <Button size="xs" variant="jade" loading={actingId === o.id} onClick={(e) => transition(o, 'ready', e)}>
                      <CheckCheck size={13} /> 出餐
                    </Button>
                  )}
                  {canOperate && o.status === 'ready' && (
                    <Button size="xs" loading={actingId === o.id} onClick={(e) => transition(o, 'completed', e)}>
                      完成
                    </Button>
                  )}
                  {o.paymentStatus === 'unpaid' && !['cancelled', 'pending_payment'].includes(o.status) && (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailId(o.id);
                      }}
                    >
                      <Ban size={13} className="hidden" /> 去收款
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDetailId(o.id);
                    }}
                    className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-medium text-ink/45 transition hover:text-brand"
                  >
                    详情 <ChevronRight size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <OrderDetailModal
        orderId={detailId}
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        onChanged={() => load(true)}
      />
    </div>
  );
}
