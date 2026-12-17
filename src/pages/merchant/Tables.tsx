import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import type { TableInfo } from '@shared/types';
import { api } from '../../lib/api';
import { appUrl } from '../../lib/url';
import { useAuth } from '../../lib/auth';
import { money } from '../../lib/format';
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
} from '../../components/ui';

const STATE_LABEL: Record<string, string> = { idle: '空闲', dining: '用餐中', billing: '待结账' };

export function Tables() {
  const { activeStoreId, membership, role } = useAuth();
  const toast = useToast();
  const canEdit = role === 'owner' || role === 'manager';

  const [tables, setTables] = useState<TableInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TableInfo | null>(null);
  const [form, setForm] = useState({ name: '', capacity: '4', area: '大厅', sort: '0' });
  const [saving, setSaving] = useState(false);

  const [qrTableId, setQrTableId] = useState<number | null>(null);
  const [deleteTable, setDeleteTable] = useState<TableInfo | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resetTable, setResetTable] = useState<TableInfo | null>(null);
  const [resetting, setResetting] = useState(false);
  const qrRef = useRef<HTMLCanvasElement>(null);

  const load = useCallback(async () => {
    if (!activeStoreId) return;
    try {
      const res = await api<{ tables: TableInfo[] }>('/api/merchant/tables', { storeId: activeStoreId });
      setTables(res.tables);
    } catch (err: any) {
      toast.error(err?.message || '桌台加载失败');
    } finally {
      setLoading(false);
    }
  }, [activeStoreId, toast]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const qrTable = tables.find((t) => t.id === qrTableId) || null;
  const qrUrl = qrTable ? appUrl(`/t/${qrTable.qrToken}`) : '';

  function openCreate() {
    setEditing(null);
    const nextNum = tables.length + 1;
    setForm({ name: `A${String(nextNum).padStart(2, '0')}`, capacity: '4', area: '大厅', sort: String(tables.length * 10) });
    setFormOpen(true);
  }

  function openEdit(t: TableInfo) {
    setEditing(t);
    setForm({ name: t.name, capacity: String(t.capacity), area: t.area || '', sort: String(t.sort) });
    setFormOpen(true);
  }

  async function submit() {
    if (!activeStoreId || saving) return;
    if (!form.name.trim()) {
      toast.error('请输入桌台名称');
      return;
    }
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) {
      toast.error('座位数需为 1 - 100 的整数');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        capacity,
        area: form.area.trim(),
        sort: Number(form.sort) || 0,
      };
      if (editing) {
        await api(`/api/merchant/tables/${editing.id}`, { method: 'PATCH', body: payload, storeId: activeStoreId });
        toast.success('桌台已更新');
      } else {
        await api('/api/merchant/tables', { method: 'POST', body: payload, storeId: activeStoreId });
        toast.success('桌台已添加');
      }
      setFormOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTable || !activeStoreId) return;
    setDeleting(true);
    try {
      await api(`/api/merchant/tables/${deleteTable.id}`, { method: 'DELETE', storeId: activeStoreId });
      toast.success(`已删除桌台 ${deleteTable.name}`);
      setDeleteTable(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || '删除失败');
    } finally {
      setDeleting(false);
    }
  }

  async function confirmReset() {
    if (!resetTable || !activeStoreId) return;
    setResetting(true);
    try {
      const res = await api<{ table: TableInfo }>(`/api/merchant/tables/${resetTable.id}/qr-token`, {
        method: 'PATCH',
        storeId: activeStoreId,
      });
      setTables((prev) => prev.map((t) => (t.id === resetTable.id ? res.table : t)));
      toast.success('二维码已重置，旧二维码立即失效');
      setResetTable(null);
    } catch (err: any) {
      toast.error(err?.message || '重置失败');
    } finally {
      setResetting(false);
    }
  }

  async function copyLink() {
    if (!qrUrl) return;
    try {
      await navigator.clipboard.writeText(qrUrl);
      toast.success('点餐链接已复制');
    } catch {
      toast.error('复制失败，请手动复制链接');
    }
  }

  function downloadQr() {
    const canvas = qrRef.current;
    if (!canvas || !qrTable) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `桌台-${qrTable.name}-点餐二维码.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success('二维码图片已下载');
  }

  function printQr() {
    const canvas = qrRef.current;
    if (!canvas || !qrTable) return;
    const dataUrl = canvas.toDataURL('image/png');
    const win = window.open('', '_blank', 'width=520,height=720');
    if (!win) {
      toast.error('浏览器阻止了打印窗口，请允许弹窗后重试');
      return;
    }
    win.document.write(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" /><title>${qrTable.name} 桌点餐码</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif; background: #fff; color: #211a14; }
  .card { width: 340px; padding: 34px 28px 30px; border-radius: 24px; border: 2px solid #211a14; text-align: center; }
  .brand { font-size: 12px; letter-spacing: 6px; color: #888; }
  h1 { margin: 12px 0 2px; font-size: 24px; letter-spacing: 1px; }
  .sub { color: #666; font-size: 13px; margin-bottom: 18px; }
  .table { display: inline-block; background: #D85A2B; color: #fff; font-size: 20px; font-weight: 700; padding: 6px 20px; border-radius: 999px; margin-bottom: 18px; }
  img { width: 240px; height: 240px; display: block; margin: 0 auto; }
  .tip { margin-top: 16px; font-size: 12px; color: #555; line-height: 1.7; }
  @media print { .card { border-color: #000; } }
</style></head>
<body>
  <div class="card">
    <div class="brand">食 刻 扫 码 点 餐</div>
    <h1>${membership?.storeName || '门店点餐'}</h1>
    <div class="sub">微信扫描二维码 · 自助点餐</div>
    <div class="table">${qrTable.name} 桌</div>
    <img src="${dataUrl}" alt="点餐二维码" />
    <div class="tip">扫码后选择菜品下单<br/>支持在线支付与餐后付款</div>
  </div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 150); }; window.onafterprint = function(){ window.close(); };</script>
</body></html>`);
    win.document.close();
  }

  if (loading) return <PageLoader label="正在加载桌台…" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold text-ink">桌台二维码</h1>
          <p className="mt-1 text-[13px] text-ink/50">
            为每张桌台生成专属点餐二维码，顾客扫码即可下单。
            {!canEdit && ' 当前账号仅可查看与下载二维码。'}
          </p>
        </div>
        {canEdit && (
          <Button size="sm" onClick={openCreate}>
            <Plus size={15} /> 新增桌台
          </Button>
        )}
      </div>

      {tables.length === 0 ? (
        <div className="rounded-3xl border border-line bg-paper">
          <EmptyState
            icon={<QrCode size={24} />}
            title="还没有桌台"
            description="添加桌台后系统会自动生成专属二维码，可直接打印贴在桌角。"
            action={
              canEdit ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus size={14} /> 新增桌台
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tables.map((t) => (
            <article key={t.id} className="rounded-2xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.02] transition hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      'flex h-12 w-12 items-center justify-center rounded-2xl font-serif text-lg font-bold',
                      t.state === 'dining'
                        ? 'bg-brand text-white'
                        : t.state === 'billing'
                          ? 'bg-[#B98532] text-white'
                          : 'bg-cream text-ink/55',
                    )}
                  >
                    {t.name}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-serif text-[17px] font-bold text-ink">{t.name} 桌</h3>
                      <Badge tone={t.state === 'idle' ? 'gray' : t.state === 'billing' ? 'amber' : 'brand'}>
                        {STATE_LABEL[t.state || 'idle']}
                      </Badge>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink/45">
                      <Users size={12} /> {t.capacity} 人位 · {t.area || '大厅'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center gap-4 rounded-xl bg-cream/60 px-3 py-2 text-[11px] text-ink/50">
                <span>进行中订单 <b className="text-ink/80 tabular">{t.activeOrderCount ?? 0}</b></span>
                <span>消费 <b className="text-ink/80 tabular">{money(t.activeTotalCents ?? 0)}</b></span>
                {(t.unpaidCents ?? 0) > 0 && <span className="ml-auto font-semibold text-[#94631A]">待收 {money(t.unpaidCents || 0)}</span>}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button size="xs" variant="dark" onClick={() => setQrTableId(t.id)}>
                  <QrCode size={13} /> 查看二维码
                </Button>
                <a href={appUrl(`/t/${t.qrToken}`)} target="_blank" rel="noreferrer">
                  <Button size="xs" variant="ghost">
                    <ExternalLink size={13} /> 打开点餐页
                  </Button>
                </a>
                {canEdit && (
                  <>
                    <Button size="xs" variant="ghost" onClick={() => openEdit(t)}>
                      <Pencil size={13} /> 编辑
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setResetTable(t)}>
                      <RefreshCw size={13} /> 重置码
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setDeleteTable(t)}
                      className="text-[#A63727] hover:bg-[#FBEAE7]"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* 二维码弹窗 */}
      <Modal
        open={!!qrTable}
        onClose={() => setQrTableId(null)}
        size="sm"
        title={qrTable ? `${qrTable.name} 桌 · 点餐二维码` : '点餐二维码'}
        subtitle={`${membership?.storeName || ''} · ${qrTable?.area || '大厅'} · ${qrTable?.capacity || 0} 人位`}
        footer={
          qrTable ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <Button variant="outline" size="sm" onClick={copyLink}>
                <Copy size={14} /> 复制链接
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={printQr}>
                  <Printer size={14} /> 打印
                </Button>
                <Button size="sm" onClick={downloadQr}>
                  <Download size={14} /> 下载图片
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {qrTable && (
          <div className="flex flex-col items-center py-2 text-center">
            <div className="rounded-[26px] border-2 border-ink bg-white p-5 shadow-lg shadow-ink/10">
              <p className="text-[9px] font-semibold uppercase tracking-[0.3em] text-ink/35">食刻扫码点餐</p>
              <QRCodeCanvas ref={qrRef} value={qrUrl} size={220} level="M" marginSize={2} />
              <p className="mt-1 font-serif text-lg font-bold text-ink">{qrTable.name} 桌</p>
              <p className="text-[11px] text-ink/40">微信扫码 · 自助点餐</p>
            </div>
            <p className="mt-4 break-all rounded-xl bg-cream/70 px-3 py-2 text-[11px] text-ink/45">{qrUrl}</p>
            <p className="mt-3 text-xs leading-relaxed text-ink/45">
              建议将二维码打印后贴在桌角。如二维码泄露，可点击桌台上的“重置码”，旧码将立即失效。
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  if (qrTable) setResetTable(qrTable);
                }}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#A63727] hover:underline"
              >
                <RefreshCw size={13} /> 重置该桌台二维码
              </button>
            )}
          </div>
        )}
      </Modal>

      {/* 新增/编辑桌台 */}
      <Modal
        open={formOpen}
        onClose={() => {
          if (!saving) setFormOpen(false);
        }}
        size="sm"
        title={editing ? `编辑桌台 · ${editing.name}` : '新增桌台'}
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
              取消
            </Button>
            <Button onClick={submit} loading={saving}>
              保存
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="桌台名称" required hint="如 A01、B02">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={20} placeholder="例如：A08" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="座位数" required>
              <Input
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                inputMode="numeric"
                placeholder="4"
              />
            </Field>
            <Field label="排序" hint="越小越前">
              <Input value={form.sort} onChange={(e) => setForm({ ...form, sort: e.target.value })} inputMode="numeric" />
            </Field>
          </div>
          <Field label="区域">
            <Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} maxLength={20} placeholder="大厅 / 包间 / 窗边" />
          </Field>
          {!editing && <p className="rounded-xl bg-cream/70 px-3 py-2 text-[11px] leading-relaxed text-ink/45">保存后系统会自动生成专属点餐二维码，可在桌台列表中查看、下载或打印。</p>}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTable}
        onClose={() => setDeleteTable(null)}
        onConfirm={confirmDelete}
        title={`删除桌台 ${deleteTable?.name || ''}？`}
        description="删除后该桌台二维码将失效；若桌台还有进行中的订单，需先结账清台。"
        confirmText="确认删除"
        tone="danger"
        loading={deleting}
      />

      <ConfirmDialog
        open={!!resetTable}
        onClose={() => setResetTable(null)}
        onConfirm={confirmReset}
        title={`重置 ${resetTable?.name || ''} 桌二维码？`}
        description="重置后原二维码立即失效，已打印的旧码需要重新打印替换。"
        confirmText="确认重置"
        tone="danger"
        loading={resetting}
      />
    </div>
  );
}
