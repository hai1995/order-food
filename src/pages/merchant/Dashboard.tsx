import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Bell,
  ChefHat,
  Clock,
  Flame,
  LayoutGrid,
  ReceiptText,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { MerchantOverview, Order } from '@shared/types';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateShort, formatTime, fullDateCN, greetingByHour, money, relativeTime } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Badge, Button, EmptyState, OrderStatusBadge, PageLoader, PaymentBadge, Spinner } from '../../components/ui';
import { StoreStamp } from '../../components/Logo';
import { OrderDetailModal } from '../../components/merchant/OrderDetailModal';

const REQUEST_LABEL: Record<string, string> = {
  waiter: '呼叫服务员',
  water: '添加茶水',
  utensils: '添加餐具',
  checkout: '结账买单',
  other: '其他需求',
};

export function Dashboard() {
  const { activeStoreId, membership, user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<MerchantOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [handlingReq, setHandlingReq] = useState<number | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!activeStoreId) return;
      if (silent) setRefreshing(true);
      try {
        const res = await api<MerchantOverview>('/api/merchant/overview', { storeId: activeStoreId });
        setData(res);
      } catch (err: any) {
        if (!silent) toast.error(err?.message || '数据加载失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeStoreId, toast],
  );

  useEffect(() => {
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStoreId]);

  useEffect(() => {
    const timer = window.setInterval(() => load(true), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function handleRequest(id: number) {
    if (!activeStoreId) return;
    setHandlingReq(id);
    try {
      await api(`/api/merchant/service-requests/${id}/handle`, { method: 'PATCH', storeId: activeStoreId });
      setData((prev) => (prev ? { ...prev, pendingRequests: prev.pendingRequests.filter((r) => r.id !== id) } : prev));
      toast.success('已处理服务呼叫');
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setHandlingReq(null);
    }
  }

  if (loading && !data) return <PageLoader label="正在加载门店数据…" />;
  if (!data) {
    return (
      <EmptyState
        icon={<RefreshCw size={24} />}
        title="暂时无法获取经营数据"
        description="请检查网络连接后重试。"
        action={<Button onClick={() => load()}>重新加载</Button>}
      />
    );
  }

  const { today } = data;
  const maxTrend = Math.max(...data.trend.map((t) => t.revenueCents), 1);

  return (
    <div className="space-y-5">
      {/* 页头 */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-ink/45">{fullDateCN()}</p>
          <h1 className="mt-1 font-serif text-[26px] font-bold leading-tight text-ink">
            {greetingByHour()}，{user?.displayName}
          </h1>
          <p className="mt-1 text-[13px] text-ink/50">
            {membership?.storeName} · 今天共有 {today.orderCount} 笔订单，营业额 {money(today.revenueCents)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => load(true)} loading={refreshing}>
            {!refreshing && <RefreshCw size={14} />} 刷新数据
          </Button>
          <Link to="/merchant/cashier">
            <Button size="sm" variant="dark">
              <Wallet size={15} /> 去收银台
            </Button>
          </Link>
        </div>
      </div>

      {/* 核心指标 */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="relative overflow-hidden rounded-3xl bg-ink p-4 text-cream shadow-lg shadow-ink/15 sm:p-5">
          <div className="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-brand/25 blur-2xl" />
          <div className="relative flex items-center justify-between">
            <span className="text-xs text-cream/55">今日营业额</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10">
              <TrendingUp size={16} className="text-[#F09062]" />
            </span>
          </div>
          <p className="relative mt-3 font-serif text-[30px] font-bold leading-none tabular sm:text-[34px]">{money(today.revenueCents)}</p>
          <p className="relative mt-2 text-[11px] text-cream/45">
            客单价 <span className="text-cream/80">{money(today.avgTicketCents)}</span> · 订单 {today.orderCount} 笔
          </p>
        </div>

        <div className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-ink/45">待收款金额</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FBF3DF] text-[#94631A]">
              <Clock size={16} />
            </span>
          </div>
          <p className="mt-3 font-serif text-[30px] font-bold leading-none text-ink tabular sm:text-[34px]">{money(today.unpaidCents)}</p>
          <Link to="/merchant/cashier" className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline">
            去收银台结账 <ArrowUpRight size={12} />
          </Link>
        </div>

        <div className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-ink/45">在店桌台</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F2EC] text-jade">
              <Users size={16} />
            </span>
          </div>
          <p className="mt-3 font-serif text-[30px] font-bold leading-none text-ink tabular sm:text-[34px]">
            {today.diningTableCount}
            <span className="ml-1 font-sans text-sm font-medium text-ink/35">/ {today.totalTables} 桌</span>
          </p>
          <p className="mt-2 text-[11px] text-ink/45">当前有订单或尚未结账的桌台</p>
        </div>

        <div className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-ink/45">今日退款</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FBEAE7] text-[#A63727]">
              <ReceiptText size={16} />
            </span>
          </div>
          <p className="mt-3 font-serif text-[30px] font-bold leading-none text-ink tabular sm:text-[34px]">{money(today.refundCents)}</p>
          <p className="mt-2 text-[11px] text-ink/45">仅统计今日已发生的退款</p>
        </div>
      </div>

      {/* 待处理 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: '待接单', value: today.pendingCount, icon: ReceiptText, to: '/merchant/orders', tone: 'bg-[#FCEEE5] text-[#B9471F]' },
          { label: '制作中', value: today.preparingCount, icon: ChefHat, to: '/merchant/kitchen', tone: 'bg-[#EAF0F8] text-[#356091]' },
          { label: '待上菜 / 取餐', value: today.readyCount, icon: Bell, to: '/merchant/kitchen', tone: 'bg-[#E8F2EC] text-[#2A6047]' },
          { label: '服务呼叫', value: data.pendingRequests.length, icon: Flame, to: '#requests', tone: 'bg-[#FBF3DF] text-[#94631A]' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              to={item.to}
              className={cn(
                'flex items-center gap-3 rounded-2xl border border-line bg-paper p-3.5 shadow-sm shadow-ink/[0.02] transition hover:border-ink/15 hover:shadow-md',
              )}
            >
              <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', item.tone)}>
                <Icon size={19} />
              </span>
              <div>
                <p className="text-xs text-ink/45">{item.label}</p>
                <p className={cn('mt-0.5 font-serif text-xl font-bold tabular', item.value > 0 ? 'text-ink' : 'text-ink/25')}>{item.value}</p>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* 趋势图 */}
        <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-[17px] font-bold text-ink">近 7 日营业额</h2>
              <p className="mt-0.5 text-xs text-ink/40">按收款时间统计，含今日</p>
            </div>
            <Link to="/merchant/reports" className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">
              查看完整报表 <ArrowUpRight size={13} />
            </Link>
          </div>
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trend} margin={{ top: 8, right: 6, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="dashRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#D85A2B" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#D85A2B" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E0D4" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgba(33,26,20,0.4)' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: 'rgba(33,26,20,0.4)' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `¥${Math.round(v / 100)}`}
                />
                <Tooltip
                  cursor={{ stroke: '#D85A2B', strokeDasharray: '4 4' }}
                  contentStyle={{ borderRadius: 14, border: '1px solid #E8E0D4', background: '#FFFDF9', fontSize: 12, boxShadow: '0 8px 24px rgba(33,26,20,0.1)' }}
                  formatter={(value: any, _name: any, props: any) => [
                    `${money(Number(value))} · ${props?.payload?.orderCount ?? 0} 单`,
                    '营业额',
                  ]}
                  labelFormatter={(label) => `${label}`}
                />
                <Area type="monotone" dataKey="revenueCents" stroke="#D85A2B" strokeWidth={2.2} fill="url(#dashRevenue)" dot={{ r: 3, fill: '#D85A2B', strokeWidth: 0 }} activeDot={{ r: 5 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center">
            {data.trend.map((t) => (
              <div key={t.date} className="rounded-lg px-1 py-1">
                <div className={cn('mx-auto h-1 rounded-full', t.revenueCents === maxTrend && t.revenueCents > 0 ? 'w-7 bg-brand' : 'w-4 bg-line')} />
                <p className="mt-1.5 truncate text-[10px] text-ink/40">{t.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 热销菜品 */}
        <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-serif text-[17px] font-bold text-ink">今日热销</h2>
              <p className="mt-0.5 text-xs text-ink/40">按销量排序 Top 5</p>
            </div>
          </div>
          {data.topDishes.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink/40">今日还没有售出菜品</div>
          ) : (
            <div className="space-y-3">
              {data.topDishes.map((d, i) => (
                <div key={d.dishName} className="flex items-center gap-3">
                  <span
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-serif text-xs font-bold',
                      i === 0 ? 'bg-brand text-white' : i === 1 ? 'bg-brand/15 text-brand-dark' : 'bg-cream text-ink/40',
                    )}
                  >
                    {i + 1}
                  </span>
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-cream-deep">
                    {d.image ? (
                      <img src={d.image} alt={d.dishName} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-serif text-sm text-ink/25">{d.dishName.slice(0, 1)}</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-ink">{d.dishName}</p>
                    <p className="text-[11px] text-ink/40">售出 {d.quantity} 份</p>
                  </div>
                  <span className="shrink-0 text-[13px] font-semibold tabular text-ink/75">{money(d.amountCents)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* 最近订单 */}
        <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-[17px] font-bold text-ink">最近订单</h2>
            <Link to="/merchant/orders" className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">
              全部订单 <ArrowUpRight size={13} />
            </Link>
          </div>
          {data.recentOrders.length === 0 ? (
            <EmptyState icon={<ReceiptText size={22} />} title="暂无订单" description="顾客扫码下单后会显示在这里" className="py-8" />
          ) : (
            <div className="divide-y divide-line/70">
              {data.recentOrders.map((o: Order) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setDetailId(o.id)}
                  className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-cream/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-ink">{o.orderNo}</span>
                      <OrderStatusBadge status={o.status} />
                    </div>
                    <p className="mt-1 truncate text-xs text-ink/45">
                      {o.orderType === 'dine_in' ? `${o.tableName} 桌` : `自取${o.customerName ? ` · ${o.customerName}` : ''}`}
                      {' · '}
                      {o.items
                        .slice(0, 2)
                        .map((it) => `${it.dishName}×${it.quantity}`)
                        .join('、')}
                      {o.items.length > 2 ? ' 等' : ''}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular text-ink">{money(o.totalCents)}</p>
                    <p className="mt-0.5 text-[11px] text-ink/35">{formatTime(o.createdAt)}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 服务呼叫 + 桌台 */}
        <div className="space-y-4">
          <section id="requests" className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-[17px] font-bold text-ink">服务呼叫</h2>
              <Badge tone={data.pendingRequests.length ? 'brand' : 'gray'}>{data.pendingRequests.length} 条待处理</Badge>
            </div>
            {data.pendingRequests.length === 0 ? (
              <div className="rounded-2xl bg-cream/60 py-7 text-center text-xs text-ink/40">暂无顾客呼叫</div>
            ) : (
              <div className="space-y-2">
                {data.pendingRequests.slice(0, 4).map((r) => (
                  <div key={r.id} className="flex items-center gap-2.5 rounded-2xl border border-line bg-white px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 font-serif text-xs font-bold text-brand-dark">
                      {r.tableName || '桌'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-ink">{REQUEST_LABEL[r.type] || r.type}</p>
                      <p className="truncate text-[11px] text-ink/40">
                        {r.note ? `${r.note} · ` : ''}
                        {relativeTime(r.createdAt)}
                      </p>
                    </div>
                    <Button size="xs" variant="outline" loading={handlingReq === r.id} onClick={() => handleRequest(r.id)}>
                      处理
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-[17px] font-bold text-ink">桌台状态</h2>
              <Link to="/merchant/cashier" className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">
                收银台 <ArrowUpRight size={13} />
              </Link>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {data.tables.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigate('/merchant/cashier', { state: { tableId: t.id } })}
                  className={cn(
                    'flex flex-col items-center justify-center rounded-xl py-2 text-[11px] font-semibold transition hover:scale-[1.03]',
                    t.state === 'dining'
                      ? 'bg-brand text-white shadow-sm shadow-brand/25'
                      : t.state === 'billing'
                        ? 'bg-[#B98532] text-white'
                        : 'bg-cream text-ink/45 hover:bg-cream-deep',
                  )}
                  title={t.name}
                >
                  {t.name}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-4 text-[10px] text-ink/40">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-cream-deep" /> 空闲</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-brand" /> 用餐中</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#B98532]" /> 待结账</span>
            </div>
          </section>
        </div>
      </div>

      <OrderDetailModal
        orderId={detailId}
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        onChanged={() => load(true)}
      />
    </div>
  );
}
