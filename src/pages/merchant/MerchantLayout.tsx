import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  ChefHat,
  ChevronDown,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  ReceiptText,
  Settings,
  Ticket,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import type { ServiceRequest } from '@shared/types';
import { ROLE_LABEL } from '@shared/types';
import { api } from '../../lib/api';
import { appUrl } from '../../lib/url';
import { defaultRouteForRole, routeAllowed, useAuth } from '../../lib/auth';
import { relativeTime } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Badge, Button, Field, FullPageLoader, Input, Modal } from '../../components/ui';
import { Logo, StoreStamp } from '../../components/Logo';

const REQUEST_TYPE_LABEL: Record<string, string> = {
  waiter: '呼叫服务员',
  water: '添加茶水',
  utensils: '添加餐具',
  checkout: '结账买单',
  other: '其他需求',
};

const NAV_GROUPS: {
  title: string;
  items: { to: string; label: string; icon: any; roles: string[]; end?: boolean }[];
}[] = [
  {
    title: '经营',
    items: [
      { to: '/merchant', label: '工作台', icon: LayoutDashboard, roles: ['owner', 'manager', 'cashier'], end: true },
      { to: '/merchant/orders', label: '订单管理', icon: ReceiptText, roles: ['owner', 'manager', 'cashier'] },
      { to: '/merchant/kitchen', label: '后厨看板', icon: ChefHat, roles: ['owner', 'manager', 'cashier', 'kitchen'] },
      { to: '/merchant/cashier', label: '收银结账', icon: Wallet, roles: ['owner', 'manager', 'cashier'] },
      { to: '/merchant/reports', label: '经营报表', icon: BarChart3, roles: ['owner', 'manager'] },
    ],
  },
  {
    title: '门店管理',
    items: [
      { to: '/merchant/menu', label: '菜单管理', icon: UtensilsCrossed, roles: ['owner', 'manager', 'cashier'] },
      { to: '/merchant/tables', label: '桌台二维码', icon: QrCode, roles: ['owner', 'manager', 'cashier'] },
      { to: '/merchant/marketing', label: '优惠营销', icon: Ticket, roles: ['owner', 'manager'] },
      { to: '/merchant/settings', label: '门店设置', icon: Settings, roles: ['owner', 'manager'] },
      { to: '/merchant/staff', label: '员工管理', icon: Users, roles: ['owner', 'manager'] },
    ],
  },
];

export function MerchantLayout() {
  const { user, loading, membership, role, activeStoreId, switchStore, logout, refresh } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [handlingId, setHandlingId] = useState<number | null>(null);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const isKitchen = location.pathname.startsWith('/merchant/kitchen');

  const loadRequests = useCallback(async () => {
    if (!activeStoreId || !user || role === 'kitchen') return;
    try {
      const res = await api<{ requests: ServiceRequest[]; pendingCount: number }>('/api/merchant/service-requests?status=pending', {
        storeId: activeStoreId,
      });
      setRequests(res.requests);
    } catch {
      // 静默失败，避免打断页面
    }
  }, [activeStoreId, user, role]);

  useEffect(() => {
    if (!user || !activeStoreId || role === 'kitchen' || isKitchen) return;
    loadRequests();
    const timer = window.setInterval(loadRequests, 12000);
    return () => window.clearInterval(timer);
  }, [user, activeStoreId, role, isKitchen, loadRequests]);

  useEffect(() => {
    setDrawerOpen(false);
    setBellOpen(false);
    setUserOpen(false);
  }, [location.pathname]);

  const navigation = useMemo(() => {
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((it) => role && it.roles.includes(role)),
    })).filter((g) => g.items.length > 0);
  }, [role]);

  if (loading) return <FullPageLoader label="正在验证登录状态…" />;
  if (!user) {
    return <Navigate to="/merchant/login" replace state={{ from: location.pathname }} />;
  }
  if (!routeAllowed(role, location.pathname)) {
    return <Navigate to={defaultRouteForRole(role)} replace />;
  }

  // 后厨看板独立深色全屏
  if (isKitchen) {
    return <Outlet />;
  }

  async function handleRequest(id: number) {
    if (!activeStoreId) return;
    setHandlingId(id);
    try {
      await api(`/api/merchant/service-requests/${id}/handle`, { method: 'PATCH', storeId: activeStoreId });
      setRequests((prev) => prev.filter((r) => r.id !== id));
      toast.success('已标记为处理');
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setHandlingId(null);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/merchant/login', { replace: true });
  }

  async function submitPassword() {
    if (newPwd.length < 6) {
      toast.error('新密码至少需要 6 位');
      return;
    }
    setSavingPwd(true);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { oldPassword: oldPwd, newPassword: newPwd },
        storeId: activeStoreId,
      });
      toast.success('密码已修改');
      setPwdOpen(false);
      setOldPwd('');
      setNewPwd('');
    } catch (err: any) {
      toast.error(err?.message || '修改失败');
    } finally {
      setSavingPwd(false);
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pb-5 pt-5">
        <Link to={defaultRouteForRole(role)} onClick={() => setDrawerOpen(false)}>
          <Logo />
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1.5 text-ink/45 hover:bg-ink/[0.05] lg:hidden"
          aria-label="关闭菜单"
        >
          <X size={18} />
        </button>
      </div>

      {membership && (
        <div className="mx-3 mb-3 rounded-2xl border border-line bg-white/70 p-3">
          <div className="flex items-center gap-2.5">
            <StoreStamp name={membership.storeName} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-ink">{membership.storeName}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink/45">
                <span className={cn('h-1.5 w-1.5 rounded-full', membership.status === 'open' ? 'bg-jade' : 'bg-ink/30')} />
                {membership.status === 'open' ? '营业中' : '休息中'}
              </p>
            </div>
          </div>
          {user.memberships.length > 1 && (
            <select
              value={activeStoreId || ''}
              onChange={(e) => {
                switchStore(Number(e.target.value));
                refresh();
              }}
              className="mt-2.5 w-full cursor-pointer rounded-lg border border-line bg-cream/60 px-2.5 py-1.5 text-xs text-ink/70 focus:border-brand/50 focus:outline-none"
            >
              {user.memberships.map((m) => (
                <option key={m.storeId} value={m.storeId}>
                  {m.storeName}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <nav className="thin-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {navigation.map((group) => (
          <div key={group.title} className="mb-4">
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink/30">{group.title}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all',
                        isActive
                          ? 'bg-ink text-cream shadow-sm shadow-ink/15'
                          : 'text-ink/60 hover:bg-ink/[0.055] hover:text-ink',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon size={17} className={isActive ? 'text-[#F09062]' : 'text-ink/40 group-hover:text-ink/65'} />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-line/70 p-3">
        <a
          href={membership ? (role === 'kitchen' ? '#' : appUrl(`/s/${membership.slug}`)) : appUrl('/')}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-ink/50 transition hover:bg-ink/[0.05] hover:text-ink"
        >
          <ExternalLink size={14} /> 查看顾客点餐页
        </a>
        <div className="mt-1.5 flex items-center gap-2.5 rounded-xl bg-cream/70 px-3 py-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand/12 font-serif text-sm font-bold text-brand-dark">
            {user.displayName.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-ink">{user.displayName}</p>
            <p className="text-[11px] text-ink/45">{role ? ROLE_LABEL[role] : ''} · {user.username}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg p-1.5 text-ink/40 transition hover:bg-[#FBEAE7] hover:text-[#A63727]"
            aria-label="退出登录"
            title="退出登录"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="merchant-bg min-h-dvh">
      {/* 桌面侧边栏 */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[232px] border-r border-line/80 bg-paper/85 backdrop-blur-md lg:block">
        {sidebar}
      </aside>

      {/* 移动端抽屉 */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/45 backdrop-blur-[2px] animate-fade-in" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[268px] bg-paper shadow-2xl animate-slide-in-right">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-[232px]">
        {/* 顶栏 */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line/70 bg-paper/80 px-3 backdrop-blur-md sm:px-5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-ink/60 transition hover:bg-ink/[0.06] lg:hidden"
            aria-label="打开菜单"
          >
            <Menu size={19} />
          </button>
          <div className="min-w-0 flex-1 lg:hidden">
            <span className="font-serif text-[15px] font-bold text-ink">食刻商家端</span>
            {membership && <span className="ml-2 text-[11px] text-ink/40">{membership.storeName}</span>}
          </div>
          <div className="hidden flex-1 lg:block" />

          {/* 门店切换 */}
          {membership && user.memberships.length > 1 && (
            <div className="hidden items-center gap-1.5 sm:flex">
              <select
                value={activeStoreId || ''}
                onChange={(e) => {
                  switchStore(Number(e.target.value));
                  refresh();
                }}
                className="h-9 cursor-pointer rounded-xl border border-line bg-white px-3 text-xs font-medium text-ink/75 focus:border-brand/50 focus:outline-none"
                aria-label="切换门店"
              >
                {user.memberships.map((m) => (
                  <option key={m.storeId} value={m.storeId}>
                    {m.storeName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {membership && (
            <Badge tone={membership.status === 'open' ? 'jade' : 'gray'} className="hidden sm:inline-flex">
              {membership.status === 'open' ? '营业中' : '休息中'}
            </Badge>
          )}

          {/* 服务呼叫 */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setBellOpen((v) => !v);
                setUserOpen(false);
                if (!bellOpen) loadRequests();
              }}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl text-ink/60 transition hover:bg-ink/[0.06]"
              aria-label="服务呼叫"
            >
              <Bell size={18} />
              {requests.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white ring-2 ring-paper">
                  {requests.length}
                </span>
              )}
            </button>
            {bellOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setBellOpen(false)} />
                <div className="absolute right-0 top-11 z-40 w-[300px] overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl shadow-ink/15 animate-pop-in sm:w-[340px]">
                  <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
                    <span className="text-sm font-semibold text-ink">服务呼叫</span>
                    <span className="text-xs text-ink/40">{requests.length} 条待处理</span>
                  </div>
                  <div className="thin-scroll max-h-[60vh] overflow-y-auto">
                    {requests.length === 0 ? (
                      <div className="px-4 py-10 text-center text-xs text-ink/40">暂无待处理的呼叫</div>
                    ) : (
                      requests.map((r) => (
                        <div key={r.id} className="flex items-start gap-2.5 border-b border-line/60 px-4 py-3 last:border-0">
                          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 font-serif text-sm font-bold text-brand-dark">
                            {r.tableName?.replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g, '').slice(0, 2) || '桌'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold text-ink">
                              {r.tableName || '桌台'} · {REQUEST_TYPE_LABEL[r.type] || r.type}
                            </p>
                            {r.note && <p className="mt-0.5 text-xs text-ink/55">{r.note}</p>}
                            <p className="mt-0.5 text-[11px] text-ink/35">
                              {relativeTime(r.createdAt)}
                              {r.orderNo ? ` · 订单 ${r.orderNo}` : ''}
                            </p>
                          </div>
                          <Button size="xs" variant="outline" loading={handlingId === r.id} onClick={() => handleRequest(r.id)}>
                            已处理
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 用户菜单 */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setUserOpen((v) => !v);
                setBellOpen(false);
              }}
              className="flex h-9 items-center gap-1.5 rounded-xl px-1.5 transition hover:bg-ink/[0.06]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink font-serif text-xs font-bold text-cream">
                {user.displayName.slice(0, 1)}
              </span>
              <span className="hidden text-xs font-medium text-ink/70 sm:inline">{user.displayName}</span>
              <ChevronDown size={14} className="text-ink/40" />
            </button>
            {userOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setUserOpen(false)} />
                <div className="absolute right-0 top-11 z-40 w-52 overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl shadow-ink/15 animate-pop-in">
                  <div className="border-b border-line/70 px-4 py-3">
                    <p className="text-sm font-semibold text-ink">{user.displayName}</p>
                    <p className="mt-0.5 text-xs text-ink/45">
                      {user.username} · {role ? ROLE_LABEL[role] : ''}
                    </p>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUserOpen(false);
                        setPwdOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] text-ink/70 transition hover:bg-ink/[0.05]"
                    >
                      <KeyRound size={15} /> 修改密码
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] text-[#A63727] transition hover:bg-[#FBEAE7]"
                    >
                      <LogOut size={15} /> 退出登录
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] p-3 pb-12 sm:p-5 lg:p-6">
          <Outlet />
        </main>
      </div>

      <Modal
        open={pwdOpen}
        onClose={() => setPwdOpen(false)}
        title="修改登录密码"
        subtitle={`当前账号：${user.username}`}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPwdOpen(false)} disabled={savingPwd}>
              取消
            </Button>
            <Button onClick={submitPassword} loading={savingPwd}>
              保存新密码
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="原密码" required>
            <Input type="password" value={oldPwd} onChange={(e) => setOldPwd(e.target.value)} placeholder="请输入当前密码" />
          </Field>
          <Field label="新密码" required hint="至少 6 位">
            <Input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="请输入新密码" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
