import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  ChefHat,
  Eye,
  EyeOff,
  Lock,
  QrCode,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react';
import { defaultRouteForRole, useAuth } from '../../lib/auth';
import { assetUrl } from '../../lib/url';
import { Logo } from '../../components/Logo';
import { Button, inputCls } from '../../components/ui';
import { cn } from '../../lib/utils';

const DEMO_ACCOUNTS = [
  { username: 'admin', password: 'admin123', role: '老板', desc: '全部门店与功能' },
  { username: 'manager', password: '123456', role: '店长', desc: '日常经营管理' },
  { username: 'cashier', password: '123456', role: '收银员', desc: '订单、收银与桌台' },
  { username: 'kitchen', password: '123456', role: '后厨', desc: '仅后厨出餐看板' },
];

const FEATURES = [
  { icon: QrCode, title: '扫码点餐', desc: '顾客扫桌台码自助下单，减少等位点单时间' },
  { icon: ChefHat, title: '后厨 KDS', desc: '接单、制作、出餐一屏流转，超时自动提醒' },
  { icon: Wallet, title: '收银对账', desc: '堂食桌台与自取订单统一收款，支持多种支付方式' },
  { icon: BarChart3, title: '经营报表', desc: '营业额、客单价、热销菜品与支付构成一目了然' },
];

export function MerchantLogin() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!loading && user) {
    return <Navigate to={defaultRouteForRole(user.memberships[0]?.role)} replace />;
  }

  async function submit(e?: React.FormEvent, override?: { username: string; password: string }) {
    e?.preventDefault();
    const u = override?.username ?? username.trim();
    const p = override?.password ?? password;
    if (!u || !p) {
      setError('请输入登录账号和密码');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const logged = await login(u, p);
      const role = logged.memberships[0]?.role;
      const from = (location.state as { from?: string } | null)?.from;
      const target = from && from !== '/merchant/login' ? from : defaultRouteForRole(role);
      navigate(target, { replace: true });
    } catch (err: any) {
      setError(err?.message || '登录失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh bg-cream">
      {/* 左侧品牌区 */}
      <div className="relative hidden w-[46%] overflow-hidden bg-ink lg:flex xl:w-1/2">
        <img src={assetUrl('/images/hero.jpg')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-br from-ink via-ink/80 to-ink/50" />
        <div className="relative z-10 flex w-full flex-col justify-between p-10 xl:p-14">
          <Link to="/">
            <Logo variant="light" />
          </Link>
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.3em] text-[#F09062]">MERCHANT CONSOLE</p>
            <h1 className="mt-4 max-w-md font-serif text-[38px] font-bold leading-[1.25] text-cream xl:text-[44px]">
              把点餐、出餐、收银
              <br />
              装进一块屏幕里
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-cream/60">
              从顾客扫码那一刻起，订单自动进入后厨、收银与报表。少一点手忙脚乱，多一点烟火气。
            </p>
            <div className="mt-8 grid max-w-lg grid-cols-2 gap-3">
              {FEATURES.map((f) => {
                const Icon = f.icon;
                return (
                  <div key={f.title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
                    <Icon size={19} className="text-[#F09062]" />
                    <p className="mt-2.5 text-[13px] font-semibold text-cream">{f.title}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-cream/50">{f.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="text-[11px] text-cream/35">食刻 · 餐饮一站式系统 · 演示环境</p>
        </div>
      </div>

      {/* 右侧登录表单 */}
      <div className="flex flex-1 flex-col px-5 py-6 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-ink/50 transition hover:text-ink">
            <ArrowLeft size={14} /> 返回首页
          </Link>
          <div className="lg:hidden">
            <Logo compact />
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-8">
          <div className="mb-7">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand">商家登录</p>
            <h2 className="mt-2 font-serif text-[28px] font-bold text-ink">欢迎回来</h2>
            <p className="mt-1.5 text-[13px] text-ink/50">登录后进入门店工作台，查看订单与当日经营情况。</p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-ink/75">登录账号</label>
              <div className="relative">
                <User size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/30" />
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  placeholder="请输入账号"
                  className={cn(inputCls, 'h-12 rounded-2xl pl-10')}
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-ink/75">登录密码</label>
              <div className="relative">
                <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/30" />
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="请输入密码"
                  className={cn(inputCls, 'h-12 rounded-2xl pl-10 pr-11')}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink/35 transition hover:text-ink/65"
                  aria-label={showPwd ? '隐藏密码' : '显示密码'}
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-[#F0CCC7] bg-[#FBEAE7] px-3.5 py-2.5 text-[13px] font-medium text-[#A63727]">
                {error}
              </div>
            )}

            <Button type="submit" size="lg" loading={submitting} className="h-12 w-full rounded-2xl text-[15px]">
              登录商家后台 {!submitting && <ArrowRight size={17} />}
            </Button>
          </form>

          <div className="mt-6 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[11px] text-ink/35">演示账号 · 点击快速填充</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                disabled={submitting}
                onClick={() => {
                  setUsername(acc.username);
                  setPassword(acc.password);
                  setError('');
                }}
                className="rounded-xl border border-line bg-paper px-3 py-2.5 text-left transition hover:border-brand/40 hover:bg-white disabled:opacity-50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-ink">{acc.role}</span>
                  <span className="font-mono text-[10px] text-ink/35">{acc.username}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-ink/45">{acc.desc}</p>
              </button>
            ))}
          </div>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-ink/35">
            <ShieldCheck size={13} /> 演示环境请勿填写真实隐私信息
          </p>
        </div>
      </div>
    </div>
  );
}
