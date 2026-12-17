import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bell,
  ChefHat,
  Check,
  Clock,
  Flame,
  MapPin,
  QrCode,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Ticket,
  TrendingUp,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import type { StoreSummary } from '@shared/types';
import { api } from '../lib/api';
import { assetUrl } from '../lib/url';
import { Logo, StoreStamp } from '../components/Logo';
import { Badge, Button } from '../components/ui';
import { cn } from '../lib/utils';

const FEATURES = [
  {
    icon: QrCode,
    title: '顾客扫码点餐',
    desc: '一桌一码，顾客扫码即可看菜单、选规格、用优惠券并下单，减少等位与人工点单压力。',
    points: ['菜品规格与加料', '优惠券自动核销', '在线支付 / 餐后付款', '呼叫服务员与加菜'],
    tone: 'bg-[#FCEEE5] text-[#B9471F]',
  },
  {
    icon: ChefHat,
    title: '后厨出餐看板 KDS',
    desc: '订单实时进入后厨大屏，待接单、制作中、待上菜三列流转，超时自动变色提醒。',
    points: ['新订单提示音', '制作计时与超时预警', '一键接单 / 出餐', '菜品备注醒目展示'],
    tone: 'bg-[#EAF0F8] text-[#356091]',
  },
  {
    icon: Wallet,
    title: '收银台结账',
    desc: '堂食多笔订单合并收款、清台，自取订单统一结账，支持现金、微信、支付宝与银行卡。',
    points: ['桌台状态一目了然', '合并账单收款', '到店快速开单', '收款并清台一步完成'],
    tone: 'bg-[#E8F2EC] text-[#2A6047]',
  },
  {
    icon: BarChart3,
    title: '经营报表',
    desc: '今日、近 7 天、近 30 天与自定义区间报表，营业额、客单价、时段分布与热销菜品尽在掌握。',
    points: ['营业额趋势', '支付方式构成', '热销菜品排行', '导出 CSV 对账'],
    tone: 'bg-[#FBF3DF] text-[#94631A]',
  },
  {
    icon: UtensilsCrossed,
    title: '菜单与库存管理',
    desc: '分类、菜品、规格、加价与库存灵活配置，售罄或下架实时同步到顾客端。',
    points: ['多规格多选加价', '库存限量与售罄', '菜品图片上传', '分类排序与显隐'],
    tone: 'bg-[#F1EAF4] text-[#6B4587]',
  },
  {
    icon: Ticket,
    title: '营销与多门店',
    desc: '满减券、折扣券、限量发行与有效期控制；支持老板管理多家门店并一键切换。',
    points: ['满减 / 折扣券', '券码输入核销', '门店营业开关', '员工角色权限'],
    tone: 'bg-[#FBEAE7] text-[#A63727]',
  },
];

const STEPS = [
  { icon: Smartphone, title: '扫码进入', desc: '顾客扫描桌角二维码，自动识别桌台与门店，无需下载注册。' },
  { icon: UtensilsCrossed, title: '选菜下单', desc: '看菜品详情、选规格、用券，在线支付或选择餐后付款。' },
  { icon: ChefHat, title: '后厨出餐', desc: '订单直达后厨看板，提示音提醒，接单、制作、出餐清晰流转。' },
  { icon: ReceiptText, title: '结账清台', desc: '收银台合并收款、打印小票与清台，报表自动汇总当日经营数据。' },
];

export function Landing() {
  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    api<{ stores: StoreSummary[] }>('/api/public/stores')
      .then((res) => setStores(res.stores))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const firstStore = stores[0];
  const dineInLink = firstStore?.tableToken ? `/t/${firstStore.tableToken}` : '/merchant/login';
  const takeawayLink = firstStore ? `/s/${firstStore.slug}` : '/s/zhengxin-zhongshan';

  return (
    <div className="paper-bg min-h-dvh overflow-x-hidden">
      {/* 导航 */}
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-50 transition-all duration-300',
          scrolled ? 'border-b border-line/70 bg-cream/85 py-2.5 backdrop-blur-md' : 'py-4',
        )}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <Logo compact={scrolled} />
          </Link>
          <nav className="hidden items-center gap-7 text-[13px] font-medium text-ink/60 md:flex">
            <a href="#features" className="transition hover:text-ink">功能亮点</a>
            <a href="#flow" className="transition hover:text-ink">使用流程</a>
            <a href="#demo" className="transition hover:text-ink">在线体验</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/merchant/login" className="hidden sm:block">
              <Button variant="outline" size="sm">
                商家登录
              </Button>
            </Link>
            <Link to={dineInLink}>
              <Button size="sm" variant="dark">
                扫码点餐体验 <ArrowRight size={14} />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative pt-28 sm:pt-32">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
          <div className="relative z-10">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-1.5 text-xs font-medium text-ink/60 shadow-sm">
              <Sparkles size={13} className="text-brand" /> 为中小餐饮门店打造的一站式系统
            </span>
            <h1 className="mt-5 font-serif text-[38px] font-bold leading-[1.22] text-ink sm:text-[52px]">
              让每一餐的烟火气
              <br />
              都被<span className="relative whitespace-nowrap text-brand">
                从容接住
                <svg className="absolute -bottom-1 left-0 w-full" viewBox="0 0 200 10" fill="none" preserveAspectRatio="none">
                  <path d="M2 7C50 2 120 2 198 6" stroke="#D85A2B" strokeWidth="3" strokeLinecap="round" opacity="0.4" />
                </svg>
              </span>
            </h1>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-ink/55 sm:text-base">
              食刻把「顾客扫码点餐、后厨出餐、收银结账、经营报表」装进一套系统。顾客点得顺手，后厨出得有序，老板收得明白。
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link to={dineInLink}>
                <Button size="lg" className="h-[52px] px-6 text-[15px]">
                  <QrCode size={18} /> 体验顾客扫码点餐
                </Button>
              </Link>
              <Link to={takeawayLink}>
                <Button size="lg" variant="outline" className="h-[52px] bg-paper px-6 text-[15px]">
                  <ShoppingBag size={18} /> 到店自取点餐
                </Button>
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink/45">
              <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-jade" /> 多端自适应</span>
              <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-jade" /> 后厨实时出餐</span>
              <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-jade" /> 多门店与角色权限</span>
            </div>
          </div>

          {/* 视觉卡片 */}
          <div className="relative">
            <div className="relative aspect-[4/3.4] overflow-hidden rounded-[32px] border border-white/50 shadow-2xl shadow-ink/25">
              <img src={assetUrl('/images/hero.jpg')} alt="热气腾腾的中式家常菜" className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-tr from-ink/45 via-transparent to-transparent" />
              <div className="absolute left-4 top-4 flex items-center gap-2 rounded-2xl bg-paper/95 px-3.5 py-2.5 shadow-lg backdrop-blur animate-fade-in">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-white">
                  <Bell size={15} />
                </span>
                <div className="leading-tight">
                  <p className="text-[11px] font-semibold text-ink">新订单 · A03 桌</p>
                  <p className="text-[10px] text-ink/45">正欣红烧肉 ×1 · 清炒时蔬 ×1</p>
                </div>
              </div>
              <div className="absolute bottom-4 right-4 w-[176px] rounded-2xl bg-ink/90 px-4 py-3.5 text-cream shadow-lg backdrop-blur">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-cream/55">今日营业额</span>
                  <TrendingUp size={13} className="text-[#F09062]" />
                </div>
                <p className="mt-1.5 font-serif text-2xl font-bold leading-none tabular">¥3,286</p>
                <p className="mt-1.5 text-[10px] text-cream/45">42 笔订单 · 客单价 ¥78</p>
              </div>
              <div className="absolute bottom-4 left-4 hidden items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-[11px] font-medium text-ink shadow-md backdrop-blur sm:flex">
                <ChefHat size={14} className="text-jade" /> 后厨制作中 <span className="ml-1 font-mono text-brand">03:42</span>
              </div>
            </div>
            {/* 装饰 */}
            <div className="absolute -right-5 -top-5 -z-0 hidden h-28 w-28 rounded-full border-[14px] border-brand/10 sm:block" />
            <div className="absolute -bottom-6 -left-5 -z-0 hidden h-24 w-24 rounded-full bg-jade/10 sm:block" />
          </div>
        </div>
      </section>

      {/* 数字条 */}
      <section className="mx-auto mt-16 max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-2 divide-y divide-line/70 rounded-3xl border border-line bg-paper/80 px-2 py-2 shadow-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0 sm:px-0">
          {[
            { value: '4', unit: '端覆盖', label: '顾客手机 · 后厨大屏 · 收银台 · 老板报表' },
            { value: '6', unit: '步闭环', label: '扫码 → 下单 → 出餐 → 上菜 → 收款 → 报表' },
            { value: '3', unit: '秒刷新', label: '订单状态实时同步，无需反复刷新' },
            { value: '0', unit: '门槛', label: '顾客免注册免下载，扫码即点' },
          ].map((s) => (
            <div key={s.unit} className="px-4 py-4 text-center">
              <p className="font-serif text-[28px] font-bold text-brand">
                {s.value}
                <span className="ml-1 text-sm font-semibold text-ink/60">{s.unit}</span>
              </p>
              <p className="mt-1 text-[11px] text-ink/45">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 功能亮点 */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.26em] text-brand">FEATURES</p>
          <h2 className="mt-3 font-serif text-[30px] font-bold text-ink sm:text-[36px]">一家小馆子需要的，都在这里</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink/50">
            不做复杂冗余的功能，只把点餐、出餐、收银、管理这几件每天都发生的事做顺手。
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <article key={f.title} className="group rounded-3xl border border-line bg-paper p-5 shadow-sm shadow-ink/[0.03] transition-all duration-300 hover:-translate-y-1 hover:border-brand/25 hover:shadow-xl hover:shadow-ink/[0.06]">
                <span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', f.tone)}>
                  <Icon size={22} />
                </span>
                <h3 className="mt-4 font-serif text-[19px] font-bold text-ink">{f.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-ink/50">{f.desc}</p>
                <ul className="mt-4 grid grid-cols-2 gap-x-2 gap-y-1.5">
                  {f.points.map((p) => (
                    <li key={p} className="flex items-center gap-1.5 text-xs text-ink/60">
                      <Check size={13} className="shrink-0 text-jade" /> {p}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      {/* 使用流程 */}
      <section id="flow" className="scroll-mt-24 bg-ink py-20 text-cream">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.26em] text-[#F09062]">HOW IT WORKS</p>
            <h2 className="mt-3 font-serif text-[30px] font-bold sm:text-[36px]">从扫码到收银，一条顺滑的动线</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-cream/50">顾客、后厨、收银、老板，各自只看到自己需要的那一块屏幕。</p>
          </div>
          <div className="relative mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              return (
                <div key={s.title} className="relative rounded-3xl border border-white/10 bg-white/[0.045] p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F09062]/15 text-[#F09062]">
                      <Icon size={21} />
                    </span>
                    <span className="font-serif text-3xl font-bold text-white/10">0{i + 1}</span>
                  </div>
                  <h3 className="mt-4 font-serif text-[19px] font-bold">{s.title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-cream/50">{s.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-12 grid gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:grid-cols-3 sm:p-7">
            {[
              { icon: ShieldCheck, title: '角色权限清晰', desc: '老板、店长、收银员、后厨各司其职，后厨账号只能看到出餐看板。' },
              { icon: Store, title: '多门店轻松切换', desc: '一个老板账号可管理多家门店，菜单、订单、报表按门店独立统计。' },
              { icon: Clock, title: '异常自动兜底', desc: '超过 15 分钟未支付订单自动取消并释放库存，避免占用菜品。' },
            ].map((x) => {
              const Icon = x.icon;
              return (
                <div key={x.title} className="flex gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#F09062]">
                    <Icon size={17} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{x.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-cream/45">{x.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 在线体验 */}
      <section id="demo" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.26em] text-brand">LIVE DEMO</p>
          <h2 className="mt-3 font-serif text-[30px] font-bold text-ink sm:text-[36px]">现在就以「正欣餐饮」体验一遍</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink/50">
            演示环境内置两家门店、完整菜单、历史订单与后厨看板，可直接用下方入口体验。
          </p>
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {/* 堂食扫码 */}
          <div className="flex flex-col rounded-3xl border border-line bg-paper p-5 shadow-sm shadow-ink/[0.03]">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FCEEE5] text-[#B9471F]">
              <QrCode size={21} />
            </span>
            <h3 className="mt-4 font-serif text-[20px] font-bold text-ink">顾客堂食扫码</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">模拟扫描桌台二维码，选择菜品、规格与优惠券，体验在线支付或餐后付款。</p>
            <div className="mt-4 flex-1 space-y-2">
              {!loaded ? (
                <div className="h-24 rounded-2xl skeleton" />
              ) : (
                stores.map((s) => (
                  <Link
                    key={s.id}
                    to={s.tableToken ? `/t/${s.tableToken}` : '#'}
                    className="flex items-center gap-3 rounded-2xl border border-line bg-cream/40 p-3 transition hover:border-brand/40 hover:bg-white"
                  >
                    <StoreStamp name={s.name} size={38} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-ink">{s.name}</p>
                      <p className="mt-0.5 truncate text-[11px] text-ink/45">{s.address}</p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-brand px-2 py-1 text-[11px] font-semibold text-white">A01 桌</span>
                  </Link>
                ))
              )}
            </div>
            {firstStore?.tableToken && (
              <Link to={`/t/${firstStore.tableToken}`} className="mt-4">
                <Button className="w-full">
                  进入扫码点餐 <ArrowRight size={15} />
                </Button>
              </Link>
            )}
          </div>

          {/* 自取 */}
          <div className="flex flex-col rounded-3xl border border-line bg-paper p-5 shadow-sm shadow-ink/[0.03]">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E8F2EC] text-[#2A6047]">
              <ShoppingBag size={21} />
            </span>
            <h3 className="mt-4 font-serif text-[20px] font-bold text-ink">到店自取 / 外带</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">无需桌台，直接进入门店点餐页，选择到店自取并在线支付，到店报号取餐。</p>
            <div className="mt-4 flex-1 space-y-2">
              {stores.map((s) => (
                <Link
                  key={s.id}
                  to={`/s/${s.slug}`}
                  className="flex items-center gap-3 rounded-2xl border border-line bg-cream/40 p-3 transition hover:border-jade/40 hover:bg-white"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-jade/10 text-jade">
                    <ShoppingBag size={17} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-ink">{s.name}</p>
                    <p className="mt-0.5 text-[11px] text-ink/45">{s.openTime} - {s.closeTime} · 到店自取</p>
                  </div>
                  <ArrowRight size={15} className="shrink-0 text-ink/25" />
                </Link>
              ))}
            </div>
            <Link to={takeawayLink} className="mt-4">
              <Button variant="jade" className="w-full">
                进入自取点餐 <ArrowRight size={15} />
              </Button>
            </Link>
          </div>

          {/* 商家端 */}
          <div className="relative flex flex-col overflow-hidden rounded-3xl bg-ink p-5 text-cream shadow-xl shadow-ink/20">
            <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-brand/25 blur-2xl" />
            <span className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-[#F09062]">
              <ChefHat size={21} />
            </span>
            <h3 className="relative mt-4 font-serif text-[20px] font-bold">商家后台 / 后厨看板</h3>
            <p className="relative mt-1.5 text-[13px] leading-relaxed text-cream/50">
              查看订单、接单出餐、收银结账、管理菜单与桌台，还能打开后厨大屏模式。
            </p>
            <div className="relative mt-4 grid grid-cols-2 gap-2">
              {[
                { u: 'admin', p: 'admin123', r: '老板' },
                { u: 'manager', p: '123456', r: '店长' },
                { u: 'cashier', p: '123456', r: '收银员' },
                { u: 'kitchen', p: '123456', r: '后厨' },
              ].map((a) => (
                <div key={a.u} className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2">
                  <p className="text-[11px] font-semibold text-[#F09062]">{a.r}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-cream/70">{a.u}</p>
                  <p className="font-mono text-[10px] text-cream/40">{a.p}</p>
                </div>
              ))}
            </div>
            <div className="relative mt-auto space-y-2 pt-5">
              <Link to="/merchant/login">
                <Button className="w-full">
                  进入商家后台 <ArrowRight size={15} />
                </Button>
              </Link>
              <Link to="/merchant/login">
                <Button variant="outline" className="w-full border-white/15 bg-white/[0.06] text-cream hover:border-white/25 hover:bg-white/10">
                  <ChefHat size={15} /> 后厨账号登录看板
                </Button>
              </Link>
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-ink/35">
          <Flame size={12} className="mr-1 inline text-brand" />
          演示环境的在线支付为模拟流程，不会产生真实扣款；正式上线可在服务端接入微信支付 / 支付宝。
        </p>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#D85A2B] to-[#A83A18] px-6 py-12 text-center text-white shadow-xl shadow-brand/20 sm:px-12">
          <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute -bottom-14 -right-8 h-48 w-48 rounded-full bg-ink/20 blur-2xl" />
          <h2 className="relative font-serif text-[28px] font-bold sm:text-[34px]">让朋友的小馆子，也用上顺手的点餐系统</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-sm leading-relaxed text-white/75">
            从一张桌台二维码开始，把点餐、出餐、收银都交给食刻。部署与运维手册已随项目提供，照着步骤即可上线。
          </p>
          <div className="relative mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link to={dineInLink}>
              <Button size="lg" className="h-12 bg-white px-6 text-[#B9471F] hover:bg-cream">
                <QrCode size={17} /> 立即体验点餐
              </Button>
            </Link>
            <Link to="/merchant/login">
              <Button size="lg" variant="outline" className="h-12 border-white/35 bg-white/10 px-6 text-white hover:bg-white/20">
                <Wallet size={17} /> 打开商家后台
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line bg-paper/60">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
          <Logo compact />
          <p className="text-center text-xs text-ink/40 sm:text-left">
            食刻 · 餐饮一站式系统 · 顾客扫码点餐 / 后厨出餐 / 收银结账 / 经营报表
          </p>
          <div className="flex items-center gap-4 text-xs text-ink/45">
            <a href="#features" className="hover:text-ink">功能</a>
            <a href="#demo" className="hover:text-ink">体验</a>
            <Link to="/merchant/login" className="hover:text-ink">商家登录</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
