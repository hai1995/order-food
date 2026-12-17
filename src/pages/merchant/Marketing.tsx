import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, Copy, Pencil, Plus, Tag, Ticket, Trash2 } from 'lucide-react';
import type { Coupon } from '@shared/types';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { centsToInput, couponValueText, formatDateShort, money, toCents } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageLoader,
  Select,
  Textarea,
  Toggle,
} from '../../components/ui';

const STATUS_META: Record<string, { label: string; tone: 'jade' | 'gray' | 'amber' | 'red' | 'brand' }> = {
  available: { label: '进行中', tone: 'jade' },
  used_up: { label: '已用完', tone: 'gray' },
  expired: { label: '已过期', tone: 'gray' },
  disabled: { label: '已停用', tone: 'gray' },
  upcoming: { label: '未开始', tone: 'amber' },
};

interface FormState {
  code: string;
  title: string;
  description: string;
  type: 'fixed' | 'rate';
  value: string;
  minSpend: string;
  maxDiscount: string;
  total: string;
  active: boolean;
  startsAt: string;
  endsAt: string;
}

const emptyForm: FormState = {
  code: '',
  title: '',
  description: '',
  type: 'fixed',
  value: '',
  minSpend: '',
  maxDiscount: '',
  total: '',
  active: true,
  startsAt: '',
  endsAt: '',
};

function dateInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function Marketing() {
  const { activeStoreId } = useAuth();
  const toast = useToast();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [toggleId, setToggleId] = useState<number | null>(null);
  const [deleteCoupon, setDeleteCoupon] = useState<Coupon | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!activeStoreId) return;
    try {
      const res = await api<{ coupons: Coupon[] }>('/api/merchant/coupons', { storeId: activeStoreId });
      setCoupons(res.coupons);
    } catch (err: any) {
      toast.error(err?.message || '优惠券加载失败');
    } finally {
      setLoading(false);
    }
  }, [activeStoreId, toast]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const stats = useMemo(() => {
    return {
      total: coupons.length,
      active: coupons.filter((c) => c.status === 'available').length,
      used: coupons.reduce((s, c) => s + c.usedCount, 0),
    };
  }, [coupons]);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm });
    setModalOpen(true);
  }

  function openEdit(c: Coupon) {
    setEditing(c);
    setForm({
      code: c.code,
      title: c.title,
      description: c.description || '',
      type: c.type,
      value: c.type === 'fixed' ? centsToInput(c.value) : String(c.value),
      minSpend: centsToInput(c.minSpendCents),
      maxDiscount: centsToInput(c.maxDiscountCents),
      total: c.total == null ? '' : String(c.total),
      active: c.active,
      startsAt: dateInput(c.startsAt),
      endsAt: dateInput(c.endsAt),
    });
    setModalOpen(true);
  }

  async function submit() {
    if (!activeStoreId || saving) return;
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,16}$/.test(code)) {
      toast.error('券码需为 2-16 位字母或数字');
      return;
    }
    if (!form.title.trim()) {
      toast.error('请输入优惠券标题');
      return;
    }
    const numValue = Number(form.value);
    if (!form.value.trim() || !Number.isFinite(numValue) || numValue <= 0) {
      toast.error(form.type === 'fixed' ? '请输入立减金额' : '请输入折扣（如 8.8）');
      return;
    }
    if (form.type === 'rate' && (numValue >= 10 || numValue <= 0)) {
      toast.error('折扣需为 0.1 - 9.9 之间的数字，如 8.8 表示 8.8 折');
      return;
    }
    if (form.total.trim() && (!Number.isInteger(Number(form.total)) || Number(form.total) < 0)) {
      toast.error('发放总量需为非负整数，留空表示不限量');
      return;
    }
    if (form.startsAt && form.endsAt && form.startsAt > form.endsAt) {
      toast.error('结束日期不能早于开始日期');
      return;
    }
    const payload = {
      code,
      title: form.title.trim(),
      description: form.description.trim(),
      type: form.type,
      value: form.type === 'fixed' ? toCents(form.value) : Math.round(numValue * 10) / 10,
      minSpendCents: form.minSpend.trim() ? toCents(form.minSpend) : 0,
      maxDiscountCents: form.type === 'rate' && form.maxDiscount.trim() ? toCents(form.maxDiscount) : null,
      total: form.total.trim() === '' ? null : Number(form.total),
      active: form.active,
      startsAt: form.startsAt ? new Date(`${form.startsAt}T00:00:00`).toISOString() : null,
      endsAt: form.endsAt ? new Date(`${form.endsAt}T23:59:59`).toISOString() : null,
    };
    setSaving(true);
    try {
      if (editing) {
        await api(`/api/merchant/coupons/${editing.id}`, { method: 'PATCH', body: payload, storeId: activeStoreId });
        toast.success('优惠券已更新');
      } else {
        await api('/api/merchant/coupons', { method: 'POST', body: payload, storeId: activeStoreId });
        toast.success('优惠券已创建');
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(c: Coupon) {
    if (!activeStoreId) return;
    setToggleId(c.id);
    try {
      const res = await api<{ coupon: Coupon }>(`/api/merchant/coupons/${c.id}`, {
        method: 'PATCH',
        body: { active: !c.active },
        storeId: activeStoreId,
      });
      setCoupons((prev) => prev.map((x) => (x.id === c.id ? res.coupon : x)));
      toast.success(!c.active ? `「${c.title}」已启用` : `「${c.title}」已停用`);
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setToggleId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteCoupon || !activeStoreId) return;
    setDeleting(true);
    try {
      await api(`/api/merchant/coupons/${deleteCoupon.id}`, { method: 'DELETE', storeId: activeStoreId });
      toast.success('优惠券已删除');
      setDeleteCoupon(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || '删除失败');
    } finally {
      setDeleting(false);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`已复制券码 ${code}`);
    } catch {
      toast.error('复制失败');
    }
  }

  if (loading) return <PageLoader label="正在加载优惠活动…" />;

  const previewValue = form.type === 'fixed' ? toCents(form.value) : Number(form.value || 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold text-ink">优惠营销</h1>
          <p className="mt-1 text-[13px] text-ink/50">创建满减券与折扣券，顾客下单时可直接选用或输入券码。</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus size={15} /> 新建优惠券
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-line bg-paper p-4">
          <p className="text-xs text-ink/45">全部优惠券</p>
          <p className="mt-1.5 font-serif text-2xl font-bold text-ink tabular">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-line bg-paper p-4">
          <p className="text-xs text-ink/45">进行中</p>
          <p className="mt-1.5 font-serif text-2xl font-bold text-jade tabular">{stats.active}</p>
        </div>
        <div className="rounded-2xl border border-line bg-paper p-4">
          <p className="text-xs text-ink/45">累计使用</p>
          <p className="mt-1.5 font-serif text-2xl font-bold text-brand tabular">{stats.used}</p>
        </div>
      </div>

      {coupons.length === 0 ? (
        <div className="rounded-3xl border border-line bg-paper">
          <EmptyState
            icon={<Ticket size={24} />}
            title="还没有优惠券"
            description="创建一张满减券或折扣券，吸引顾客再次光临。"
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus size={14} /> 新建优惠券
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {coupons.map((c) => {
            const meta = STATUS_META[c.status || 'disabled'] || STATUS_META.disabled;
            return (
              <article key={c.id} className={cn('relative flex overflow-hidden rounded-2xl border border-line bg-paper shadow-sm shadow-ink/[0.02]', !c.active && 'opacity-75')}>
                <div
                  className={cn(
                    'flex w-[124px] shrink-0 flex-col items-center justify-center border-r border-dashed px-3 py-5 text-center',
                    c.active ? 'border-brand/25 bg-gradient-to-br from-[#FDF1E8] to-[#F8DFCE] text-brand-dark' : 'border-line bg-cream/70 text-ink/45',
                  )}
                >
                  <span className="font-serif text-[28px] font-bold leading-none tabular">
                    {c.type === 'fixed' ? (
                      <>
                        <span className="text-sm font-semibold">¥</span>
                        {Number((c.value / 100).toFixed(2)).toString().replace(/\.00$/, '')}
                      </>
                    ) : (
                      <>
                        {Number(c.value.toFixed(1))}
                        <span className="text-sm font-semibold">折</span>
                      </>
                    )}
                  </span>
                  <span className="mt-1.5 text-[10px] font-medium opacity-75">
                    {c.minSpendCents > 0 ? `满 ${money(c.minSpendCents)} 可用` : '无门槛使用'}
                  </span>
                  {c.type === 'rate' && c.maxDiscountCents ? (
                    <span className="mt-0.5 text-[10px] opacity-60">最高减 {money(c.maxDiscountCents)}</span>
                  ) : null}
                </div>

                <div className="min-w-0 flex-1 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate text-[15px] font-semibold text-ink">{c.title}</h3>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyCode(c.code)}
                        className="mt-1 inline-flex items-center gap-1 rounded-md bg-cream px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink/65 transition hover:bg-cream-deep"
                        title="点击复制券码"
                      >
                        {c.code} <Copy size={11} />
                      </button>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Toggle
                        size="sm"
                        checked={c.active}
                        disabled={toggleId === c.id}
                        onChange={() => toggleActive(c)}
                        label="启用状态"
                      />
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="rounded-lg p-1.5 text-ink/40 transition hover:bg-ink/[0.06] hover:text-ink"
                        aria-label="编辑"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteCoupon(c)}
                        className="rounded-lg p-1.5 text-ink/40 transition hover:bg-[#FBEAE7] hover:text-[#A63727]"
                        aria-label="删除"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {c.description && <p className="mt-1.5 text-xs leading-relaxed text-ink/45">{c.description}</p>}

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink/45">
                    <span className="flex items-center gap-1">
                      <Tag size={12} /> {couponValueText(c.type, c.value)} · 满 {money(c.minSpendCents)}
                    </span>
                    <span>
                      已用 <b className="text-ink/70 tabular">{c.usedCount}</b>
                      {c.total != null ? ` / ${c.total}` : ' / 不限量'}
                    </span>
                    {(c.startsAt || c.endsAt) && (
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock size={12} />
                        {c.startsAt ? formatDateShort(c.startsAt) : '即日'} - {c.endsAt ? formatDateShort(c.endsAt) : '长期'}
                      </span>
                    )}
                  </div>
                  {c.total != null && c.total > 0 && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-cream">
                      <div
                        className="h-full rounded-full bg-brand transition-all"
                        style={{ width: `${Math.min(100, Math.round((c.usedCount / c.total) * 100))}%` }}
                      />
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 编辑弹窗 */}
      <Modal
        open={modalOpen}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        size="md"
        title={editing ? `编辑优惠券 · ${editing.code}` : '新建优惠券'}
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              取消
            </Button>
            <Button onClick={submit} loading={saving}>
              保存优惠券
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {/* 预览 */}
          <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#FDF1E8] to-cream px-4 py-3">
            <span className="flex h-11 w-[72px] shrink-0 flex-col items-center justify-center rounded-xl bg-brand text-white">
              <span className="font-serif text-lg font-bold leading-none tabular">
                {form.type === 'fixed' ? `¥${form.value || '0'}` : `${form.value || '8.8'}折`}
              </span>
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{form.title || '优惠券标题'}</p>
              <p className="mt-0.5 text-[11px] text-ink/45">
                {form.minSpend.trim() ? `满 ${form.minSpend} 元可用` : '无门槛'}
                {form.type === 'rate' && form.maxDiscount.trim() ? ` · 最高减 ${form.maxDiscount} 元` : ''}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="券码" required hint="大写字母或数字">
              <Input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                maxLength={16}
                placeholder="例如：NEWCUSTOMER"
                className="font-mono uppercase tracking-wider"
              />
            </Field>
            <Field label="优惠券标题" required>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={30} placeholder="例如：新客立减 5 元" />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="优惠类型" required>
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'fixed' | 'rate' })}>
                <option value="fixed">满减券（立减金额）</option>
                <option value="rate">折扣券（打折）</option>
              </Select>
            </Field>
            <Field label={form.type === 'fixed' ? '立减金额（元）' : '折扣（如 8.8 折）'} required>
              <Input
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                inputMode="decimal"
                placeholder={form.type === 'fixed' ? '5' : '8.8'}
              />
            </Field>
            <Field label="使用门槛（元）" hint="0 为无门槛">
              <Input
                value={form.minSpend}
                onChange={(e) => setForm({ ...form, minSpend: e.target.value })}
                inputMode="decimal"
                placeholder="例如：50"
              />
            </Field>
          </div>

          {form.type === 'rate' && (
            <Field label="最高优惠金额（元）" hint="选填，防止折扣券减太多">
              <Input
                value={form.maxDiscount}
                onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })}
                inputMode="decimal"
                placeholder="例如：20"
              />
            </Field>
          )}

          <Field label="使用说明">
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              maxLength={100}
              placeholder="展示在顾客端优惠券上的补充说明"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="发放总量" hint="留空不限量">
              <Input value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} inputMode="numeric" placeholder="例如：200" />
            </Field>
            <div>
              <span className="mb-1.5 block text-[13px] font-medium text-ink/80">启用状态</span>
              <div className="flex h-[42px] items-center gap-2">
                <Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
                <span className="text-xs text-ink/50">{form.active ? '启用，顾客可用' : '停用，仅后台可见'}</span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="开始日期" hint="选填">
              <Input type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            </Field>
            <Field label="结束日期" hint="选填">
              <Input type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
            </Field>
          </div>
          <p className="text-[11px] text-ink/35">
            当前面额预览：{form.type === 'fixed' ? money(previewValue) : `${previewValue || 0} 折`}。立减金额会在顾客下单时直接抵扣。
          </p>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteCoupon}
        onClose={() => setDeleteCoupon(null)}
        onConfirm={confirmDelete}
        title={`删除优惠券「${deleteCoupon?.title || ''}」？`}
        description={
          deleteCoupon && deleteCoupon.usedCount > 0
            ? '该优惠券已有使用记录，为保留账务记录建议停用而不是删除。'
            : '删除后无法恢复，顾客将无法再使用该券码。'
        }
        confirmText="确认删除"
        tone="danger"
        loading={deleting}
      />
    </div>
  );
}
