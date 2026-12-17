import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Bell,
  ChevronRight,
  Clock,
  Flame,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Dish, PublicBootstrap, PublicStore } from '@shared/types';
import { api, ApiError } from '../../lib/api';
import {
  buildSpec,
  cartCount,
  cartSubtotal,
  defaultOptionIds,
  makeLineKey,
  type CartLine,
} from '../../lib/cart';
import { money } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Button, EmptyState, FullPageLoader, Modal } from '../../components/ui';
import { StoreStamp } from '../../components/Logo';
import { DishModal, type DishAddPayload } from '../../components/customer/DishModal';
import { CartDrawer } from '../../components/customer/CartDrawer';
import { ServiceSheet } from '../../components/customer/ServiceSheet';
import { CheckoutSheet } from './CheckoutSheet';

type Table = PublicBootstrap['table'];

export function CustomerMenu({ mode }: { mode: 'dine_in' | 'takeaway' }) {
  const { token, slug } = useParams<{ token?: string; slug?: string }>();
  const navigate = useNavigate();
  const toast = useToast();

  const [data, setData] = useState<PublicBootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeCategory, setActiveCategory] = useState<number | 'all'>('all');
  const [keyword, setKeyword] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [dishModal, setDishModal] = useState<Dish | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [cart, setCart] = useState<CartLine[]>(() => {
    try {
      const raw = localStorage.getItem(`shike_cart_${mode}_${token || slug || ''}`);
      return raw ? (JSON.parse(raw) as CartLine[]) : [];
    } catch {
      return [];
    }
  });
  const [bump, setBump] = useState(0);

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const cartKey = `shike_cart_${mode}_${token || slug || ''}`;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    const path = mode === 'dine_in' ? `/api/public/tables/${token}` : `/api/public/stores/${slug}`;
    api<PublicBootstrap>(path)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setActiveCategory('all');
      })
      .catch((err: any) => {
        if (!alive) return;
        setLoadError(err instanceof ApiError ? err.message : '门店信息加载失败');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [mode, token, slug]);

  useEffect(() => {
    try {
      if (cart.length) localStorage.setItem(cartKey, JSON.stringify(cart));
      else localStorage.removeItem(cartKey);
    } catch {
      // ignore
    }
  }, [cart, cartKey]);

  // 若菜品下架/售罄，自动清理购物车中不可用的行
  useEffect(() => {
    if (!data) return;
    const map = new Map(data.dishes.map((d) => [d.id, d]));
    setCart((prev) => {
      const next = prev.filter((line) => {
        const dish = map.get(line.dishId);
        return dish && dish.available;
      });
      return next.length === prev.length ? prev : next;
    });
  }, [data]);

  const dishes = data?.dishes || [];
  const categories = data?.categories || [];

  const visibleDishes = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return dishes.filter((d) => {
      if (activeCategory !== 'all' && d.categoryId !== activeCategory) return false;
      if (kw) {
        return (
          d.name.toLowerCase().includes(kw) ||
          d.description.toLowerCase().includes(kw) ||
          d.tags.some((t) => t.toLowerCase().includes(kw))
        );
      }
      return true;
    });
  }, [dishes, activeCategory, keyword]);

  const grouped = useMemo(() => {
    if (activeCategory !== 'all') return [{ category: categories.find((c) => c.id === activeCategory), dishes: visibleDishes }];
    return categories
      .map((cat) => ({ category: cat, dishes: visibleDishes.filter((d) => d.categoryId === cat.id) }))
      .filter((g) => g.dishes.length > 0)
      .concat(
        visibleDishes.some((d) => !categories.some((c) => c.id === d.categoryId))
          ? [{ category: { id: 0, name: '其他', description: '', sort: 999, active: true }, dishes: visibleDishes.filter((d) => !categories.some((c) => c.id === d.categoryId)) }]
          : [],
      );
  }, [categories, visibleDishes, activeCategory]);

  const count = cartCount(cart);
  const subtotal = cartSubtotal(cart);
  const store = data?.store || null;
  const table: Table = data?.table || null;
  const closed = store ? !store.isOpen || store.status === 'closed' : false;

  const scrollToCategory = useCallback((id: number | 'all') => {
    setActiveCategory(id);
    if (id === 'all') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = sectionRefs.current[String(id)];
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 108;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  }, []);

  const addLine = useCallback(
    (dish: Dish, optionIds: number[], specText: string, note: string, quantity: number, unitPriceCents: number) => {
      const key = makeLineKey(dish.id, optionIds, note);
      setCart((prev) => {
        const existing = prev.find((l) => l.key === key);
        if (existing) {
          return prev.map((l) => (l.key === key ? { ...l, quantity: Math.min(99, l.quantity + quantity) } : l));
        }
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
      setBump((b) => b + 1);
    },
    [],
  );

  function quickAdd(dish: Dish) {
    if (!dish.available) return;
    if (dish.specGroups.length > 0) {
      setDishModal(dish);
      return;
    }
    addLine(dish, [], '', '', 1, dish.priceCents);
    toast.success(`已加入「${dish.name}」`);
  }

  function handleDishAdd(payload: DishAddPayload) {
    addLine(
      payload.dish,
      payload.optionIds,
      payload.specText,
      payload.note,
      payload.quantity,
      payload.unitPriceCents,
    );
    toast.success(`已加入「${payload.dish.name}」× ${payload.quantity}`);
  }

  function changeQty(key: string, quantity: number) {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((l) => l.key !== key));
      return;
    }
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, quantity: Math.min(99, quantity) } : l)));
  }

  function dishQtyInCart(dishId: number): number {
    return cart.filter((l) => l.dishId === dishId).reduce((s, l) => s + l.quantity, 0);
  }

  if (loading) return <FullPageLoader label="正在准备菜单…" />;

  if (loadError || !data || !store) {
    return (
      <div className="paper-bg flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-cream-deep text-ink/35">
          <UtensilsCrossed size={28} />
        </span>
        <h1 className="mt-5 font-serif text-xl font-bold text-ink">无法打开点餐页面</h1>
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-ink/50">{loadError || '桌台二维码无效或已失效，请联系服务员获取新的二维码。'}</p>
        <Button variant="outline" className="mt-5" onClick={() => window.location.reload()}>
          重新加载
        </Button>
      </div>
    );
  }

  const orderTypeLabel = mode === 'dine_in' ? '堂食' : '到店自取';

  return (
    <div className="paper-bg min-h-dvh pb-28">
      {/* 顶部封面 */}
      <header className="relative">
        <div className="relative h-[220px] w-full overflow-hidden sm:h-[280px]">
          {store.cover ? (
            <img src={store.cover} alt={store.name} className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#D8B38F] to-[#8C5E3C]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/35 to-ink/10" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 py-3 sm:px-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
              <Sparkles size={13} /> 食刻 · 扫码点餐
            </span>
            {mode === 'dine_in' && table && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-1.5 text-sm font-bold text-white shadow-lg shadow-brand/30">
                {table.name} 桌
              </span>
            )}
            {mode === 'takeaway' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
                <ShoppingBag size={13} /> 到店自取
              </span>
            )}
          </div>
          <div className="absolute inset-x-0 bottom-0 px-4 pb-4 sm:px-6 sm:pb-5">
            <div className="mx-auto flex max-w-3xl items-end gap-3">
              <StoreStamp name={store.name} size={48} className="mb-0.5" />
              <div className="min-w-0 flex-1 text-cream">
                <h1 className="font-serif text-[22px] font-bold leading-tight sm:text-2xl">{store.name}</h1>
                <p className="mt-1 truncate text-[13px] text-cream/75">{store.tagline}</p>
              </div>
              <div className="hidden shrink-0 items-center gap-1.5 text-xs text-cream/70 sm:flex">
                <Clock size={13} />
                {store.openTime} - {store.closeTime}
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        {/* 门店信息 & 公告 */}
        <div className="-mt-1 space-y-3 pt-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink/50">
            <span className="inline-flex items-center gap-1">
              <MapPin size={13} /> {store.address}
            </span>
            <span className="inline-flex items-center gap-1">
              <Store size={13} /> {mode === 'dine_in' ? `${table?.area || '大厅'} · ${table?.name} 桌 · ${table?.capacity} 人位` : '线上下单 · 到店自取'}
            </span>
          </div>

          {closed && (
            <div className="flex items-center gap-3 rounded-2xl border border-[#EFDFB7] bg-[#FBF3DF] px-4 py-3 text-[13px] text-[#8A5C15]">
              <Clock size={17} className="shrink-0" />
              <div>
                <p className="font-semibold">门店当前休息中</p>
                <p className="mt-0.5 text-xs opacity-75">营业时间 {store.openTime} - {store.closeTime}，可以先看看菜单，营业后再下单。</p>
              </div>
            </div>
          )}

          {store.notice && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-paper px-4 py-3 text-[13px] leading-relaxed text-ink/65 shadow-sm shadow-ink/[0.02]">
              <Flame size={16} className="mt-0.5 shrink-0 text-brand" />
              <span>{store.notice}</span>
            </div>
          )}
        </div>

        {/* 搜索 + 分类 */}
        <div className="sticky top-0 z-30 -mx-4 mt-4 bg-cream/92 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6">
          <div className="flex items-center gap-2">
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
              <button
                type="button"
                onClick={() => scrollToCategory('all')}
                className={cn(
                  'shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all',
                  activeCategory === 'all' ? 'bg-ink text-cream shadow-sm' : 'bg-paper text-ink/60 ring-1 ring-line hover:text-ink',
                )}
              >
                全部
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => scrollToCategory(cat.id)}
                  className={cn(
                    'shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all',
                    activeCategory === cat.id ? 'bg-ink text-cream shadow-sm' : 'bg-paper text-ink/60 ring-1 ring-line hover:text-ink',
                  )}
                >
                  {cat.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition',
                searchOpen ? 'bg-brand text-white' : 'bg-paper text-ink/55 ring-1 ring-line hover:text-ink',
              )}
              aria-label="搜索菜品"
            >
              {searchOpen ? <X size={16} /> : <Search size={16} />}
            </button>
          </div>
          {searchOpen && (
            <div className="mt-2 animate-fade-in">
              <input
                autoFocus
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索菜名、口味，例如：红烧肉、不辣"
                className="w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm placeholder:text-ink/30 focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10"
              />
            </div>
          )}
        </div>

        {/* 菜品列表 */}
        {visibleDishes.length === 0 ? (
          <EmptyState
            icon={<Search size={24} />}
            title="没有找到相关菜品"
            description="换个关键词，或看看其他分类吧。"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setKeyword('');
                  setActiveCategory('all');
                }}
              >
                查看全部菜单
              </Button>
            }
            className="py-12"
          />
        ) : (
          <div className="mt-2 space-y-7 pb-6">
            {grouped.map(({ category, dishes: list }) => (
              <section
                key={category?.id ?? 'other'}
                ref={(el) => {
                  if (category && category.id) sectionRefs.current[String(category.id)] = el;
                }}
                className="scroll-mt-28"
              >
                <div className="mb-3 flex items-baseline gap-2.5">
                  <h2 className="font-serif text-[19px] font-bold text-ink">{category?.name}</h2>
                  {category?.description && <span className="text-xs text-ink/40">{category.description}</span>}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {list.map((dish) => {
                    const qty = dishQtyInCart(dish.id);
                    const soldOut = !dish.available;
                    return (
                      <article
                        key={dish.id}
                        className={cn(
                          'group flex gap-3 rounded-2xl border border-line/80 bg-paper p-3 shadow-sm shadow-ink/[0.03] transition-all',
                          !soldOut && 'hover:border-brand/35 hover:shadow-md hover:shadow-ink/[0.05]',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setDishModal(dish)}
                          className="relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-xl bg-cream-deep"
                        >
                          {dish.image ? (
                            <img
                              src={dish.image}
                              alt={dish.name}
                              loading="lazy"
                              className={cn('h-full w-full object-cover transition duration-500 group-hover:scale-105', soldOut && 'grayscale opacity-70')}
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center font-serif text-2xl text-ink/25">
                              {dish.name.slice(0, 1)}
                            </div>
                          )}
                          {dish.tags[0] && !soldOut && (
                            <span className="absolute left-1.5 top-1.5 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                              {dish.tags[0]}
                            </span>
                          )}
                          {soldOut && (
                            <span className="absolute inset-0 flex items-center justify-center bg-ink/45 font-serif text-[13px] font-bold text-white">
                              今日售罄
                            </span>
                          )}
                        </button>

                        <div className="flex min-w-0 flex-1 flex-col">
                          <button type="button" onClick={() => setDishModal(dish)} className="text-left">
                            <h3 className={cn('truncate text-[15px] font-semibold', soldOut ? 'text-ink/45' : 'text-ink')}>
                              {dish.name}
                            </h3>
                            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink/45">{dish.description || '现点现做'}</p>
                          </button>
                          <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                            <div className="leading-none">
                              <span className="font-serif text-[17px] font-bold text-brand tabular">
                                <span className="text-xs font-semibold">¥</span>
                                {dish.priceCents % 100 === 0 ? dish.priceCents / 100 : (dish.priceCents / 100).toFixed(2)}
                              </span>
                              {dish.originalPriceCents && dish.originalPriceCents > dish.priceCents && (
                                <span className="ml-1.5 text-[11px] text-ink/30 line-through tabular">{money(dish.originalPriceCents)}</span>
                              )}
                              {dish.stock != null && dish.stock > 0 && dish.stock <= 5 && !soldOut && (
                                <span className="ml-1.5 text-[11px] font-medium text-brand-dark">仅剩 {dish.stock} 份</span>
                              )}
                            </div>
                            {soldOut ? (
                              <span className="rounded-full bg-ink/[0.06] px-2.5 py-1 text-[11px] font-medium text-ink/40">已售罄</span>
                            ) : qty > 0 && dish.specGroups.length === 0 ? (
                              <div className="flex items-center gap-0.5 rounded-full border border-line bg-white p-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const line = cart.find((l) => l.dishId === dish.id && l.optionIds.length === 0 && !l.note);
                                    if (line) changeQty(line.key, line.quantity - 1);
                                  }}
                                  className="flex h-7 w-7 items-center justify-center rounded-full text-ink/60 transition hover:bg-cream"
                                  aria-label="减少"
                                >
                                  <Minus size={13} />
                                </button>
                                <span className="w-5 text-center text-[13px] font-semibold tabular">{qty}</span>
                                <button
                                  type="button"
                                  onClick={() => quickAdd(dish)}
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-dark"
                                  aria-label="增加"
                                >
                                  <Plus size={13} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => quickAdd(dish)}
                                className="relative flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white shadow-sm shadow-brand/30 transition hover:bg-brand-dark active:scale-95"
                                aria-label={`添加${dish.name}`}
                              >
                                <Plus size={16} strokeWidth={2.5} />
                                {qty > 0 && (
                                  <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ink px-1 text-[10px] font-bold text-cream">
                                    {qty}
                                  </span>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        <footer className="pb-8 pt-2 text-center text-[11px] leading-relaxed text-ink/35">
          <p>{store.name} · {store.address}</p>
          <p className="mt-1">由 食刻 提供点餐服务</p>
        </footer>
      </div>

      {/* 堂食呼叫服务浮动按钮 */}
      {mode === 'dine_in' && table && (
        <button
          type="button"
          onClick={() => setServiceOpen(true)}
          className="fixed bottom-[96px] right-4 z-40 flex h-12 w-12 flex-col items-center justify-center rounded-full bg-paper text-ink/70 shadow-lg shadow-ink/15 ring-1 ring-line transition hover:text-brand active:scale-95"
          aria-label="呼叫服务"
        >
          <Bell size={19} />
        </button>
      )}

      {/* 底部购物车栏 */}
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-2">
          <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-full bg-ink p-1.5 pl-4 text-cream shadow-2xl shadow-ink/35">
            <button type="button" onClick={() => setCartOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span key={bump} className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-white animate-pop-in">
                <ShoppingBag size={18} />
                <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-cream px-1 text-[10px] font-bold text-ink">
                  {count}
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1.5">
                  <span className="font-serif text-xl font-bold tabular">{money(subtotal)}</span>
                  <span className="text-[11px] text-cream/50">共 {count} 份</span>
                </span>
                <span className="block truncate text-[11px] text-cream/55">
                  {mode === 'dine_in' && table ? `${table.name} 桌 · 堂食` : '到店自取'} · 点击查看已选
                </span>
              </span>
            </button>
            <button
              type="button"
              disabled={closed}
              onClick={() => setCartOpen(true)}
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-full bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
            >
              {closed ? '休息中' : '去下单'} <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* 菜品详情 */}
      <DishModal
        dish={dishModal}
        open={!!dishModal}
        onClose={() => setDishModal(null)}
        onAdd={handleDishAdd}
        cartCountForDish={dishModal ? dishQtyInCart(dishModal.id) : 0}
      />

      {/* 购物车 */}
      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        lines={cart}
        orderTypeLabel={`${mode === 'dine_in' && table ? `${table.name} 桌 · ` : ''}${orderTypeLabel}`}
        onChangeQty={changeQty}
        onRemove={(key) => setCart((prev) => prev.filter((l) => l.key !== key))}
        onClear={() => setCart([])}
        onCheckout={() => {
          if (closed) {
            toast.error('门店当前休息中，暂时无法下单');
            return;
          }
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      {/* 呼叫服务 */}
      {mode === 'dine_in' && table && (
        <ServiceSheet
          open={serviceOpen}
          onClose={() => setServiceOpen(false)}
          tableToken={token || ''}
          tableName={table.name}
        />
      )}

      {/* 结算 */}
      {checkoutOpen && (
        <CheckoutSheet
          store={store as PublicStore}
          table={table}
          tableToken={mode === 'dine_in' ? token : undefined}
          lines={cart}
          coupons={data.coupons}
          orderType={mode}
          onClose={() => setCheckoutOpen(false)}
          onOrderCreated={() => setCart([])}
          onDone={(order) => {
            setCheckoutOpen(false);
            setCart([]);
            const params = new URLSearchParams({ token: order.accessToken || '' });
            if (mode === 'dine_in' && token) params.set('tableToken', token);
            if (slug) params.set('slug', slug);
            navigate(`/order/${order.orderNo}?${params.toString()}`, { replace: true });
          }}
        />
      )}

      {/* 顶部小提示：切换 */}
      {mode === 'takeaway' && (
        <div className="pointer-events-none fixed bottom-[100px] left-1/2 z-20 -translate-x-1/2">
          {count === 0 && (
            <span className="rounded-full bg-ink/70 px-3 py-1.5 text-[11px] text-cream/90 backdrop-blur">
              {store.openTime} - {store.closeTime} 营业 · 下单后到店自取
            </span>
          )}
        </div>
      )}
    </div>
  );
}
