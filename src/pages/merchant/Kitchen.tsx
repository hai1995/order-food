import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  CheckCheck,
  ChefHat,
  Clock,
  LogOut,
  RefreshCw,
  Timer,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Order, OrderStatus } from '@shared/types';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatTime, money } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Button, ConfirmDialog, Modal } from '../../components/ui';
import { Logo } from '../../components/Logo';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function formatElapsed(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s >= 3600) return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

const COLUMNS: { status: OrderStatus; title: string; hint: string; accent: string; dot: string }[] = [
  { status: 'pending', title: '待接单', hint: '新订单请尽快确认', accent: 'text-[#F09062]', dot: 'bg-[#F09062]' },
  { status: 'preparing', title: '制作中', hint: '点击出餐后进入待上菜', accent: 'text-[#7FA9D8]', dot: 'bg-[#7FA9D8]' },
  { status: 'ready', title: '待上菜 / 取餐', hint: '已完成请点击完成', accent: 'text-[#7FBF9A]', dot: 'bg-[#7FBF9A]' },
];

export function Kitchen() {
  const { activeStoreId, membership, role, user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actingId, setActingId] = useState<number | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [newIds, setNewIds] = useState<Set<number>>(new Set());
  const [rejectOrder, setRejectOrder] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const seenRef = useRef<Set<number> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;

  const playChime = useCallback(() => {
    if (!soundOnRef.current) return;
    try {
      const AC: typeof AudioContext | undefined =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AC();
      const ctx = audioCtxRef.current;
      ctx.resume();
      const t0 = ctx.currentTime;
      [880, 1174.66, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, t0 + i * 0.19);
        gain.gain.linearRampToValueAtTime(0.22, t0 + i * 0.19 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.19 + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0 + i * 0.19);
        osc.stop(t0 + i * 0.19 + 0.34);
      });
    } catch {
      // 静默忽略音频错误
    }
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!activeStoreId) return;
      if (silent) setRefreshing(true);
      try {
        const res = await api<{ orders: Order[] }>('/api/merchant/orders?range=all', { storeId: activeStoreId });
        const active = res.orders.filter((o) => ['pending', 'preparing', 'ready'].includes(o.status));
        // 新订单提示音
        const pendingIds = active.filter((o) => o.status === 'pending').map((o) => o.id);
        if (seenRef.current) {
          const fresh = pendingIds.filter((id) => !seenRef.current!.has(id));
          if (fresh.length > 0) {
            playChime();
            setNewIds((prev) => new Set([...prev, ...fresh]));
            window.setTimeout(() => {
              setNewIds((prev) => {
                const next = new Set(prev);
                fresh.forEach((id) => next.delete(id));
                return next;
              });
            }, 15000);
          }
        }
        seenRef.current = new Set([...pendingIds, ...active.map((o) => o.id)]);
        setOrders(active);
      } catch (err: any) {
        if (!silent) toast.error(err?.message || '后厨订单加载失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeStoreId, playChime, toast],
  );

  useEffect(() => {
    seenRef.current = null;
    setOrders([]);
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStoreId]);

  useEffect(() => {
    const timer = window.setInterval(() => load(true), 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // 解锁浏览器音频（首次点击任意位置）
  useEffect(() => {
    const unlock = () => {
      try {
        if (!audioCtxRef.current) {
          const AC: typeof AudioContext | undefined = window.AudioContext || (window as any).webkitAudioContext;
          if (AC) audioCtxRef.current = new AC();
        }
        audioCtxRef.current?.resume();
      } catch {
        // ignore
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const grouped = useMemo(() => {
    const map: Record<string, Order[]> = { pending: [], preparing: [], ready: [] };
    for (const o of orders) {
      if (map[o.status]) map[o.status].push(o);
    }
    // 待接单/制作中：最早的排最前（先做先出）；待上菜：最新在前
    map.pending.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    map.preparing.sort((a, b) => new Date(a.acceptedAt || a.createdAt).getTime() - new Date(b.acceptedAt || b.createdAt).getTime());
    map.ready.sort((a, b) => new Date(b.readyAt || b.createdAt).getTime() - new Date(a.readyAt || a.createdAt).getTime());
    return map;
  }, [orders]);

  async function transition(order: Order, target: OrderStatus) {
    if (!activeStoreId) return;
    setActingId(order.id);
    try {
      await api(`/api/merchant/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status: target },
        storeId: activeStoreId,
      });
      setOrders((prev) =>
        target === 'completed'
          ? prev.filter((o) => o.id !== order.id)
          : prev.map((o) => (o.id === order.id ? { ...o, status: target } : o)),
      );
      if (target === 'preparing') {
        setNewIds((prev) => {
          const next = new Set(prev);
          next.delete(order.id);
          return next;
        });
      }
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setActingId(null);
    }
  }

  async function submitReject() {
    if (!rejectOrder || !activeStoreId) return;
    setRejecting(true);
    try {
      await api(`/api/merchant/orders/${rejectOrder.id}/status`, {
        method: 'PATCH',
        body: { status: 'cancelled', reason: rejectReason || '后厨拒单/菜品售罄' },
        storeId: activeStoreId,
      });
      setOrders((prev) => prev.filter((o) => o.id !== rejectOrder.id));
      toast.info(`已取消订单 ${rejectOrder.orderNo}`);
      setRejectOrder(null);
      setRejectReason('');
    } catch (err: any) {
      toast.error(err?.message || '取消失败');
    } finally {
      setRejecting(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/merchant/login', { replace: true });
  }

  const totalPending = grouped.pending.length;

  return (
    <div className="min-h-dvh bg-[#120f0c] text-cream">
      {/* 顶栏 */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#17130f]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-4 sm:px-6">
          {role !== 'kitchen' ? (
            <Link
              to="/merchant"
              className="flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 text-xs font-medium text-cream/70 transition hover:bg-white/10 hover:text-cream"
            >
              <ArrowLeft size={15} /> 返回工作台
            </Link>
          ) : (
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06]">
              <ChefHat size={18} className="text-[#F09062]" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-serif text-[17px] font-bold leading-none">后厨出餐看板</h1>
              <span className="hidden rounded-md bg-[#F09062]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#F09062] sm:inline">KDS</span>
            </div>
            <p className="mt-1 truncate text-[11px] text-cream/40">
              {membership?.storeName} · {user?.displayName} 正在值班
            </p>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden items-center gap-3 rounded-xl bg-white/[0.05] px-3 py-1.5 text-xs text-cream/55 md:flex">
              <span className="inline-flex items-center gap-1.5">
                <Timer size={13} /> {formatTime(new Date(now).toISOString())}
              </span>
              <span className="h-3 w-px bg-white/15" />
              <span>
                待接 <b className={cn('tabular', totalPending > 0 ? 'text-[#F09062]' : 'text-cream/70')}>{grouped.pending.length}</b>
              </span>
              <span>
                制作 <b className="tabular text-[#7FA9D8]">{grouped.preparing.length}</b>
              </span>
              <span>
                待出 <b className="tabular text-[#7FBF9A]">{grouped.ready.length}</b>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSoundOn((v) => {
                  if (!v) playChime();
                  return !v;
                });
              }}
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition',
                soundOn ? 'bg-[#F09062]/15 text-[#F09062]' : 'bg-white/[0.06] text-cream/45 hover:text-cream/75',
              )}
              title={soundOn ? '关闭新订单提示音' : '开启新订单提示音'}
            >
              {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
              <span className="hidden sm:inline">{soundOn ? '提示音开' : '提示音关'}</span>
            </button>
            <button
              type="button"
              onClick={() => load(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-cream/60 transition hover:bg-white/10 hover:text-cream"
              aria-label="刷新"
            >
              <RefreshCw size={15} className={cn(refreshing && 'animate-spin')} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-cream/55 transition hover:bg-white/10 hover:text-[#F09062]"
              aria-label="退出登录"
              title="退出登录"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-32 text-cream/40">
            <ChefHat size={30} className="animate-bounce text-[#F09062]" />
            <p className="mt-4 text-sm">正在同步后厨订单…</p>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-3">
            {COLUMNS.map((col) => {
              const list = grouped[col.status] || [];
              return (
                <section key={col.status} className="min-w-0">
                  <div className="mb-3 flex items-center gap-2.5 px-1">
                    <span className={cn('h-2.5 w-2.5 rounded-full', col.dot, col.status === 'pending' && list.length > 0 && 'animate-pulse')} />
                    <h2 className={cn('font-serif text-[18px] font-bold', col.accent)}>{col.title}</h2>
                    <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-xs font-semibold tabular text-cream/70">{list.length}</span>
                    <span className="ml-auto hidden text-[11px] text-cream/30 sm:inline">{col.hint}</span>
                  </div>

                  {list.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 py-14 text-center">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.04] text-cream/25">
                        <Utensils size={20} />
                      </span>
                      <p className="mt-3 text-xs text-cream/30">
                        {col.status === 'pending' ? '暂时没有新订单' : col.status === 'preparing' ? '没有正在制作的订单' : '没有等待出餐的订单'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {list.map((o) => {
                        const startAt = o.acceptedAt || o.createdAt;
                        const seconds = Math.floor((now - new Date(startAt).getTime()) / 1000);
                        const minutes = seconds / 60;
                        const isNew = newIds.has(o.id);
                        const overdue = minutes >= 15;
                        const warning = minutes >= 10 && !overdue;
                        return (
                          <article
                            key={o.id}
                            className={cn(
                              'relative overflow-hidden rounded-2xl border bg-[#1c1713] shadow-lg shadow-black/30 transition-all',
                              isNew ? 'border-[#F09062] ring-2 ring-[#F09062]/30' : 'border-white/[0.08]',
                              overdue && 'border-[#E0665A]/70',
                            )}
                          >
                            {isNew && (
                              <div className="flex items-center gap-1.5 bg-[#F09062] px-4 py-1.5 text-[11px] font-bold text-[#1c1713]">
                                <Bell size={12} className="animate-pulse" /> NEW · 新订单
                              </div>
                            )}
                            <div className="flex items-start justify-between gap-3 px-4 pt-3.5">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={cn(
                                    'flex h-11 min-w-11 items-center justify-center rounded-xl px-2 font-serif text-lg font-bold',
                                    o.orderType === 'dine_in' ? 'bg-cream text-ink' : 'bg-[#F09062] text-[#1c1713]',
                                  )}
                                >
                                  {o.orderType === 'dine_in' ? o.tableName : '自取'}
                                </span>
                                <div>
                                  <p className="text-[13px] font-semibold text-cream/85">
                                    {o.orderType === 'dine_in' ? `${o.tableName} 桌` : '到店自取'}
                                    {o.dinnerCount ? <span className="ml-1.5 text-[11px] font-normal text-cream/40">{o.dinnerCount}位</span> : null}
                                  </p>
                                  <p className="mt-0.5 font-mono text-[10px] text-cream/35">{o.orderNo}</p>
                                </div>
                              </div>
                              <div className="text-right">
                                <div
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[15px] font-bold tabular',
                                    overdue
                                      ? 'bg-[#E0665A]/20 text-[#FF8E82]'
                                      : warning
                                        ? 'bg-[#E0A23F]/20 text-[#F3C16D]'
                                        : 'bg-white/[0.06] text-cream/70',
                                  )}
                                >
                                  <Clock size={13} />
                                  {formatElapsed(seconds)}
                                </div>
                                <p className="mt-1 text-[10px] text-cream/35">{formatTime(o.createdAt)} 下单 · {money(o.totalCents)}</p>
                              </div>
                            </div>

                            <div className="mx-4 mt-3 divide-y divide-white/[0.06] rounded-xl bg-black/20 px-3 py-1">
                              {o.items.map((item) => (
                                <div key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                                  <div className="min-w-0">
                                    <p className="text-[15px] font-semibold leading-snug text-cream">
                                      {item.dishName}
                                      {item.specText && <span className="ml-1.5 text-[12px] font-normal text-cream/50">{item.specText}</span>}
                                    </p>
                                    {item.note && (
                                      <p className="mt-1 inline-block rounded-md bg-[#F09062]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#F7A97E]">
                                        备注：{item.note}
                                      </p>
                                    )}
                                  </div>
                                  <span className="shrink-0 font-mono text-lg font-bold leading-none text-[#F09062]">×{item.quantity}</span>
                                </div>
                              ))}
                            </div>

                            {(o.note || o.customerName) && (
                              <div className="mx-4 mt-2 rounded-lg bg-[#F09062]/[0.08] px-3 py-2 text-[12px] leading-relaxed text-cream/65">
                                {o.customerName && <span className="mr-2 text-cream/45">顾客：{o.customerName}</span>}
                                {o.note && <span>整单备注：{o.note}</span>}
                              </div>
                            )}

                            <div className="flex items-center gap-2 px-4 py-3.5">
                              {col.status === 'pending' && (
                                <>
                                  {role !== 'kitchen' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectOrder(o);
                                        setRejectReason('');
                                      }}
                                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 px-3 text-[13px] font-medium text-cream/55 transition hover:border-[#E0665A]/50 hover:text-[#FF8E82]"
                                    >
                                      <Ban size={15} /> 拒单
                                    </button>
                                  )}
                                  <Button
                                    size="md"
                                    loading={actingId === o.id}
                                    onClick={() => transition(o, 'preparing')}
                                    className="h-11 flex-1 text-[15px] font-semibold"
                                  >
                                    <CheckCheck size={17} /> 接单制作
                                  </Button>
                                </>
                              )}
                              {col.status === 'preparing' && (
                                <Button
                                  size="md"
                                  variant="jade"
                                  loading={actingId === o.id}
                                  onClick={() => transition(o, 'ready')}
                                  className="h-11 flex-1 text-[15px] font-semibold"
                                >
                                  <CheckCheck size={17} /> 出餐完成
                                </Button>
                              )}
                              {col.status === 'ready' && (
                                <Button
                                  size="md"
                                  variant="outline"
                                  loading={actingId === o.id}
                                  onClick={() => transition(o, 'completed')}
                                  className="h-11 flex-1 border-white/15 bg-white/[0.06] text-[15px] font-semibold text-cream hover:border-white/25 hover:bg-white/10"
                                >
                                  <CheckCheck size={17} /> {o.orderType === 'takeaway' ? '已取餐，完成' : '已上菜，完成'}
                                </Button>
                              )}
                            </div>

                            {overdue && (
                              <div className="flex items-center gap-1.5 bg-[#E0665A]/15 px-4 py-1.5 text-[11px] font-medium text-[#FF9A8F]">
                                <Timer size={12} /> 已超过 15 分钟，请优先处理
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* 拒单弹窗 */}
      <Modal
        open={!!rejectOrder}
        onClose={() => {
          if (!rejecting) setRejectOrder(null);
        }}
        title="确认拒单 / 取消订单"
        subtitle={rejectOrder ? `订单 ${rejectOrder.orderNo} · ${rejectOrder.orderType === 'dine_in' ? `${rejectOrder.tableName} 桌` : '到店自取'}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectOrder(null)} disabled={rejecting}>
              再想想
            </Button>
            <Button variant="danger" onClick={submitReject} loading={rejecting}>
              确认取消订单
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-ink/55">
          取消后订单将通知顾客并自动恢复库存。{rejectOrder?.paymentStatus === 'paid' ? '该订单已支付，取消后会自动生成退款记录。' : ''}
        </p>
        <input
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="取消原因（选填），例如：食材售罄"
          maxLength={80}
          className="mt-3 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10"
        />
      </Modal>
    </div>
  );
}
