import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Banknote,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import type { CashierData, Category, Dish, Order, PaymentMethod } from '@shared/types';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cartCount, cartSubtotal, makeLineKey, type CartLine } from '../../lib/cart';
import { formatTime, money, relativeTime } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Button, EmptyState, OrderStatusBadge, PageLoader, PaymentBadge, Spinner } from '../../components/ui';
import { DishModal, type DishAddPayload } from '../../components/customer/DishModal';
import { OrderDetailModal } from '../../components/merchant/OrderDetailModal';

type Tab = 'tables' | 'takeaway' | 'quick';

const METHODS: { value: PaymentMethod; label: string; icon: any; cls: string }[] = [
  { value: 'wechat', label: '微信', icon: QrCode, cls: 'bg-[#1FA35A]' },
  { value: 'alipay', label: '支付宝', icon: Smartphone, cls: 'bg-[#1677FF]' },
  { value: 'cash', label: '现金', icon: Banknote, cls: 'bg-[#B98532]' },
  { value: 'card', label: '银行卡', icon: CreditCard, cls: 'bg-ink' },
];

export function Cashier() {
  const { activeStoreId } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const [tab, setTab] = useState<Tab>('tables');
  const [data, setData] = useState<CashierData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [tableChecked, setTableChecked] = useState<Set<number>>(new Set());
  const [tableMethod, setTableMethod] = useState<PaymentMethod>('wechat');
  const [takeawayChecked, setTakeawayChecked] = useState<Set<number>>(new Set());
  const [takeawayMethod, setTakeawayMethod] = useState<PaymentMethod>('wechat');
  const [processing, setProcessing] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);

  // 快速开单
  const [menu, setMenu] = useState<{ categories: Category[]; dishes: Dish[] } | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [quickType, setQuickType] = useState<'dine_in' | 'takeaway'>('dine_in');
  const [quickTableId, setQuickTableId] = useState<number | null>(null);
  const [quickDinner, setQuickDinner] = useState(2);
  const [quickCustomer, setQuickCustomer] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [quickCart, setQuickCart] = useState<CartLine[]>([]);
  const [quickCat, setQuickCat] = useState<number | 'all'>('all');
  const [quickSearch, setQuickSearch] = useState('');
  const [quickDish, setQuickDish] = useState<Dish | null>(null);
  const [quickPayNow, setQuickPayNow] = useState(true);
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>('cash');
  const [quickSubmitting, setQuickSubmitting] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!activeStoreId) return;
      if (silent) setRefreshing(true);
      try {
        const res = await api<CashierData>('/api/merchant/cashier', { storeId: activeStoreId });
        setData(res);
      } catch (err: any) {
        if (!silent) toast.error(err?.message || '收银数据加载失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeStoreId, toast],
  );

  useEffect(() => {
    setLoading(true);
    setData(null);
    setSelectedTableId(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStoreId]);

  useEffect(() => {
    const timer = window.setInterval(() => load(true), 12000);
    return () => window.clearInterval(timer);
  }, [load]);

  // 从工作台桌台入口跳转
  useEffect(() => {
    const st = location.state as { tableId?: number } | null;
    if (st?.tableId && data) {
      setTab('tables');
      setSelectedTableId(st.tableId);
      window.history.replaceState({}, document.title);
    }
  }, [data, location.state]);

  const selectedTable = useMemo(() => data?.tables.find((t) => t.id === selectedTableId) || null, [data, selectedTableId]);

  // 选中桌台时默认勾选所有未收款账单
  useEffect(() => {
    if (!selectedTable) {
      setTableChecked(new Set());
      return;
    }
    setTableChecked(new Set(selectedTable.orders.filter((o) => o.paymentStatus === 'unpaid').map((o) => o.id)));
  }, [selectedTableId, selectedTable?.orders.map((o) => `${o.id}:${o.paymentStatus}:${o.status}`).join(',')]);

  // 自取未收款默认全选
  useEffect(() => {
    if (!data) return;
    setTakeawayChecked((prev) => {
      const valid = new Set(data.unpaidTakeaway.map((o) => o.id));
      const next = new Set([...prev].filter((id) => valid.has(id)));
      if (!prev.size && data.unpaidTakeaway.length) {
        data.unpaidTakeaway.forEach((o) => next.add(o.id));
      }
      return next;
    });
  }, [data]);

  // 加载菜单（快速开单）
  useEffect(() => {
    if (tab !== 'quick' || menu || !activeStoreId) return;
    setMenuLoading(true);
    api<{ categories: Category[]; dishes: Dish[] }>('/api/merchant/menu', { storeId: activeStoreId })
      .then((res) => {
        setMenu({ categories: res.categories, dishes: res.dishes });
        if (res.categories.length) setQuickCat(res.categories[0].id);
      })
      .catch((err: any) => toast.error(err?.message || '菜单加载失败'))
      .finally(() => setMenuLoading(false));
  }, [tab, menu, activeStoreId, toast]);

  async function checkout(orderIds: number[], complete: boolean, method: PaymentMethod, after?: () => void) {
    if (!activeStoreId || !orderIds.length || processing) return;
    setProcessing(true);
    try {
      const res = await api<{ orders: Order[]; paidCents: number }>('/api/merchant/cashier/checkout', {
        method: 'POST',
        body: { orderIds, method, complete },
        storeId: activeStoreId,
      });
      toast.success(
        res.paidCents > 0
          ? `已收款 ${money(res.paidCents)}${complete ? '，已清台' : ''}`
          : complete
            ? '已清台完成'
            : '操作成功',
      );
      after?.();
      await load(true);
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setProcessing(false);
    }
  }

  /* ---------- 快速开单 ---------- */
  const quickDishes = useMemo(() => {
    if (!menu) return [];
    const kw = quickSearch.trim().toLowerCase();
    return menu.dishes.filter((d) => {
      if (quickCat !== 'all' && d.categoryId !== quickCat) return false;
      if (kw && !d.name.toLowerCase().includes(kw) && !d.tags.some((t) => t.toLowerCase().includes(kw))) return false;
      return true;
    });
  }, [menu, quickCat, quickSearch]);

  const quickCount = cartCount(quickCart);
  const quickTotal = cartSubtotal(quickCart);

  function addQuickLine(dish: Dish, optionIds: number[], specText: string, note: string, quantity: number, unitPriceCents: number) {
    const key = makeLineKey(dish.id, optionIds, note);
    setQuickCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) return prev.map((l) => (l.key === key ? { ...l, quantity: Math.min(99, l.quantity + quantity) } : l));
      return [
        ...prev,
        {
          key,
          dishId: dish.id,
          name: dish.name,
          image: dish.image,
          basePriceCents: dish.priceCents,
          unitPriceCents,
          quantity,
          optionIds,
          specText,
          note,
        },
      ];
    });
  }

  function quickAddDish(dish: Dish) {
    if (!dish.available) return;
    if (dish.specGroups.length > 0) {
      setQuickDish(dish);
      return;
    }
    addQuickLine(dish, [], '', '', 1, dish.priceCents);
  }

  function handleQuickDishAdd(payload: DishAddPayload) {
    addQuickLine(payload.dish, payload.optionIds, payload.specText, payload.note, payload.quantity, payload.unitPriceCents);
  }

  async function submitQuick() {
    if (!activeStoreId || quickSubmitting) return;
    if (!quickCart.length) {
      toast.error('请先选择菜品');
      return;
    }
    if (quickType === 'dine_in' && !quickTableId) {
      toast.error('请选择桌台');
      return;
    }
    setQuickSubmitting(true);
    try {
      const res = await api<{ order: Order }>('/api/merchant/orders', {
        method: 'POST',
        body: {
          orderType: quickType,
          tableId: quickType === 'dine_in' ? quickTableId : undefined,
          items: quickCart.map((l) => ({ dishId: l.dishId, quantity: l.quantity, optionIds: l.optionIds, note: l.note })),
          note: quickNote,
          customerName: quickType === 'takeaway' ? quickCustomer : '',
          dinnerCount: quickType === 'dine_in' ? quickDinner : null,
          payNow: quickPayNow,
          paymentMethod: quickMethod,
        },
        storeId: activeStoreId,
      });
      toast.success(`开单成功 ${res.order.orderNo}${quickPayNow ? ` · 已收款 ${money(res.order.totalCents)}` : ' · 待收款'}`);
      const tblId = quickType === 'dine_in' ? quickTableId : null;
      setQuickCart([]);
      setQuickNote('');
      setQuickCustomer('');
      if (tblId) {
        setSelectedTableId(tblId);
        setTab('tables');
      } else {
        setTab('takeaway');
      }
      await load(true);
    } catch (err: any) {
      toast.error(err?.message || '开单失败');
    } finally {
      setQuickSubmitting(false);
    }
  }

  if (loading && !data) return <PageLoader label="正在加载收银数据…" />;
  if (!data) {
    return <EmptyState icon={<Wallet size={24} />} title="收银台加载失败" action={<Button onClick={() => load()}>重试</Button>} />;
  }

  const tableOrders = selectedTable?.orders || [];
  const selectedUnpaid = tableOrders.filter((o) => tableChecked.has(o.id) && o.paymentStatus === 'unpaid' && o.status !== 'cancelled');
  const selectedUnpaidTotal = selectedUnpaid.reduce((s, o) => s + o.totalCents, 0);
  const selectedOrderIds = selectedUnpaid.map((o) => o.id);
  const activeTableOrderCount = tableOrders.filter((o) => ['pending', 'preparing', 'ready'].includes(o.status) || o.paymentStatus === 'unpaid').length;

  const takeawaySelected = data.unpaidTakeaway.filter((o) => takeawayChecked.has(o.id));
  const takeawayTotal = takeawaySelected.reduce((s, o) => s + o.totalCents, 0);

  const tablesByArea = data.tables.reduce<Record<string, typeof data.tables>>((acc, t) => {
    const area = t.area || '大厅';
    (acc[area] = acc[area] || []).push(t);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold text-ink">收银台</h1>
          <p className="mt-1 text-[13px] text-ink/50">桌台账单合并收款、自取订单结账与到店快速开单。</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => load(true)} loading={refreshing}>
          {!refreshing && <RefreshCw size={14} />} 刷新
        </Button>
      </div>

      {/* 今日概览 */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-3xl bg-ink p-4 text-cream shadow-lg shadow-ink/15 sm:p-5">
          <p className="text-xs text-cream/55">今日实收</p>
          <p className="mt-2 font-serif text-[28px] font-bold leading-none tabular sm:text-[32px]">{money(data.today.revenueCents)}</p>
        </div>
        <div className="rounded-3xl border border-line bg-paper p-4 shadow-sm sm:p-5">
          <p className="text-xs text-ink/45">现金收款</p>
          <p className="mt-2 font-serif text-[28px] font-bold leading-none text-ink tabular sm:text-[32px]">{money(data.today.cashCents)}</p>
        </div>
        <div className="rounded-3xl border border-line bg-paper p-4 shadow-sm sm:p-5">
          <p className="text-xs text-ink/45">扫码 / 线上收款</p>
          <p className="mt-2 font-serif text-[28px] font-bold leading-none text-ink tabular sm:text-[32px]">{money(data.today.onlineCents)}</p>
        </div>
        <div className="rounded-3xl border border-[#EFDFB7] bg-[#FBF7EC] p-4 shadow-sm sm:p-5">
          <p className="text-xs text-[#94631A]">在店待收款</p>
          <p className="mt-2 font-serif text-[28px] font-bold leading-none text-[#8A5C15] tabular sm:text-[32px]">{money(data.today.unpaidCents)}</p>
        </div>
      </div>

      {/* Tab 切换 */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { value: 'tables' as Tab, label: '桌台结账', icon: UtensilsCrossed, badge: data.tables.filter((t) => t.orders.length > 0).length },
          { value: 'takeaway' as Tab, label: '自取待结账', icon: ShoppingBag, badge: data.unpaidTakeaway.length },
          { value: 'quick' as Tab, label: '快速开单', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setTab(item.value)}
              className={cn(
                'inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[13px] font-semibold transition',
                active ? 'bg-ink text-cream shadow-md shadow-ink/15' : 'border border-line bg-paper text-ink/60 hover:border-ink/20 hover:text-ink',
              )}
            >
              <Icon size={16} /> {item.label}
              {item.badge != null && item.badge > 0 && (
                <span className={cn('rounded-full px-1.5 py-px text-[10px] font-bold tabular', active ? 'bg-brand text-white' : 'bg-brand/10 text-brand-dark')}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 桌台结账 */}
      {tab === 'tables' && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
          <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
            <div className="mb-4 flex items-center gap-4 text-[11px] text-ink/45">
              <span className="font-serif text-base font-bold text-ink">选择桌台</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-md bg-cream-deep" /> 空闲</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-md bg-brand" /> 用餐中</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-md bg-[#B98532]" /> 待结账</span>
            </div>
            <div className="space-y-5">
              {Object.entries(tablesByArea).map(([area, list]) => (
                <div key={area}>
                  <p className="mb-2 text-xs font-semibold text-ink/45">{area}</p>
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
                    {list.map((t) => {
                      const selected = selectedTableId === t.id;
                      const unpaid = t.orders.some((o) => o.paymentStatus === 'unpaid');
                      const state = t.orders.length === 0 ? 'idle' : unpaid ? 'billing' : 'dining';
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTableId(t.id)}
                          className={cn(
                            'relative flex flex-col items-start rounded-2xl border p-3 text-left transition-all active:scale-[0.98]',
                            selected && 'ring-2 ring-brand ring-offset-2 ring-offset-paper',
                            state === 'idle' && 'border-line bg-cream/40 hover:border-ink/20',
                            state === 'dining' && 'border-transparent bg-brand text-white shadow-md shadow-brand/20',
                            state === 'billing' && 'border-transparent bg-[#B98532] text-white shadow-md shadow-[#B98532]/20',
                          )}
                        >
                          <span className="font-serif text-lg font-bold leading-none">{t.name}</span>
                          <span className={cn('mt-1 flex items-center gap-1 text-[10px]', state === 'idle' ? 'text-ink/40' : 'text-white/75')}>
                            <Users size={11} /> {t.capacity} 人
                          </span>
                          <span className={cn('mt-2 text-[11px] font-semibold tabular', state === 'idle' ? 'text-ink/35' : 'text-white')}>
                            {state === 'idle'
                              ? '空闲'
                              : unpaid
                                ? `待收 ${money(t.unpaidCents || 0)}`
                                : `${t.orders.length} 单 · 已结`}
                          </span>
                          {unpaid && <span className="absolute right-2 top-2 h-2 w-2 animate-pulse rounded-full bg-white" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 桌台账单面板 */}
          <section className="h-fit rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] xl:sticky xl:top-[76px] sm:p-5">
            {!selectedTable ? (
              <EmptyState
                icon={<UtensilsCrossed size={22} />}
                title="选择一张桌台"
                description="点击左侧桌台查看账单，支持多笔订单合并收款与一键清台。"
                className="py-14"
              />
            ) : (
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-serif text-[22px] font-bold text-ink">{selectedTable.name} 桌</h2>
                      <span className="rounded-full bg-cream px-2 py-0.5 text-[11px] text-ink/50">{selectedTable.area || '大厅'} · {selectedTable.capacity} 人</span>
                    </div>
                    <p className="mt-1 text-xs text-ink/45">
                      {tableOrders.length === 0 ? '当前没有账单' : `共 ${tableOrders.length} 笔订单，${activeTableOrderCount} 笔进行中`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickType('dine_in');
                      setQuickTableId(selectedTable.id);
                      setTab('quick');
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-brand/10 px-2.5 py-1.5 text-xs font-semibold text-brand-dark transition hover:bg-brand/15"
                  >
                    <Plus size={13} /> 开单
                  </button>
                </div>

                {tableOrders.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-line py-10 text-center text-xs text-ink/40">
                    桌台空闲中，可直接为顾客快速开单
                  </div>
                ) : (
                  <>
                    <div className="mt-4 space-y-2.5">
                      {tableOrders.map((o) => {
                        const checked = tableChecked.has(o.id);
                        const canCheck = o.paymentStatus === 'unpaid';
                        return (
                          <div
                            key={o.id}
                            className={cn(
                              'rounded-2xl border p-3 transition',
                              checked ? 'border-brand/45 bg-brand/[0.04]' : 'border-line bg-white',
                            )}
                          >
                            <div className="flex items-start gap-2.5">
                              {canCheck ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTableChecked((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(o.id)) next.delete(o.id);
                                      else next.add(o.id);
                                      return next;
                                    });
                                  }}
                                  className={cn(
                                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition',
                                    checked ? 'border-brand bg-brand text-white' : 'border-line bg-white',
                                  )}
                                  aria-label="选择账单"
                                >
                                  {checked && <Check size={12} strokeWidth={3} />}
                                </button>
                              ) : (
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#E8F2EC] text-jade">
                                  <Check size={12} strokeWidth={3} />
                                </span>
                              )}
                              <button type="button" onClick={() => setDetailId(o.id)} className="min-w-0 flex-1 text-left">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-mono text-[11px] font-semibold text-ink/60">{o.orderNo}</span>
                                  <span className="font-serif text-base font-bold tabular text-ink">{money(o.totalCents)}</span>
                                </div>
                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink/55">
                                  {o.items.map((it) => `${it.dishName}${it.specText ? `(${it.specText})` : ''}×${it.quantity}`).join('、')}
                                </p>
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                  <OrderStatusBadge status={o.status} />
                                  <PaymentBadge status={o.paymentStatus} method={o.paymentMethod} />
                                  <span className="text-[11px] text-ink/35">{formatTime(o.createdAt)}</span>
                                </div>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-4 rounded-2xl bg-cream/70 p-3.5">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xs text-ink/50">已选 {selectedUnpaid.length} 笔待收款</span>
                        <span className="font-serif text-xl font-bold text-brand tabular">{money(selectedUnpaidTotal)}</span>
                      </div>
                      {selectedUnpaid.length > 0 && (
                        <div className="mt-3 grid grid-cols-4 gap-1.5">
                          {METHODS.map((m) => {
                            const Icon = m.icon;
                            const active = tableMethod === m.value;
                            return (
                              <button
                                key={m.value}
                                type="button"
                                onClick={() => setTableMethod(m.value)}
                                className={cn(
                                  'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-medium transition',
                                  active ? 'border-ink bg-ink text-cream' : 'border-line bg-white text-ink/60 hover:border-ink/30',
                                )}
                              >
                                <Icon size={15} /> {m.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="mt-3 flex gap-2">
                        {selectedUnpaid.length > 0 ? (
                          <>
                            <Button
                              variant="outline"
                              className="flex-1"
                              loading={processing}
                              onClick={() => checkout(selectedOrderIds, false, tableMethod)}
                            >
                              仅收款
                            </Button>
                            <Button
                              className="flex-1"
                              loading={processing}
                              onClick={() => checkout(selectedOrderIds, true, tableMethod)}
                            >
                              收款并清台
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="outline"
                            className="w-full"
                            loading={processing}
                            onClick={() => {
                              const ids = tableOrders.filter((o) => ['pending', 'preparing', 'ready', 'completed'].includes(o.status)).map((o) => o.id);
                              checkout(ids, true, tableMethod);
                            }}
                          >
                            <CheckCircle2 size={15} /> 全部已结清 · 清台完成
                          </Button>
                        )}
                      </div>
                      {selectedUnpaid.length > 0 && tableOrders.some((o) => o.paymentStatus === 'paid' && ['pending', 'preparing', 'ready'].includes(o.status)) && (
                        <p className="mt-2 text-[11px] leading-relaxed text-ink/40">“收款并清台”会将本桌所有进行中的订单标记为已完成。</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 自取待结账 */}
      {tab === 'takeaway' && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-[17px] font-bold text-ink">自取待收款订单</h2>
              <span className="text-xs text-ink/40">{data.unpaidTakeaway.length} 笔</span>
            </div>
            {data.unpaidTakeaway.length === 0 ? (
              <EmptyState icon={<ShoppingBag size={22} />} title="暂无待收款自取订单" description="顾客线上支付或收银台开单后，未结账的自取订单会出现在这里。" className="py-12" />
            ) : (
              <div className="space-y-2.5">
                {data.unpaidTakeaway.map((o) => {
                  const checked = takeawayChecked.has(o.id);
                  return (
                    <div
                      key={o.id}
                      className={cn('flex items-start gap-3 rounded-2xl border p-3.5 transition', checked ? 'border-brand/45 bg-brand/[0.04]' : 'border-line bg-white')}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setTakeawayChecked((prev) => {
                            const next = new Set(prev);
                            if (next.has(o.id)) next.delete(o.id);
                            else next.add(o.id);
                            return next;
                          });
                        }}
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition',
                          checked ? 'border-brand bg-brand text-white' : 'border-line bg-white',
                        )}
                        aria-label="选择订单"
                      >
                        {checked && <Check size={12} strokeWidth={3} />}
                      </button>
                      <button type="button" onClick={() => setDetailId(o.id)} className="min-w-0 flex-1 text-left">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-ink">{o.orderNo}</span>
                            <OrderStatusBadge status={o.status} />
                          </div>
                          <span className="font-serif text-lg font-bold tabular text-ink">{money(o.totalCents)}</span>
                        </div>
                        <p className="mt-1 text-[13px] text-ink/65">
                          {o.customerName ? `${o.customerName} · ` : ''}
                          {o.items.map((it) => `${it.dishName}${it.specText ? `(${it.specText})` : ''}×${it.quantity}`).join('、')}
                        </p>
                        <p className="mt-1 text-[11px] text-ink/35">{formatTime(o.createdAt)} 下单 · {relativeTime(o.createdAt)}</p>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="h-fit rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] xl:sticky xl:top-[76px] sm:p-5">
            <h2 className="font-serif text-[17px] font-bold text-ink">结账</h2>
            <p className="mt-1 text-xs text-ink/45">已选 {takeawaySelected.length} 笔自取订单</p>
            <div className="mt-4 flex items-baseline justify-between rounded-2xl bg-cream/70 px-4 py-3">
              <span className="text-xs text-ink/50">收款金额</span>
              <span className="font-serif text-2xl font-bold text-brand tabular">{money(takeawayTotal)}</span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {METHODS.map((m) => {
                const Icon = m.icon;
                const active = takeawayMethod === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setTakeawayMethod(m.value)}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-medium transition',
                      active ? 'border-ink bg-ink text-cream' : 'border-line bg-white text-ink/60 hover:border-ink/30',
                    )}
                  >
                    <Icon size={15} /> {m.label}
                  </button>
                );
              })}
            </div>
            <Button
              className="mt-3 w-full"
              size="lg"
              disabled={takeawaySelected.length === 0}
              loading={processing}
              onClick={() => checkout(takeawaySelected.map((o) => o.id), true, takeawayMethod)}
            >
              收款并完成（{takeawaySelected.length} 笔）
            </Button>
            <Button
              variant="outline"
              className="mt-2 w-full"
              size="sm"
              disabled={takeawaySelected.length === 0}
              loading={processing}
              onClick={() => checkout(takeawaySelected.map((o) => o.id), false, takeawayMethod)}
            >
              仅收款，暂不完成
            </Button>
            <p className="mt-3 text-[11px] leading-relaxed text-ink/40">自取订单收款后默认完成订单，若顾客尚未取餐可只收款不完成。</p>
          </section>
        </div>
      )}

      {/* 快速开单 */}
      {tab === 'quick' && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
          <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-[17px] font-bold text-ink">选择菜品</h2>
              <div className="relative w-full sm:w-56">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/30" />
                <input
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  placeholder="搜索菜品"
                  className="h-9 w-full rounded-xl border border-line bg-white pl-8 pr-3 text-xs focus:border-brand/60 focus:outline-none"
                />
              </div>
            </div>

            {menuLoading || !menu ? (
              <div className="flex justify-center py-16"><Spinner size={22} /></div>
            ) : (
              <>
                <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setQuickCat('all')}
                    className={cn(
                      'shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition',
                      quickCat === 'all' ? 'bg-ink text-cream' : 'bg-cream/70 text-ink/55 hover:text-ink',
                    )}
                  >
                    全部
                  </button>
                  {menu.categories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setQuickCat(c.id)}
                      className={cn(
                        'shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition',
                        quickCat === c.id ? 'bg-ink text-cream' : 'bg-cream/70 text-ink/55 hover:text-ink',
                      )}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
                <div className="mt-3 grid max-h-[520px] grid-cols-2 gap-2 overflow-y-auto pr-1 thin-scroll sm:grid-cols-3">
                  {quickDishes.map((dish) => {
                    const qty = quickCart.filter((l) => l.dishId === dish.id).reduce((s, l) => s + l.quantity, 0);
                    const soldOut = !dish.available;
                    return (
                      <button
                        key={dish.id}
                        type="button"
                        disabled={soldOut}
                        onClick={() => quickAddDish(dish)}
                        className={cn(
                          'group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-white text-left transition',
                          !soldOut && 'hover:border-brand/40 hover:shadow-md',
                          soldOut && 'opacity-50',
                        )}
                      >
                        <div className="relative h-24 w-full overflow-hidden bg-cream-deep">
                          {dish.image ? (
                            <img src={dish.image} alt={dish.name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center font-serif text-xl text-ink/25">{dish.name.slice(0, 1)}</div>
                          )}
                          {qty > 0 && (
                            <span className="absolute right-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white shadow">
                              {qty}
                            </span>
                          )}
                          {soldOut && (
                            <span className="absolute inset-0 flex items-center justify-center bg-ink/45 text-xs font-bold text-white">售罄</span>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col px-2.5 py-2">
                          <p className="truncate text-[13px] font-semibold text-ink">{dish.name}</p>
                          <div className="mt-1 flex items-center justify-between">
                            <span className="font-serif text-[15px] font-bold text-brand tabular">{money(dish.priceCents)}</span>
                            {!soldOut && <Plus size={15} className="text-ink/35 group-hover:text-brand" />}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          <section className="h-fit rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] xl:sticky xl:top-[76px] sm:p-5">
            <h2 className="font-serif text-[17px] font-bold text-ink">开单信息</h2>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {[
                { value: 'dine_in' as const, label: '堂食', icon: UtensilsCrossed },
                { value: 'takeaway' as const, label: '到店自取', icon: ShoppingBag },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = quickType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setQuickType(opt.value)}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-[13px] font-semibold transition',
                      active ? 'border-ink bg-ink text-cream' : 'border-line bg-white text-ink/55 hover:border-ink/30',
                    )}
                  >
                    <Icon size={15} /> {opt.label}
                  </button>
                );
              })}
            </div>

            {quickType === 'dine_in' ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-ink/45">桌台</span>
                  <select
                    value={quickTableId || ''}
                    onChange={(e) => setQuickTableId(Number(e.target.value) || null)}
                    className="h-10 w-full rounded-xl border border-line bg-white px-2.5 text-sm focus:border-brand/60 focus:outline-none"
                  >
                    <option value="">选择桌台</option>
                    {data.tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}（{t.area || '大厅'} {t.capacity}人）
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-ink/45">就餐人数</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={quickDinner}
                    onChange={(e) => setQuickDinner(Math.max(1, Number(e.target.value) || 1))}
                    className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm focus:border-brand/60 focus:outline-none"
                  />
                </label>
              </div>
            ) : (
              <div className="mt-3">
                <span className="mb-1 block text-[11px] text-ink/45">取餐称呼 / 顾客姓名（选填）</span>
                <input
                  value={quickCustomer}
                  onChange={(e) => setQuickCustomer(e.target.value)}
                  placeholder="例如：王女士"
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm focus:border-brand/60 focus:outline-none"
                />
              </div>
            )}

            <div className="mt-3">
              <span className="mb-1 block text-[11px] text-ink/45">整单备注（选填）</span>
              <input
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder="忌口、上菜要求等"
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm focus:border-brand/60 focus:outline-none"
              />
            </div>

            <div className="mt-4 border-t border-dashed border-line pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold text-ink">已选菜品</span>
                <span className="text-[11px] text-ink/40">{quickCount} 份</span>
              </div>
              {quickCart.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line py-8 text-center text-xs text-ink/40">点击左侧菜品加入账单</div>
              ) : (
                <div className="thin-scroll max-h-[230px] space-y-2.5 overflow-y-auto pr-1">
                  {quickCart.map((line) => (
                    <div key={line.key} className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-ink">{line.name}</p>
                        {(line.specText || line.note) && (
                          <p className="truncate text-[11px] text-ink/45">
                            {line.specText}
                            {line.specText && line.note ? ' · ' : ''}
                            {line.note ? `备注：${line.note}` : ''}
                          </p>
                        )}
                        <p className="text-[11px] text-ink/40 tabular">{money(line.unitPriceCents)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setQuickCart((prev) =>
                              line.quantity <= 1
                                ? prev.filter((l) => l.key !== line.key)
                                : prev.map((l) => (l.key === line.key ? { ...l, quantity: l.quantity - 1 } : l)),
                            )
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-full text-ink/55 hover:bg-cream"
                        >
                          <Minus size={12} />
                        </button>
                        <span className="w-5 text-center text-xs font-semibold tabular">{line.quantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setQuickCart((prev) => prev.map((l) => (l.key === line.key ? { ...l, quantity: l.quantity + 1 } : l)))
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-white"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQuickCart((prev) => prev.filter((l) => l.key !== line.key))}
                        className="mt-0.5 rounded-md p-1 text-ink/30 hover:bg-[#FBEAE7] hover:text-[#A63727]"
                        aria-label="删除"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setQuickCart([])}
                    className="text-[11px] text-ink/35 hover:text-[#A63727]"
                  >
                    清空已选
                  </button>
                </div>
              )}

              <div className="mt-3 flex items-baseline justify-between border-t border-dashed border-line pt-3">
                <span className="text-sm font-medium text-ink">合计</span>
                <span className="font-serif text-2xl font-bold text-brand tabular">{money(quickTotal)}</span>
              </div>

              <div className="mt-3 space-y-2">
                <label className="flex cursor-pointer items-center justify-between rounded-xl bg-cream/70 px-3 py-2.5">
                  <span className="text-[13px] font-medium text-ink/75">开单后立即收款</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={quickPayNow}
                    onClick={() => setQuickPayNow((v) => !v)}
                    className={cn('relative h-6 w-11 rounded-full transition-colors', quickPayNow ? 'bg-jade' : 'bg-ink/15')}
                  >
                    <span
                      className={cn(
                        'absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition-transform',
                        quickPayNow ? 'translate-x-[22px]' : 'translate-x-[3px]',
                      )}
                    />
                  </button>
                </label>
                {quickPayNow && (
                  <div className="grid grid-cols-4 gap-1.5">
                    {METHODS.map((m) => {
                      const Icon = m.icon;
                      const active = quickMethod === m.value;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => setQuickMethod(m.value)}
                          className={cn(
                            'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-medium transition',
                            active ? 'border-ink bg-ink text-cream' : 'border-line bg-white text-ink/60 hover:border-ink/30',
                          )}
                        >
                          <Icon size={15} /> {m.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <Button
                size="lg"
                className="mt-3 w-full"
                loading={quickSubmitting}
                disabled={!quickCart.length || (quickType === 'dine_in' && !quickTableId)}
                onClick={submitQuick}
              >
                {quickPayNow ? `确认开单并收款 ${money(quickTotal)}` : `确认开单 ${money(quickTotal)}`}
                {!quickSubmitting && <ChevronRight size={17} />}
              </Button>
            </div>
          </section>
        </div>
      )}

      <DishModal
        dish={quickDish}
        open={!!quickDish}
        onClose={() => setQuickDish(null)}
        onAdd={handleQuickDishAdd}
      />

      <OrderDetailModal
        orderId={detailId}
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        onChanged={() => load(true)}
      />
    </div>
  );
}
