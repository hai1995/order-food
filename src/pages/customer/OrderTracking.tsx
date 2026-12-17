import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Check,
  ChefHat,
  Clock,
  Phone,
  Plus,
  ReceiptText,
  RefreshCw,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Order, PublicStore } from '@shared/types';
import { api } from '../../lib/api';
import { formatDateTime, formatTime, money } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Button, ConfirmDialog, FullPageLoader, Modal } from '../../components/ui';
import { StoreStamp } from '../../components/Logo';
import { ServiceSheet } from '../../components/customer/ServiceSheet';

interface OrderResponse {
  order: Order;
  store: PublicStore;
}

const STEPS: { key: string; label: string; desc: string }[] = [
  { key: 'pending', label: '已下单', desc: '等待商家接单' },
  { key: 'preparing', label: '制作中', desc: '厨师正在现做' },
  { key: 'ready', label: '待上菜', desc: '马上为您端上' },
  { key: 'completed', label: '已完成', desc: '祝您用餐愉快' },
];

function stepIndex(order: Order): number {
  switch (order.status) {
    case 'pending':
      return 0;
    case 'preparing':
      return 1;
    case 'ready':
      return 2;
    case 'completed':
      return 3;
    default:
      return -1;
  }
}

export function OrderTracking() {
  const { orderNo } = useParams<{ orderNo: string }>();
  const [search] = useSearchParams();
  const token = search.get('token') || '';
  const tableToken = search.get('tableToken') || '';
  const slug = search.get('slug') || '';
  const navigate = useNavigate();
  const toast = useToast();

  const [order, setOrder] = useState<Order | null>(null);
  const [store, setStore] = useState<PublicStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<'wechat' | 'alipay'>('wechat');
  const [paying, setPaying] = useState(false);
  const [payDone, setPayDone] = useState(false);
  const [payError, setPayError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const prevStatus = useRef<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(
    async (silent = false) => {
      if (!orderNo || !token) {
        setError('订单凭证缺失，请重新扫码下单');
        setLoading(false);
        return;
      }
      if (!silent) setRefreshing(true);
      try {
        const res = await api<OrderResponse>(`/api/public/orders/${encodeURIComponent(orderNo)}?token=${encodeURIComponent(token)}`);
        if (prevStatus.current && prevStatus.current !== res.order.status) {
          if (res.order.status === 'preparing') toast.info('商家已接单，厨师开始制作啦');
          if (res.order.status === 'ready') toast.success('您的菜已做好，服务员马上上菜');
          if (res.order.status === 'completed') toast.info('订单已完成，祝您用餐愉快');
          if (res.order.status === 'cancelled') toast.info('订单已取消');
        }
        prevStatus.current = res.order.status;
        setOrder(res.order);
        setStore(res.store);
        setError('');
      } catch (err: any) {
        if (!silent) setError(err?.message || '订单加载失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orderNo, token, toast],
  );

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNo, token]);

  useEffect(() => {
    if (!order) return;
    const shouldPoll = ['pending_payment', 'pending', 'preparing', 'ready'].includes(order.status);
    if (!shouldPoll) return;
    const timer = window.setInterval(() => load(true), 3500);
    return () => window.clearInterval(timer);
  }, [order?.status, load]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const elapsed = useMemo(() => {
    if (!order) return '';
    const start = new Date(order.acceptedAt || order.createdAt).getTime();
    const end = order.completedAt || order.cancelledAt ? new Date(order.completedAt || order.cancelledAt!).getTime() : now;
    const mins = Math.max(0, Math.floor((end - start) / 60000));
    if (order.status === 'pending') return '等待商家接单';
    return mins < 1 ? '刚刚' : `已等待 ${mins} 分钟`;
  }, [order, now]);

  const remainSec = useMemo(() => {
    if (!order || order.status !== 'pending_payment') return 0;
    const expireAt = new Date(order.createdAt).getTime() + 15 * 60 * 1000;
    return Math.max(0, Math.floor((expireAt - now) / 1000));
  }, [order, now]);

  async function pay() {
    if (!order || paying) return;
    setPaying(true);
    setPayError('');
    try {
      await new Promise((r) => setTimeout(r, 600));
      await api(`/api/public/orders/${order.orderNo}/pay`, {
        method: 'POST',
        body: { token, method: payMethod },
      });
      setPayDone(true);
      window.setTimeout(() => {
        setPayOpen(false);
        setPayDone(false);
        load(true);
      }, 800);
    } catch (err: any) {
      setPayError(err?.message || '支付失败，请重试');
    } finally {
      setPaying(false);
    }
  }

  async function cancelOrder() {
    if (!order) return;
    setCancelling(true);
    try {
      await api(`/api/public/orders/${order.orderNo}/cancel`, { method: 'POST', body: { token } });
      setCancelOpen(false);
      toast.success('订单已取消');
      load(true);
    } catch (err: any) {
      toast.error(err?.message || '取消失败');
    } finally {
      setCancelling(false);
    }
  }

  const menuPath = tableToken ? `/t/${tableToken}` : slug ? `/s/${slug}` : '/';

  if (loading) return <FullPageLoader label="正在查询订单…" />;

  if (!order || error) {
    return (
      <div className="paper-bg flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-cream-deep text-ink/35">
          <ReceiptText size={28} />
        </span>
        <h1 className="mt-5 font-serif text-xl font-bold text-ink">未找到订单</h1>
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-ink/50">{error || '订单凭证无效或已过期，请联系服务员协助查询。'}</p>
        <Link to="/" className="mt-5">
          <Button variant="outline">返回首页</Button>
        </Link>
      </div>
    );
  }

  const idx = stepIndex(order);
  const cancelled = order.status === 'cancelled';
  const pendingPay = order.status === 'pending_payment';
  const unpaid = order.paymentStatus === 'unpaid' && !pendingPay && !cancelled;
  const isPayLater = order.paymentMethod === 'pay_later';
  const activeSteps = STEPS.slice(0, order.orderType === 'takeaway' ? 3 : 4).map((s, i) => {
    if (order.orderType === 'takeaway' && i === 2) return { ...s, label: '待取餐', desc: '请到前台取餐' };
    return s;
  });

  const couponDiscount = order.discountCents;

  return (
    <div className="paper-bg min-h-dvh pb-10">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-cream/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => navigate(menuPath)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink/65 transition hover:bg-ink/[0.06]"
            aria-label="返回菜单"
          >
            <ArrowLeft size={19} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-[17px] font-bold leading-tight text-ink">订单详情</h1>
            <p className="truncate text-[11px] text-ink/45">
              {store?.name} · {order.orderType === 'dine_in' ? `堂食 ${order.tableName}` : '到店自取'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => load()}
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink/55 transition hover:bg-ink/[0.06]"
            aria-label="刷新订单"
          >
            <RefreshCw size={16} className={cn(refreshing && 'animate-spin')} />
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {/* 状态主卡片 */}
        <section
          className={cn(
            'relative overflow-hidden rounded-3xl p-5 text-cream shadow-lg shadow-ink/10',
            cancelled ? 'bg-ink/75' : pendingPay ? 'bg-[#8A5C15]' : 'bg-ink',
          )}
        >
          <div className="relative z-10 flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-cream/55">
                {pendingPay ? <Clock size={13} /> : cancelled ? <X size={13} /> : <UtensilsCrossed size={13} />}
                {pendingPay
                  ? '等待支付'
                  : cancelled
                    ? '订单已取消'
                    : order.status === 'completed'
                      ? '订单已完成'
                      : order.status === 'ready'
                        ? '请稍候，马上上菜'
                        : order.status === 'preparing'
                          ? '现点现做中'
                          : '已通知商家'}
              </div>
              <h2 className="mt-2 font-serif text-2xl font-bold">
                {pendingPay
                  ? '请完成支付'
                  : cancelled
                    ? '很抱歉，订单已取消'
                    : order.orderType === 'takeaway'
                      ? order.status === 'ready'
                        ? '请到前台取餐'
                        : order.status === 'completed'
                          ? '已取餐，欢迎再来'
                          : '正在为您准备'
                      : order.status === 'completed'
                        ? '祝您用餐愉快'
                        : order.status === 'ready'
                          ? '您的餐已备好'
                          : order.status === 'preparing'
                            ? '厨师正在为您现做'
                            : '订单已送到后厨'}
              </h2>
              <p className="mt-1.5 text-[13px] text-cream/65">
                {cancelled
                  ? order.cancelReason || '如需帮助请联系服务员'
                  : pendingPay
                    ? remainSec > 0
                      ? `请在 ${Math.floor(remainSec / 60)} 分 ${String(remainSec % 60).padStart(2, '0')} 秒内完成支付，超时订单将自动取消`
                      : '支付已超时，订单即将自动取消'
                    : elapsed}
              </p>
            </div>
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 backdrop-blur">
              {pendingPay ? (
                <ReceiptText size={26} />
              ) : order.status === 'preparing' ? (
                <ChefHat size={26} />
              ) : order.status === 'ready' ? (
                <Bell size={26} className="animate-float" />
              ) : (
                <Check size={28} />
              )}
            </span>
          </div>

          <div className="relative z-10 mt-5 flex items-baseline justify-between border-t border-white/10 pt-4">
            <div>
              <p className="text-[11px] text-cream/50">订单号</p>
              <p className="mt-0.5 font-mono text-sm font-semibold tracking-wide">{order.orderNo}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-cream/50">{unpaid ? '待支付金额' : '订单金额'}</p>
              <p className="mt-0.5 font-serif text-2xl font-bold tabular">{money(order.totalCents)}</p>
            </div>
          </div>

          {!cancelled && !pendingPay && (
            <div className="relative z-10 mt-5 grid gap-2" style={{ gridTemplateColumns: `repeat(${activeSteps.length}, minmax(0, 1fr))` }}>
              {activeSteps.map((step, i) => {
                const reached = idx >= i;
                const current = idx === i && order.status !== 'completed';
                return (
                  <div key={step.key} className="text-center">
                    <div className="relative flex items-center justify-center">
                      {i > 0 && (
                        <span className={cn('absolute right-1/2 top-1/2 h-[2px] w-full -translate-y-1/2', reached ? 'bg-brand' : 'bg-white/15')} />
                      )}
                      <span
                        className={cn(
                          'relative z-10 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition-all',
                          reached ? 'bg-brand text-white' : 'bg-white/15 text-cream/50',
                          current && 'ring-4 ring-brand/30',
                        )}
                      >
                        {reached ? <Check size={13} strokeWidth={3} /> : i + 1}
                      </span>
                    </div>
                    <p className={cn('mt-2 text-[11px] font-medium', reached ? 'text-cream' : 'text-cream/40')}>{step.label}</p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 待支付操作 */}
        {pendingPay && (
          <section className="rounded-2xl border border-[#EFDFB7] bg-[#FBF7EC] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#8A5C15]">
              <Clock size={16} /> 订单尚未支付，后厨还未开始制作
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink/55">
              完成支付后订单会立即发送至后厨。若暂时无法支付，可直接取消订单重新下单。
            </p>
            <div className="mt-3.5 flex gap-2.5">
              <Button className="flex-1" onClick={() => setPayOpen(true)}>
                立即支付 {money(order.totalCents)}
              </Button>
              <Button variant="outline" onClick={() => setCancelOpen(true)}>
                取消订单
              </Button>
            </div>
          </section>
        )}

        {/* 待收款提示 */}
        {unpaid && (
          <section className="flex items-start gap-3 rounded-2xl border border-[#EFDFB7] bg-[#FBF7EC] p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#B98532]/15 text-[#94631A]">
              <ReceiptText size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">
                {isPayLater ? '本单为餐后付款' : '本单尚未收款'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink/55">
                {order.status === 'completed'
                  ? `本单共 ${money(order.totalCents)}，请前往收银台结账，或点击下方“呼叫服务”请服务员协助。`
                  : '用餐结束后请前往收银台或联系服务员结账，支持现金、微信、支付宝与银行卡。'}
              </p>
            </div>
          </section>
        )}

        {/* 已支付提示 */}
        {order.paymentStatus === 'paid' && !cancelled && (
          <section className="flex items-center gap-3 rounded-2xl border border-[#C8E0D2] bg-[#EEF6F1] px-4 py-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-jade text-white">
              <Check size={16} strokeWidth={3} />
            </span>
            <div className="text-xs leading-relaxed text-[#24553e]">
              <p className="font-semibold">已在线支付 {money(order.totalCents)}</p>
              <p className="opacity-75">支付时间 {formatDateTime(order.paidAt)}</p>
            </div>
          </section>
        )}

        {/* 快捷操作 */}
        {!pendingPay && !cancelled && (
          <div className="grid grid-cols-3 gap-2.5">
            {tableToken && (
              <button
                type="button"
                onClick={() => navigate(`/t/${tableToken}`)}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-paper py-3.5 text-xs font-medium text-ink/70 transition hover:border-brand/40 hover:text-brand"
              >
                <Plus size={18} /> 加菜
              </button>
            )}
            {tableToken && (
              <button
                type="button"
                onClick={() => setServiceOpen(true)}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-paper py-3.5 text-xs font-medium text-ink/70 transition hover:border-brand/40 hover:text-brand"
              >
                <Bell size={18} /> 呼叫服务
              </button>
            )}
            {store?.phone && (
              <a
                href={`tel:${store.phone.replace(/\s/g, '')}`}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-paper py-3.5 text-xs font-medium text-ink/70 transition hover:border-brand/40 hover:text-brand"
              >
                <Phone size={18} /> 联系商家
              </a>
            )}
          </div>
        )}

        {/* 菜品明细 */}
        <section className="rounded-2xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03]">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-base font-bold text-ink">
              {order.orderType === 'takeaway' && order.customerName ? `${order.customerName} 的订单` : '菜品明细'}
            </h2>
            <span className="text-xs text-ink/40">共 {order.items.reduce((s, i) => s + i.quantity, 0)} 份</span>
          </div>
          <div className="space-y-3">
            {order.items.map((item) => (
              <div key={item.id} className="flex items-start gap-3">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-cream-deep">
                  {item.image ? (
                    <img src={item.image} alt={item.dishName} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-serif text-base text-ink/25">
                      {item.dishName.slice(0, 1)}
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">{item.dishName}</h3>
                    <span className="shrink-0 text-sm font-semibold tabular text-ink">{money(item.subtotalCents)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-ink/45">
                    {item.specText || '标准份'}
                    {item.note ? ` · 备注：${item.note}` : ''}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink/35 tabular">
                    {money(item.unitPriceCents)} × {item.quantity}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-2 border-t border-dashed border-line pt-3.5 text-[13px]">
            <div className="flex justify-between text-ink/55">
              <span>商品小计</span>
              <span className="tabular text-ink/75">{money(order.subtotalCents)}</span>
            </div>
            {couponDiscount > 0 && (
              <div className="flex justify-between text-brand-dark">
                <span>优惠券{order.couponTitle ? ` · ${order.couponTitle}` : ''}</span>
                <span className="tabular">-{money(couponDiscount)}</span>
              </div>
            )}
            {order.packingFeeCents > 0 && (
              <div className="flex justify-between text-ink/55">
                <span>打包费</span>
                <span className="tabular text-ink/75">+{money(order.packingFeeCents)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between pt-1.5">
              <span className="font-medium text-ink">合计</span>
              <span className="font-serif text-xl font-bold text-brand tabular">{money(order.totalCents)}</span>
            </div>
          </div>
        </section>

        {/* 订单信息 */}
        <section className="rounded-2xl border border-line bg-paper p-4 text-[13px] shadow-sm shadow-ink/[0.03]">
          <h2 className="mb-3 font-serif text-base font-bold text-ink">订单信息</h2>
          <dl className="space-y-2.5">
            <div className="flex justify-between gap-4">
              <dt className="text-ink/45">订单编号</dt>
              <dd className="font-mono text-ink/80">{order.orderNo}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink/45">下单时间</dt>
              <dd className="text-ink/80">{formatDateTime(order.createdAt)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink/45">就餐方式</dt>
              <dd className="text-ink/80">
                {order.orderType === 'dine_in' ? `堂食 · ${order.tableName} 桌` : '到店自取'}
                {order.dinnerCount ? ` · ${order.dinnerCount} 位` : ''}
              </dd>
            </div>
            {order.note && (
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-ink/45">订单备注</dt>
                <dd className="text-right text-ink/80">{order.note}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-ink/45">状态更新</dt>
              <dd className="text-ink/80">{formatTime(order.updatedAt)}</dd>
            </div>
          </dl>
        </section>

        {store && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-paper px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <StoreStamp name={store.name} size={36} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{store.name}</p>
                <p className="truncate text-[11px] text-ink/45">{store.address}</p>
              </div>
            </div>
            <Link to={menuPath} className="shrink-0 text-xs font-medium text-brand hover:underline">
              再来一单
            </Link>
          </div>
        )}

        <p className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-ink/35">
          <Store size={12} /> 页面会自动刷新订单状态，无需手动操作
        </p>
      </div>

      {/* 支付弹层 */}
      <Modal
        open={payOpen}
        onClose={() => {
          if (!paying && !payDone) setPayOpen(false);
        }}
        size="sm"
        hideClose={paying || payDone}
        title={payDone ? undefined : '确认支付'}
        footer={
          payDone ? undefined : (
            <div className="flex w-full flex-col gap-2">
              <Button size="lg" onClick={pay} loading={paying} className="w-full">
                {paying ? '支付处理中…' : `确认支付 ${money(order.totalCents)}`}
              </Button>
              <Button variant="ghost" size="sm" disabled={paying} onClick={() => setPayOpen(false)} className="w-full">
                稍后支付
              </Button>
            </div>
          )
        }
      >
        {payDone ? (
          <div className="flex flex-col items-center py-7 text-center">
            <span className="animate-check flex h-16 w-16 items-center justify-center rounded-full bg-jade text-white">
              <Check size={32} strokeWidth={2.5} />
            </span>
            <h3 className="mt-4 font-serif text-xl font-bold text-ink">支付成功</h3>
            <p className="mt-1 text-sm text-ink/50">订单已发送至后厨，正在为您刷新…</p>
            <p className="mt-3 font-serif text-2xl font-bold text-ink tabular">{money(order.totalCents)}</p>
          </div>
        ) : (
          <div>
            <div className="space-y-2.5">
              {[
                { value: 'wechat' as const, label: '微信支付', mark: '微', cls: 'bg-[#1FA35A]' },
                { value: 'alipay' as const, label: '支付宝', mark: '支', cls: 'bg-[#1677FF]' },
              ].map((opt) => {
                const active = payMethod === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPayMethod(opt.value)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition',
                      active ? 'border-brand bg-brand/[0.045]' : 'border-line bg-white hover:border-ink/25',
                    )}
                  >
                    <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-white', opt.cls)}>
                      {opt.mark}
                    </span>
                    <span className="flex-1 text-sm font-semibold text-ink">{opt.label}</span>
                    <span
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-full border',
                        active ? 'border-brand bg-brand text-white' : 'border-line',
                      )}
                    >
                      {active && <Check size={12} strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 rounded-2xl border border-dashed border-line bg-cream/60 px-4 py-3 text-center">
              <p className="text-xs font-medium text-ink/65">演示支付环境</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink/40">
                点击确认即模拟支付成功，不会产生真实扣款。
              </p>
            </div>
            {payError && <p className="mt-3 rounded-xl bg-[#FBEAE7] px-3.5 py-2.5 text-xs font-medium text-[#A63727]">{payError}</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={cancelOrder}
        title="确认取消订单？"
        description="取消后已选菜品将失效，如需用餐需要重新下单。"
        confirmText="确认取消"
        cancelText="再想想"
        tone="danger"
        loading={cancelling}
      />

      {tableToken && (
        <ServiceSheet
          open={serviceOpen}
          onClose={() => setServiceOpen(false)}
          tableToken={tableToken}
          tableName={order.tableName}
          orderNo={order.orderNo}
        />
      )}
    </div>
  );
}
