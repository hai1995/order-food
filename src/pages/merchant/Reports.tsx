import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarDays, Clock, Download, RefreshCw, TrendingUp } from 'lucide-react';
import type { ReportData } from '@shared/types';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { localDateInput, money } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Button, EmptyState, Input, PageLoader } from '../../components/ui';

type RangeKey = 'today' | '7d' | '30d' | 'custom';

const RANGES: { value: RangeKey; label: string }[] = [
  { value: 'today', label: '今日' },
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
  { value: 'custom', label: '自定义' },
];

const PIE_COLORS = ['#D85A2B', '#2F6B4F', '#C69A54', '#356091', '#A6785A', '#B98532', '#7B6A5A'];

function shortDate(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function Reports() {
  const { activeStoreId } = useAuth();
  const toast = useToast();
  const [range, setRange] = useState<RangeKey>('7d');
  const [from, setFrom] = useState(() => localDateInput(new Date(Date.now() - 6 * 86400000)));
  const [to, setTo] = useState(() => localDateInput());
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!activeStoreId) return;
      if (range === 'custom' && (!from || !to)) {
        toast.error('请选择开始与结束日期');
        return;
      }
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams({ range });
        if (range === 'custom') {
          params.set('from', from);
          params.set('to', to);
        }
        const res = await api<ReportData>(`/api/merchant/reports?${params.toString()}`, { storeId: activeStoreId });
        setData(res);
      } catch (err: any) {
        toast.error(err?.message || '报表加载失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeStoreId, range, from, to, toast],
  );

  useEffect(() => {
    if (range === 'custom') return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStoreId, range]);

  useEffect(() => {
    setData(null);
  }, [activeStoreId]);

  const periodLabel = useMemo(() => {
    if (!data) return '';
    const a = new Date(data.from);
    const b = new Date(data.to);
    return `${a.getFullYear()}/${a.getMonth() + 1}/${a.getDate()} - ${b.getFullYear()}/${b.getMonth() + 1}/${b.getDate()}`;
  }, [data]);

  function exportCsv() {
    if (!data) return;
    const rows: string[][] = [
      ['统计区间', periodLabel],
      ['营业额(元)', (data.summary.revenueCents / 100).toFixed(2)],
      ['订单数', String(data.summary.orderCount)],
      ['客单价(元)', (data.summary.avgTicketCents / 100).toFixed(2)],
      ['优惠金额(元)', (data.summary.discountCents / 100).toFixed(2)],
      ['退款金额(元)', (data.summary.refundCents / 100).toFixed(2)],
      ['待收款(元)', (data.summary.unpaidCents / 100).toFixed(2)],
      [],
      ['日期', '营业额(元)', '订单数'],
      ...data.trend.map((t) => [t.date, (t.revenueCents / 100).toFixed(2), String(t.orderCount)]),
      [],
      ['支付方式', '金额(元)', '笔数'],
      ...data.paymentMix.map((p) => [p.label, (p.amountCents / 100).toFixed(2), String(p.count)]),
      [],
      ['热销菜品', '销量', '销售额(元)'],
      ...data.topDishes.map((d) => [d.dishName, String(d.quantity), (d.amountCents / 100).toFixed(2)]),
    ];
    const csv = '\ufeff' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `经营报表-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('报表已导出 CSV');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold text-ink">经营报表</h1>
          <p className="mt-1 text-[13px] text-ink/50">按收款时间统计营业额，支持按日、时段、支付方式与菜品维度分析。</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => load(true)} loading={refreshing}>
            {!refreshing && <RefreshCw size={14} />} 刷新
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!data}>
            <Download size={14} /> 导出 CSV
          </Button>
        </div>
      </div>

      {/* 筛选 */}
      <div className="flex flex-wrap items-center gap-2 rounded-3xl border border-line bg-paper p-3 shadow-sm sm:p-4">
        <div className="flex rounded-xl bg-cream p-1">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setRange(r.value)}
              className={cn(
                'rounded-lg px-3.5 py-1.5 text-xs font-medium transition',
                range === r.value ? 'bg-ink text-cream shadow-sm' : 'text-ink/55 hover:text-ink',
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="!w-auto !py-2 text-xs" />
            <span className="text-xs text-ink/40">至</span>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="!w-auto !py-2 text-xs" />
            <Button size="sm" onClick={() => load()}>
              查询
            </Button>
          </div>
        )}
        {data && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-ink/40">
            <CalendarDays size={13} /> {periodLabel}
          </span>
        )}
      </div>

      {loading && !data ? (
        <PageLoader label="正在生成报表…" />
      ) : !data ? (
        <EmptyState icon={<TrendingUp size={24} />} title="暂无报表数据" action={<Button onClick={() => load()}>重新加载</Button>} />
      ) : (
        <>
          {/* 汇总指标 */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <div className="rounded-2xl bg-ink p-4 text-cream shadow-lg shadow-ink/10 xl:col-span-2">
              <p className="text-xs text-cream/55">营业额</p>
              <p className="mt-2 font-serif text-[28px] font-bold leading-none tabular">{money(data.summary.revenueCents)}</p>
              <p className="mt-2 text-[11px] text-cream/45">含在线支付与收银收款，已扣除退款</p>
            </div>
            <div className="rounded-2xl border border-line bg-paper p-4">
              <p className="text-xs text-ink/45">订单数</p>
              <p className="mt-2 font-serif text-2xl font-bold text-ink tabular">{data.summary.orderCount}</p>
              <p className="mt-1 text-[11px] text-ink/35">不含已取消 / 待支付</p>
            </div>
            <div className="rounded-2xl border border-line bg-paper p-4">
              <p className="text-xs text-ink/45">客单价</p>
              <p className="mt-2 font-serif text-2xl font-bold text-ink tabular">{money(data.summary.avgTicketCents)}</p>
              <p className="mt-1 text-[11px] text-ink/35">订单平均消费</p>
            </div>
            <div className="rounded-2xl border border-line bg-paper p-4">
              <p className="text-xs text-ink/45">优惠金额</p>
              <p className="mt-2 font-serif text-2xl font-bold text-brand tabular">{money(data.summary.discountCents)}</p>
              <p className="mt-1 text-[11px] text-ink/35">优惠券抵扣</p>
            </div>
            <div className="rounded-2xl border border-line bg-paper p-4">
              <p className="text-xs text-ink/45">退款金额</p>
              <p className="mt-2 font-serif text-2xl font-bold text-ink tabular">{money(data.summary.refundCents)}</p>
              <p className="mt-1 text-[11px] text-ink/35">取消订单退款</p>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            {/* 趋势 */}
            <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm sm:p-5 xl:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-[17px] font-bold text-ink">营业额趋势</h2>
                  <p className="mt-0.5 text-xs text-ink/40">按日汇总收款金额与订单数</p>
                </div>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.trend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="repRevenue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D85A2B" stopOpacity={0.26} />
                        <stop offset="100%" stopColor="#D85A2B" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E0D4" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: 'rgba(33,26,20,0.4)' }}
                      axisLine={false}
                      tickLine={false}
                      interval={data.trend.length > 14 ? Math.ceil(data.trend.length / 10) : 0}
                    />
                    <YAxis tick={{ fontSize: 11, fill: 'rgba(33,26,20,0.4)' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `¥${Math.round(v / 100)}`} />
                    <Tooltip
                      contentStyle={{ borderRadius: 14, border: '1px solid #E8E0D4', background: '#FFFDF9', fontSize: 12 }}
                      formatter={(value: any, _n: any, props: any) => [`${money(Number(value))} · ${props?.payload?.orderCount ?? 0} 单`, '营业额']}
                    />
                    <Area type="monotone" dataKey="revenueCents" stroke="#D85A2B" strokeWidth={2.2} fill="url(#repRevenue)" dot={data.trend.length <= 31 ? { r: 2.5, fill: '#D85A2B', strokeWidth: 0 } : false} activeDot={{ r: 5 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* 支付方式 */}
            <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm sm:p-5">
              <h2 className="font-serif text-[17px] font-bold text-ink">支付方式构成</h2>
              <p className="mt-0.5 text-xs text-ink/40">按收款金额统计</p>
              {data.paymentMix.length === 0 ? (
                <div className="py-14 text-center text-xs text-ink/40">该时段暂无收款记录</div>
              ) : (
                <>
                  <div className="h-[180px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={data.paymentMix} dataKey="amountCents" nameKey="label" innerRadius={48} outerRadius={74} paddingAngle={3} strokeWidth={0}>
                          {data.paymentMix.map((entry, index) => (
                            <Cell key={entry.method} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{ borderRadius: 14, border: '1px solid #E8E0D4', background: '#FFFDF9', fontSize: 12 }}
                          formatter={(value: any, name: any) => [money(Number(value)), name]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-2 space-y-2">
                    {data.paymentMix.map((p, i) => {
                      const total = data.paymentMix.reduce((s, x) => s + x.amountCents, 0) || 1;
                      return (
                        <div key={p.method} className="flex items-center gap-2 text-xs">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                          <span className="text-ink/60">{p.label}</span>
                          <span className="ml-auto text-ink/40 tabular">{Math.round((p.amountCents / total) * 100)}%</span>
                          <span className="w-20 text-right font-medium text-ink/80 tabular">{money(p.amountCents)}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            {/* 时段分布 */}
            <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm sm:p-5 xl:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-[17px] font-bold text-ink">时段营业额分布</h2>
                  <p className="mt-0.5 text-xs text-ink/40">看出门店的高峰时段</p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-ink/35">
                  <Clock size={12} /> 按小时
                </span>
              </div>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.hourly} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E0D4" />
                    <XAxis dataKey="hour" tick={{ fontSize: 10, fill: 'rgba(33,26,20,0.4)' }} axisLine={false} tickLine={false} interval={1} />
                    <YAxis tick={{ fontSize: 11, fill: 'rgba(33,26,20,0.4)' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `¥${Math.round(v / 100)}`} />
                    <Tooltip
                      cursor={{ fill: 'rgba(216,90,43,0.06)' }}
                      contentStyle={{ borderRadius: 14, border: '1px solid #E8E0D4', background: '#FFFDF9', fontSize: 12 }}
                      formatter={(value: any, _n: any, props: any) => [`${money(Number(value))} · ${props?.payload?.orderCount ?? 0} 单`, '营业额']}
                    />
                    <Bar dataKey="revenueCents" fill="#D85A2B" radius={[5, 5, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* 订单类型 */}
            <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm sm:p-5">
              <h2 className="font-serif text-[17px] font-bold text-ink">订单类型</h2>
              <p className="mt-0.5 text-xs text-ink/40">堂食与到店自取占比</p>
              <div className="mt-4 space-y-4">
                {data.typeMix.map((t, i) => {
                  const totalCount = data.typeMix.reduce((s, x) => s + x.count, 0) || 1;
                  const pct = Math.round((t.count / totalCount) * 100);
                  return (
                    <div key={t.type}>
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm font-medium text-ink/75">{t.label}</span>
                        <span className="text-xs text-ink/45">
                          {t.count} 单 · {pct}%
                        </span>
                      </div>
                      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-cream">
                        <div
                          className={cn('h-full rounded-full', i === 0 ? 'bg-brand' : 'bg-jade')}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-xs font-semibold tabular text-ink/70">{money(t.amountCents)}</p>
                    </div>
                  );
                })}
                {data.typeMix.length === 0 && <div className="py-10 text-center text-xs text-ink/40">暂无数据</div>}
              </div>
            </section>
          </div>

          {/* 热销菜品 */}
          <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm sm:p-5">
            <h2 className="font-serif text-[17px] font-bold text-ink">热销菜品排行</h2>
            <p className="mt-0.5 text-xs text-ink/40">按销量排序，统计该时段内售出的菜品</p>
            {data.topDishes.length === 0 ? (
              <div className="py-12 text-center text-xs text-ink/40">该时段暂无售出菜品</div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wider text-ink/35">
                      <th className="pb-2.5 font-medium">排名</th>
                      <th className="pb-2.5 font-medium">菜品</th>
                      <th className="pb-2.5 text-right font-medium">销量</th>
                      <th className="pb-2.5 text-right font-medium">销售额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topDishes.map((d, i) => (
                      <tr key={d.dishName} className="border-b border-line/60 last:border-0">
                        <td className="py-3">
                          <span
                            className={cn(
                              'flex h-6 w-6 items-center justify-center rounded-lg font-serif text-xs font-bold',
                              i === 0 ? 'bg-brand text-white' : i === 1 ? 'bg-brand/15 text-brand-dark' : 'bg-cream text-ink/45',
                            )}
                          >
                            {i + 1}
                          </span>
                        </td>
                        <td className="py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-cream-deep">
                              {d.image ? (
                                <img src={d.image} alt={d.dishName} className="h-full w-full object-cover" />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center font-serif text-xs text-ink/25">{d.dishName.slice(0, 1)}</div>
                              )}
                            </div>
                            <span className="font-medium text-ink">{d.dishName}</span>
                          </div>
                        </td>
                        <td className="py-3 text-right tabular text-ink/70">{d.quantity} 份</td>
                        <td className="py-3 text-right font-semibold tabular text-ink">{money(d.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
