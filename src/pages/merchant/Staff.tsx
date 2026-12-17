import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, ShieldCheck, UserPlus, Users } from 'lucide-react';
import type { Role } from '@shared/types';
import { ROLE_LABEL } from '@shared/types';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  Modal,
  PageLoader,
  Select,
  Toggle,
} from '../../components/ui';

interface StaffRow {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  active: boolean;
  createdAt: string;
  isSelf: boolean;
}

const ROLE_DESC: Record<Role, string> = {
  owner: '拥有全部门店与功能权限，可管理店长',
  manager: '管理订单、菜单、桌台、营销、报表与员工',
  cashier: '处理订单、收银、桌台与查看菜单',
  kitchen: '仅可进入后厨出餐看板',
};

const ROLE_TONE: Record<Role, 'brand' | 'jade' | 'blue' | 'amber'> = {
  owner: 'brand',
  manager: 'jade',
  cashier: 'blue',
  kitchen: 'amber',
};

export function Staff() {
  const { activeStoreId, role: myRole, user } = useAuth();
  const toast = useToast();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [form, setForm] = useState({ username: '', displayName: '', password: '', role: 'cashier' as Role, active: true });
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!activeStoreId) return;
    try {
      const res = await api<{ staff: StaffRow[]; myRole: Role }>('/api/merchant/staff', { storeId: activeStoreId });
      setStaff(res.staff);
    } catch (err: any) {
      toast.error(err?.message || '员工加载失败');
    } finally {
      setLoading(false);
    }
  }, [activeStoreId, toast]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({ username: '', displayName: '', password: '', role: myRole === 'owner' ? 'manager' : 'cashier', active: true });
    setModalOpen(true);
  }

  function openEdit(row: StaffRow) {
    setEditing(row);
    setForm({ username: row.username, displayName: row.displayName, password: '', role: row.role, active: row.active });
    setModalOpen(true);
  }

  async function submit() {
    if (!activeStoreId || saving) return;
    if (!form.displayName.trim()) {
      toast.error('请输入员工姓名');
      return;
    }
    if (!editing) {
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(form.username.trim())) {
        toast.error('登录账号需为 3-20 位字母、数字或下划线');
        return;
      }
      if (form.password.length < 6) {
        toast.error('初始密码至少 6 位');
        return;
      }
    } else if (form.password && form.password.length < 6) {
      toast.error('新密码至少 6 位');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const body: any = {
          displayName: form.displayName.trim(),
          role: form.role,
          active: form.active,
        };
        if (form.password) body.password = form.password;
        await api(`/api/merchant/staff/${editing.id}`, { method: 'PATCH', body, storeId: activeStoreId });
        toast.success('员工信息已更新');
      } else {
        await api('/api/merchant/staff', {
          method: 'POST',
          body: {
            username: form.username.trim(),
            displayName: form.displayName.trim(),
            password: form.password,
            role: form.role,
          },
          storeId: activeStoreId,
        });
        toast.success('员工账号已创建');
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(row: StaffRow) {
    if (!activeStoreId) return;
    setTogglingId(row.id);
    try {
      await api(`/api/merchant/staff/${row.id}`, {
        method: 'PATCH',
        body: { active: !row.active },
        storeId: activeStoreId,
      });
      setStaff((prev) => prev.map((s) => (s.id === row.id ? { ...s, active: !row.active } : s)));
      toast.success(!row.active ? `已启用 ${row.displayName}` : `已停用 ${row.displayName}`);
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setTogglingId(null);
    }
  }

  if (loading) return <PageLoader label="正在加载员工…" />;

  const creatableRoles: Role[] = myRole === 'owner' ? ['manager', 'cashier', 'kitchen'] : ['cashier', 'kitchen'];
  const currentUserId: number | undefined = user?.id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold text-ink">员工管理</h1>
          <p className="mt-1 text-[13px] text-ink/50">为店员分配账号与角色，不同角色只能看到对应功能的页面。</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <UserPlus size={15} /> 新增员工
        </Button>
      </div>

      {/* 角色说明 */}
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {(['owner', 'manager', 'cashier', 'kitchen'] as Role[]).map((r) => (
          <div key={r} className="rounded-2xl border border-line bg-paper p-3.5">
            <div className="flex items-center gap-2">
              <Badge tone={ROLE_TONE[r]}>{ROLE_LABEL[r]}</Badge>
              <span className="text-[11px] text-ink/35">{staff.filter((s) => s.role === r).length} 人</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink/50">{ROLE_DESC[r]}</p>
          </div>
        ))}
      </div>

      {staff.length === 0 ? (
        <div className="rounded-3xl border border-line bg-paper">
          <EmptyState icon={<Users size={24} />} title="还没有员工" description="添加员工账号后即可登录商家后台。" action={<Button size="sm" onClick={openCreate}><Plus size={14} /> 新增员工</Button>} />
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-line bg-paper shadow-sm shadow-ink/[0.03]">
          <div className="hidden grid-cols-[minmax(0,1.6fr)_100px_minmax(0,1fr)_120px_150px] gap-3 border-b border-line bg-cream/50 px-5 py-3 text-[11px] font-medium uppercase tracking-wider text-ink/35 md:grid">
            <span>员工</span>
            <span>角色</span>
            <span>登录账号</span>
            <span>状态</span>
            <span className="text-right">操作</span>
          </div>
          <div className="divide-y divide-line/70">
            {staff.map((row) => {
              const isSelf = row.isSelf || row.id === currentUserId;
              const protectedRow = row.role === 'owner' || isSelf;
              const canManage = !protectedRow && !(myRole !== 'owner' && row.role === 'manager');
              return (
                <div
                  key={row.id}
                  className={cn(
                    'flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5 md:grid md:grid-cols-[minmax(0,1.6fr)_100px_minmax(0,1fr)_120px_150px]',
                    !row.active && 'bg-cream/30 opacity-70',
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 md:flex-none">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-ink font-serif text-sm font-bold text-cream">
                      {row.displayName.slice(0, 1)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-ink">{row.displayName}</p>
                        {isSelf && <Badge tone="gray">我</Badge>}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-ink/40 md:hidden">@{row.username}</p>
                    </div>
                  </div>

                  <div className="md:flex md:items-center">
                    <Badge tone={ROLE_TONE[row.role]}>{ROLE_LABEL[row.role]}</Badge>
                  </div>

                  <div className="hidden min-w-0 md:block">
                    <span className="font-mono text-xs text-ink/55">{row.username}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={cn('h-2 w-2 rounded-full', row.active ? 'bg-jade' : 'bg-ink/25')} />
                    <span className="text-xs text-ink/55">{row.active ? '正常' : '已停用'}</span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 md:justify-end">
                    {canManage ? (
                      <>
                        <Toggle
                          size="sm"
                          checked={row.active}
                          disabled={togglingId === row.id}
                          onChange={() => toggleActive(row)}
                          label="账号启用状态"
                        />
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="rounded-lg p-1.5 text-ink/45 transition hover:bg-ink/[0.06] hover:text-ink"
                          title="编辑 / 重置密码"
                        >
                          <Pencil size={15} />
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-ink/30" title="受保护账号，不可在此修改">
                        <ShieldCheck size={13} /> {isSelf ? '当前账号' : '不可修改'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-paper/70 px-4 py-3 text-xs leading-relaxed text-ink/45">
        <KeyRound size={15} className="mt-0.5 shrink-0 text-ink/35" />
        <div>
          <p>员工可登录后在右上角头像菜单中自行修改密码。老板账号、当前登录账号以及店长账号受保护，不能在此修改；如需修改自己的密码，请使用右上角「修改密码」。</p>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        size="sm"
        title={editing ? `编辑员工 · ${editing.displayName}` : '新增员工'}
        subtitle={editing ? `登录账号：${editing.username}` : '创建后员工即可使用账号密码登录商家后台'}
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              取消
            </Button>
            <Button onClick={submit} loading={saving}>
              {editing ? '保存修改' : '创建员工'}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          {!editing && (
            <Field label="登录账号" required hint="3-20 位字母、数字或下划线">
              <Input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') })}
                maxLength={20}
                placeholder="例如：xiaozhou"
                autoComplete="off"
              />
            </Field>
          )}
          <Field label="员工姓名" required>
            <Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={20} placeholder="例如：小周" />
          </Field>
          <Field label={editing ? '重置密码' : '初始密码'} required={!editing} hint={editing ? '留空则不修改密码' : '至少 6 位'}>
            <Input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={editing ? '输入新密码（留空不改）' : '请输入初始密码'}
              autoComplete="new-password"
            />
          </Field>
          <Field label="角色" required hint={ROLE_DESC[form.role]}>
            <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {(editing ? creatableRoles : creatableRoles).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
          </Field>
          {editing && (
            <div className="flex items-center justify-between rounded-2xl bg-cream/70 px-4 py-3">
              <div>
                <p className="text-[13px] font-medium text-ink">账号启用</p>
                <p className="mt-0.5 text-[11px] text-ink/40">停用后该员工将无法登录</p>
              </div>
              <Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
