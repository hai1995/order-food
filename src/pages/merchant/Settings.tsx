import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  ImagePlus,
  MapPin,
  Phone,
  Save,
  Store,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { PublicStore } from '@shared/types';
import { api, uploadImage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { centsToInput, money, toCents } from '../../lib/format';
import { cn } from '../../lib/utils';
import { useToast } from '../../lib/toast';
import { Button, Field, Input, PageLoader, Textarea, Toggle } from '../../components/ui';
import { StoreStamp } from '../../components/Logo';

interface StoreForm {
  name: string;
  tagline: string;
  description: string;
  phone: string;
  address: string;
  notice: string;
  openTime: string;
  closeTime: string;
  packingFee: string;
  receiptFooter: string;
  logo: string;
  cover: string;
  autoAccept: boolean;
  allowPayLater: boolean;
}

export function Settings() {
  const { activeStoreId, refresh } = useAuth();
  const toast = useToast();
  const [store, setStore] = useState<PublicStore | null>(null);
  const [form, setForm] = useState<StoreForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [uploading, setUploading] = useState<'cover' | 'logo' | null>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!activeStoreId) return;
    try {
      const res = await api<{ store: PublicStore }>('/api/merchant/store', { storeId: activeStoreId });
      setStore(res.store);
      setForm({
        name: res.store.name,
        tagline: res.store.tagline || '',
        description: res.store.description || '',
        phone: res.store.phone || '',
        address: res.store.address || '',
        notice: res.store.notice || '',
        openTime: res.store.openTime || '10:00',
        closeTime: res.store.closeTime || '22:00',
        packingFee: centsToInput(res.store.packingFeeCents ?? 0) || '0',
        receiptFooter: res.store.receiptFooter || '',
        logo: res.store.logo || '',
        cover: res.store.cover || '',
        autoAccept: !!res.store.autoAccept,
        allowPayLater: !!res.store.allowPayLater,
      });
    } catch (err: any) {
      toast.error(err?.message || '门店信息加载失败');
    } finally {
      setLoading(false);
    }
  }, [activeStoreId, toast]);

  useEffect(() => {
    setLoading(true);
    setStore(null);
    load();
  }, [load]);

  async function upload(kind: 'cover' | 'logo', file: File) {
    if (!activeStoreId) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('仅支持 JPG / PNG / WebP 图片');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('图片不能超过 5MB');
      return;
    }
    setUploading(kind);
    try {
      const res = await uploadImage(file, activeStoreId);
      setForm((f) => (f ? { ...f, [kind]: res.url } : f));
      toast.success('图片已上传，保存后生效');
    } catch (err: any) {
      toast.error(err?.message || '上传失败');
    } finally {
      setUploading(null);
    }
  }

  async function save() {
    if (!activeStoreId || !form || !store || saving) return;
    if (!form.name.trim()) {
      toast.error('请输入门店名称');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(form.openTime) || !/^\d{2}:\d{2}$/.test(form.closeTime)) {
      toast.error('营业时间格式应为 HH:MM');
      return;
    }
    if (Number(form.packingFee) < 0 || !Number.isFinite(Number(form.packingFee))) {
      toast.error('打包费不合法');
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ store: PublicStore }>('/api/merchant/store', {
        method: 'PATCH',
        body: {
          name: form.name.trim(),
          tagline: form.tagline.trim(),
          description: form.description.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          notice: form.notice.trim(),
          openTime: form.openTime,
          closeTime: form.closeTime,
          packingFeeCents: toCents(form.packingFee || '0'),
          receiptFooter: form.receiptFooter.trim(),
          logo: form.logo.trim(),
          cover: form.cover.trim(),
          status: store.status,
          autoAccept: form.autoAccept,
          allowPayLater: form.allowPayLater,
        },
        storeId: activeStoreId,
      });
      setStore(res.store);
      toast.success('门店设置已保存');
      refresh();
    } catch (err: any) {
      toast.error(err?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function toggleBusiness() {
    if (!activeStoreId || !store || toggling) return;
    const next = store.status === 'open' ? 'closed' : 'open';
    setToggling(true);
    try {
      const res = await api<{ store: PublicStore }>('/api/merchant/store', {
        method: 'PATCH',
        body: { status: next },
        storeId: activeStoreId,
      });
      setStore(res.store);
      toast.success(next === 'open' ? '门店已开始营业' : '门店已设为休息中，顾客暂时无法下单');
      refresh();
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setToggling(false);
    }
  }

  if (loading || !form || !store) return <PageLoader label="正在加载门店设置…" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold text-ink">门店设置</h1>
          <p className="mt-1 text-[13px] text-ink/50">配置门店信息、营业状态、接单方式与收据抬头，保存后顾客端实时生效。</p>
        </div>
        <Button size="sm" onClick={save} loading={saving}>
          {!saving && <Save size={15} />} 保存设置
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {/* 基本信息 */}
          <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
            <h2 className="mb-4 flex items-center gap-2 font-serif text-[17px] font-bold text-ink">
              <Store size={17} className="text-brand" /> 基本信息
            </h2>
            <div className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="门店名称" required>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={40} />
                </Field>
                <Field label="一句话标语">
                  <Input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} maxLength={60} placeholder="现炒家常菜 · 一餐烟火气" />
                </Field>
              </div>
              <Field label="门店介绍">
                <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={400} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="联系电话">
                  <div className="relative">
                    <Phone size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/30" />
                    <Input className="pl-9" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={30} />
                  </div>
                </Field>
                <Field label="门店地址">
                  <div className="relative">
                    <MapPin size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/30" />
                    <Input className="pl-9" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={120} />
                  </div>
                </Field>
              </div>
              <Field label="顾客端公告">
                <Input value={form.notice} onChange={(e) => setForm({ ...form, notice: e.target.value })} maxLength={200} placeholder="出餐说明、活动提示等，会显示在点餐页顶部" />
              </Field>
            </div>
          </section>

          {/* 营业与接单 */}
          <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
            <h2 className="mb-4 flex items-center gap-2 font-serif text-[17px] font-bold text-ink">
              <Clock size={17} className="text-brand" /> 营业与接单
            </h2>
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="开门时间" required>
                  <Input type="time" value={form.openTime} onChange={(e) => setForm({ ...form, openTime: e.target.value })} />
                </Field>
                <Field label="打烊时间" required>
                  <Input type="time" value={form.closeTime} onChange={(e) => setForm({ ...form, closeTime: e.target.value })} />
                </Field>
              </div>
              <div className="divide-y divide-line/70 rounded-2xl border border-line bg-cream/40 px-4">
                <div className="flex items-center justify-between gap-4 py-3.5">
                  <div>
                    <p className="text-[13px] font-semibold text-ink">自动接单</p>
                    <p className="mt-0.5 text-xs text-ink/45">顾客支付成功后订单直接进入「制作中」，适合高峰期减少人工点击</p>
                  </div>
                  <Toggle checked={form.autoAccept} onChange={(v) => setForm({ ...form, autoAccept: v })} />
                </div>
                <div className="flex items-center justify-between gap-4 py-3.5">
                  <div>
                    <p className="text-[13px] font-semibold text-ink">允许餐后付款</p>
                    <p className="mt-0.5 text-xs text-ink/45">堂食顾客可先下单、用餐结束后到收银台结账</p>
                  </div>
                  <Toggle checked={form.allowPayLater} onChange={(v) => setForm({ ...form, allowPayLater: v })} />
                </div>
              </div>
              <Field label="到店自取打包费（元）" hint="0 表示不收">
                <Input value={form.packingFee} onChange={(e) => setForm({ ...form, packingFee: e.target.value })} inputMode="decimal" placeholder="0" className="!w-40" />
              </Field>
            </div>
          </section>

          {/* 收据与图片 */}
          <section className="rounded-3xl border border-line bg-paper p-4 shadow-sm shadow-ink/[0.03] sm:p-5">
            <h2 className="mb-4 flex items-center gap-2 font-serif text-[17px] font-bold text-ink">
              <UtensilsCrossed size={17} className="text-brand" /> 收据与门头图片
            </h2>
            <div className="space-y-4">
              <Field label="小票底部寄语">
                <Input value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} maxLength={120} placeholder="谢谢惠顾，欢迎常来吃饭。" />
              </Field>

              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-ink/80">封面图（点餐页顶部）</span>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="h-24 w-40 shrink-0 overflow-hidden rounded-xl border border-line bg-cream-deep">
                    {form.cover ? (
                      <img src={form.cover} alt="封面预览" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-ink/25"><ImagePlus size={22} /></div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={coverRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) upload('cover', f);
                          e.target.value = '';
                        }}
                      />
                      <Button variant="outline" size="sm" loading={uploading === 'cover'} onClick={() => coverRef.current?.click()}>
                        {uploading !== 'cover' && <Upload size={14} />} 上传封面
                      </Button>
                      {form.cover && (
                        <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, cover: '' })}>
                          <X size={14} /> 移除
                        </Button>
                      )}
                    </div>
                    <Input className="mt-2" value={form.cover} onChange={(e) => setForm({ ...form, cover: e.target.value })} placeholder="或粘贴图片地址" />
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-ink/80">门店 Logo</span>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line bg-cream-deep">
                    {form.logo ? (
                      <img src={form.logo} alt="Logo 预览" className="h-full w-full object-cover" />
                    ) : (
                      <StoreStamp name={form.name || '禾'} size={52} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={logoRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) upload('logo', f);
                          e.target.value = '';
                        }}
                      />
                      <Button variant="outline" size="sm" loading={uploading === 'logo'} onClick={() => logoRef.current?.click()}>
                        {uploading !== 'logo' && <Upload size={14} />} 上传 Logo
                      </Button>
                      {form.logo && (
                        <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, logo: '' })}>
                          <X size={14} /> 移除
                        </Button>
                      )}
                    </div>
                    <Input className="mt-2" value={form.logo} onChange={(e) => setForm({ ...form, logo: e.target.value })} placeholder="留空则使用店名首字印章" />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* 右侧：营业状态与预览 */}
        <div className="space-y-4 xl:sticky xl:top-[76px] xl:h-fit">
          <section
            className={cn(
              'rounded-3xl border p-5 shadow-sm transition',
              store.status === 'open' ? 'border-[#C8E0D2] bg-[#EEF6F1]' : 'border-line bg-cream',
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-ink/45">当前营业状态</p>
                <p className={cn('mt-1 font-serif text-2xl font-bold', store.status === 'open' ? 'text-jade-deep' : 'text-ink/60')}>
                  {store.status === 'open' ? '营业中' : '休息中'}
                </p>
              </div>
              <span
                className={cn(
                  'relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors',
                  store.status === 'open' ? 'bg-jade' : 'bg-ink/15',
                  toggling && 'opacity-60',
                )}
              >
                <button
                  type="button"
                  disabled={toggling}
                  onClick={toggleBusiness}
                  className="absolute inset-0 rounded-full"
                  aria-label="切换营业状态"
                >
                  <span
                    className={cn(
                      'absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-transform',
                      store.status === 'open' ? 'translate-x-[30px]' : 'translate-x-1',
                    )}
                  />
                </button>
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink/55">
              {store.status === 'open'
                ? '顾客可正常扫码下单。打烊或临时休息时请切换为休息中，顾客端会显示休息提示且无法下单。'
                : '顾客端显示休息中并暂停下单，已有订单不受影响。'}
            </p>
          </section>

          <section className="overflow-hidden rounded-3xl border border-line bg-paper shadow-sm">
            <div className="px-4 pb-2 pt-4">
              <p className="text-xs text-ink/40">顾客端预览</p>
            </div>
            <div className="px-4 pb-4">
              <div className="overflow-hidden rounded-2xl border border-line">
                <div className="relative h-28">
                  {form.cover ? (
                    <img src={form.cover} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-[#D8B38F] to-[#8C5E3C]" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/80 to-transparent" />
                  <div className="absolute bottom-2.5 left-3 flex items-center gap-2">
                    <StoreStamp name={form.name || '禾'} size={30} />
                    <div className="min-w-0 text-cream">
                      <p className="truncate font-serif text-sm font-bold">{form.name || '门店名称'}</p>
                      <p className="truncate text-[10px] text-cream/70">{form.tagline || '门店标语'}</p>
                    </div>
                  </div>
                  {store.status !== 'open' && (
                    <span className="absolute right-2 top-2 rounded-full bg-ink/70 px-2 py-0.5 text-[10px] font-medium text-cream">休息中</span>
                  )}
                </div>
                <div className="space-y-1.5 p-3 text-[11px] text-ink/50">
                  <p className="flex items-center gap-1"><MapPin size={11} /> {form.address || '门店地址'}</p>
                  <p className="flex items-center gap-1"><Clock size={11} /> 营业时间 {form.openTime} - {form.closeTime}</p>
                  {form.notice && <p className="rounded-lg bg-cream/70 px-2 py-1.5 leading-relaxed text-ink/60">{form.notice}</p>}
                  <div className="flex gap-2 pt-1">
                    <span className="rounded-full bg-cream px-2 py-0.5 text-[10px] text-ink/55">支持餐后付款：{form.allowPayLater ? '是' : '否'}</span>
                    <span className="rounded-full bg-cream px-2 py-0.5 text-[10px] text-ink/55">自动接单：{form.autoAccept ? '是' : '否'}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="rounded-2xl border border-dashed border-line bg-paper/60 px-4 py-3 text-[11px] leading-relaxed text-ink/45">
            小票底部寄语当前为“{form.receiptFooter || '（未设置）'}”，点餐页打包费 {money(toCents(form.packingFee || '0'))}。修改后请点击右上角「保存设置」。
          </div>
        </div>
      </div>
    </div>
  );
}
