import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Category, Dish } from '@shared/types';
import { api, uploadImage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { centsToInput, money, toCents } from '../../lib/format';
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

interface SpecOptionForm {
  name: string;
  delta: string;
}
interface SpecGroupForm {
  name: string;
  required: boolean;
  multiple: boolean;
  options: SpecOptionForm[];
}
interface DishFormState {
  name: string;
  categoryId: string;
  price: string;
  originalPrice: string;
  stock: string;
  description: string;
  tags: string;
  image: string;
  status: 'on' | 'off';
  sort: string;
  specGroups: SpecGroupForm[];
}

const emptyDishForm = (categoryId: string | number = ''): DishFormState => ({
  name: '',
  categoryId: String(categoryId || ''),
  price: '',
  originalPrice: '',
  stock: '',
  description: '',
  tags: '',
  image: '',
  status: 'on',
  sort: '0',
  specGroups: [],
});

export function MenuManage() {
  const { activeStoreId, role } = useAuth();
  const toast = useToast();
  const canEdit = role === 'owner' || role === 'manager';

  const [categories, setCategories] = useState<Category[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCat, setActiveCat] = useState<number | 'all'>('all');
  const [keyword, setKeyword] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  // 菜品编辑
  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<Dish | null>(null);
  const [form, setForm] = useState<DishFormState>(emptyDishForm());
  const [savingDish, setSavingDish] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [deleteDish, setDeleteDish] = useState<Dish | null>(null);
  const [deletingDish, setDeletingDish] = useState(false);

  // 分类管理
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [catFormOpen, setCatFormOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catForm, setCatForm] = useState({ name: '', description: '', sort: '0', active: true });
  const [savingCat, setSavingCat] = useState(false);
  const [deleteCat, setDeleteCat] = useState<Category | null>(null);
  const [deletingCat, setDeletingCat] = useState(false);

  const load = useCallback(async () => {
    if (!activeStoreId) return;
    try {
      const res = await api<{ categories: Category[]; dishes: Dish[] }>('/api/merchant/menu', { storeId: activeStoreId });
      setCategories(res.categories);
      setDishes(res.dishes);
    } catch (err: any) {
      toast.error(err?.message || '菜单加载失败');
    } finally {
      setLoading(false);
    }
  }, [activeStoreId, toast]);

  useEffect(() => {
    setLoading(true);
    setActiveCat('all');
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return dishes.filter((d) => {
      if (activeCat !== 'all' && d.categoryId !== activeCat) return false;
      if (kw && !d.name.toLowerCase().includes(kw) && !d.tags.some((t) => t.toLowerCase().includes(kw))) return false;
      return true;
    });
  }, [dishes, activeCat, keyword]);

  function openCreateDish() {
    setEditingDish(null);
    setForm(emptyDishForm(activeCat === 'all' ? categories[0]?.id ?? '' : activeCat));
    setDishModalOpen(true);
  }

  function openEditDish(dish: Dish) {
    setEditingDish(dish);
    setForm({
      name: dish.name,
      categoryId: dish.categoryId ? String(dish.categoryId) : '',
      price: centsToInput(dish.priceCents),
      originalPrice: centsToInput(dish.originalPriceCents),
      stock: dish.stock == null ? '' : String(dish.stock),
      description: dish.description,
      tags: dish.tags.join('、'),
      image: dish.image,
      status: dish.status,
      sort: String(dish.sort),
      specGroups: dish.specGroups.map((g) => ({
        name: g.name,
        required: g.required,
        multiple: g.multiple,
        options: g.options.map((o) => ({ name: o.name, delta: centsToInput(o.priceDeltaCents) || '0' })),
      })),
    });
    setDishModalOpen(true);
  }

  async function toggleAvailability(dish: Dish) {
    if (!activeStoreId || !canEdit) return;
    const nextStatus = dish.status === 'on' ? 'off' : 'on';
    // 若因库存为 0 导致售罄，点击上架时稍微提示，由后端保持库存；用户可编辑库存
    if (nextStatus === 'on' && dish.stock === 0) {
      toast.info('该菜品库存为 0，请先编辑库存后再上架');
      openEditDish(dish);
      return;
    }
    setBusyId(dish.id);
    try {
      const res = await api<{ dish: Dish }>(`/api/merchant/dishes/${dish.id}/availability`, {
        method: 'PATCH',
        body: { status: nextStatus },
        storeId: activeStoreId,
      });
      setDishes((prev) => prev.map((d) => (d.id === dish.id ? res.dish : d)));
      toast.success(nextStatus === 'on' ? `「${dish.name}」已上架` : `「${dish.name}」已下架`);
    } catch (err: any) {
      toast.error(err?.message || '操作失败');
    } finally {
      setBusyId(null);
    }
  }

  async function uploadFile(file: File) {
    if (!activeStoreId) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('仅支持 JPG / PNG / WebP 图片');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('图片不能超过 5MB');
      return;
    }
    setUploading(true);
    try {
      const res = await uploadImage(file, activeStoreId);
      setForm((f) => ({ ...f, image: res.url }));
      toast.success('图片已上传');
    } catch (err: any) {
      toast.error(err?.message || '上传失败');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function submitDish() {
    if (!activeStoreId || savingDish) return;
    const name = form.name.trim();
    if (!name) {
      toast.error('请输入菜品名称');
      return;
    }
    if (!form.price.trim() || Number(form.price) < 0 || !Number.isFinite(Number(form.price))) {
      toast.error('请输入正确的售价');
      return;
    }
    if (form.originalPrice.trim() && (Number(form.originalPrice) < 0 || !Number.isFinite(Number(form.originalPrice)))) {
      toast.error('划线价不合法');
      return;
    }
    if (form.stock.trim() !== '') {
      const n = Number(form.stock);
      if (!Number.isInteger(n) || n < 0) {
        toast.error('库存需为 0 或正整数，留空表示不限库存');
        return;
      }
    }
    const groups = form.specGroups.map((g) => ({
      name: g.name.trim(),
      required: g.required,
      multiple: g.multiple,
      options: g.options.map((o) => ({
        name: o.name.trim(),
        priceDeltaCents: toCents(o.delta || '0'),
      })),
    }));
    for (const g of groups) {
      if (!g.name) {
        toast.error('规格分组名称不能为空');
        return;
      }
      if (!g.options.length) {
        toast.error(`规格组「${g.name}」至少需要一个选项`);
        return;
      }
      if (g.options.some((o) => !o.name)) {
        toast.error(`规格组「${g.name}」的选项名称不能为空`);
        return;
      }
      if (g.options.some((o) => o.priceDeltaCents < 0)) {
        toast.error('规格加价不能为负数');
        return;
      }
    }

    const payload = {
      name,
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      priceCents: toCents(form.price),
      originalPriceCents: form.originalPrice.trim() ? toCents(form.originalPrice) : null,
      stock: form.stock.trim() === '' ? null : Number(form.stock),
      description: form.description.trim(),
      tags: form.tags
        .split(/[,，、\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6),
      image: form.image.trim(),
      status: form.status,
      sort: Number(form.sort) || 0,
      specGroups: groups,
    };

    setSavingDish(true);
    try {
      if (editingDish) {
        await api(`/api/merchant/dishes/${editingDish.id}`, { method: 'PATCH', body: payload, storeId: activeStoreId });
        toast.success('菜品已更新');
      } else {
        await api('/api/merchant/dishes', { method: 'POST', body: payload, storeId: activeStoreId });
        toast.success('菜品已创建');
      }
      setDishModalOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || '保存失败');
    } finally {
      setSavingDish(false);
    }
  }

  async function confirmDeleteDish() {
    if (!deleteDish || !activeStoreId) return;
    setDeletingDish(true);
    try {
      await api(`/api/merchant/dishes/${deleteDish.id}`, { method: 'DELETE', storeId: activeStoreId });
      toast.success(`已删除「${deleteDish.name}」`);
      setDeleteDish(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || '删除失败');
    } finally {
      setDeletingDish(false);
    }
  }

  /* ---------- 分类 ---------- */
  function openCreateCat() {
    setEditingCat(null);
    setCatForm({ name: '', description: '', sort: String(categories.length * 10), active: true });
    setCatFormOpen(true);
  }
  function openEditCat(cat: Category) {
    setEditingCat(cat);
    setCatForm({ name: cat.name, description: cat.description || '', sort: String(cat.sort), active: cat.active });
    setCatFormOpen(true);
  }
  async function submitCat() {
    if (!activeStoreId || savingCat) return;
    if (!catForm.name.trim()) {
      toast.error('请输入分类名称');
      return;
    }
    setSavingCat(true);
    try {
      const payload = {
        name: catForm.name.trim(),
        description: catForm.description.trim(),
        sort: Number(catForm.sort) || 0,
        active: catForm.active,
      };
      if (editingCat) {
        await api(`/api/merchant/categories/${editingCat.id}`, { method: 'PATCH', body: payload, storeId: activeStoreId });
        toast.success('分类已更新');
      } else {
        await api('/api/merchant/categories', { method: 'POST', body: payload, storeId: activeStoreId });
        toast.success('分类已创建');
      }
      setCatFormOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || '保存失败');
    } finally {
      setSavingCat(false);
    }
  }
  async function confirmDeleteCat() {
    if (!deleteCat || !activeStoreId) return;
    setDeletingCat(true);
    try {
      await api(`/api/merchant/categories/${deleteCat.id}`, { method: 'DELETE', storeId: activeStoreId });
      toast.success('分类已删除');
      setDeleteCat(null);
      if (activeCat === deleteCat.id) setActiveCat('all');
      await load();
    } catch (err: any) {
      toast.error(err?.message || '删除失败');
    } finally {
      setDeletingCat(false);
    }
  }

  function updateGroup(index: number, patch: Partial<SpecGroupForm>) {
    setForm((f) => ({
      ...f,
      specGroups: f.specGroups.map((g, i) => (i === index ? { ...g, ...patch } : g)),
    }));
  }
  function moveGroup(index: number, dir: -1 | 1) {
    setForm((f) => {
      const next = [...f.specGroups];
      const target = index + dir;
      if (target < 0 || target >= next.length) return f;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...f, specGroups: next };
    });
  }

  if (loading) return <PageLoader label="正在加载菜单…" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold text-ink">菜单管理</h1>
          <p className="mt-1 text-[13px] text-ink/50">
            管理分类、菜品、规格与库存，修改后顾客端实时生效。
            {!canEdit && ' 当前账号为只读权限。'}
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setCatManagerOpen(true)}>
              <Layers size={14} /> 分类管理
            </Button>
            <Button size="sm" onClick={openCreateDish}>
              <Plus size={15} /> 新增菜品
            </Button>
          </div>
        )}
      </div>

      {!canEdit && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#EFDFB7] bg-[#FBF7EC] px-4 py-2.5 text-xs text-[#8A5C15]">
          <Clock size={14} /> 收银员账号可查看菜单与库存状态，编辑菜品请联系老板或店长。
        </div>
      )}

      {/* 分类与搜索 */}
      <div className="rounded-3xl border border-line bg-paper p-3 shadow-sm shadow-ink/[0.03] sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveCat('all')}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition',
                activeCat === 'all' ? 'bg-ink text-cream' : 'bg-cream/70 text-ink/55 hover:text-ink',
              )}
            >
              全部 {dishes.length}
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCat(c.id)}
                className={cn(
                  'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition',
                  activeCat === c.id ? 'bg-ink text-cream' : 'bg-cream/70 text-ink/55 hover:text-ink',
                  !c.active && 'opacity-55',
                )}
              >
                {c.name} {dishes.filter((d) => d.categoryId === c.id).length}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-56">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/30" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索菜品名称 / 标签"
              className="h-9 w-full rounded-xl border border-line bg-white pl-8 pr-3 text-xs focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10"
            />
          </div>
        </div>
      </div>

      {/* 菜品网格 */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-line bg-paper">
          <EmptyState
            icon={<UtensilsCrossed size={24} />}
            title={dishes.length === 0 ? '还没有菜品' : '没有找到相关菜品'}
            description={dishes.length === 0 ? '点击右上角“新增菜品”，开始搭建你的菜单。' : '换个分类或关键词试试。'}
            action={
              canEdit && dishes.length === 0 ? (
                <Button size="sm" onClick={openCreateDish}>
                  <Plus size={14} /> 新增菜品
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((dish) => {
            const cat = categories.find((c) => c.id === dish.categoryId);
            return (
              <article
                key={dish.id}
                className={cn(
                  'flex gap-3 rounded-2xl border border-line bg-paper p-3 shadow-sm shadow-ink/[0.02] transition hover:shadow-md',
                  !dish.available && 'bg-cream/40',
                )}
              >
                <div className="relative h-[104px] w-[104px] shrink-0 overflow-hidden rounded-xl bg-cream-deep">
                  {dish.image ? (
                    <img src={dish.image} alt={dish.name} loading="lazy" className={cn('h-full w-full object-cover', !dish.available && 'grayscale opacity-70')} />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-serif text-2xl text-ink/25">{dish.name.slice(0, 1)}</div>
                  )}
                  {!dish.available && (
                    <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-1 text-center text-[10px] font-semibold text-white">
                      {dish.status === 'off' ? '已下架' : '已售罄'}
                    </span>
                  )}
                  {dish.stock != null && dish.available && dish.stock <= 5 && (
                    <span className="absolute right-1 top-1 rounded-md bg-[#B98532] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      剩 {dish.stock}
                    </span>
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-[15px] font-semibold text-ink">{dish.name}</h3>
                      <p className="mt-0.5 text-[11px] text-ink/40">
                        {cat?.name || '未分类'} · 已售 {dish.soldCount}
                        {dish.stock != null ? ` · 库存 ${dish.stock}` : ' · 不限库存'}
                      </p>
                    </div>
                    <span className="shrink-0 font-serif text-[17px] font-bold text-brand tabular">{money(dish.priceCents)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink/45">{dish.description || '暂无描述'}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {dish.tags.slice(0, 3).map((t) => (
                      <Badge key={t} tone="gray">{t}</Badge>
                    ))}
                    {dish.specGroups.length > 0 && (
                      <Badge tone="blue">
                        {dish.specGroups.length} 组规格
                      </Badge>
                    )}
                  </div>
                  <div className="mt-auto flex items-center justify-between pt-2">
                    {canEdit ? (
                      <div className="flex items-center gap-1.5">
                        <Toggle
                          size="sm"
                          checked={dish.status === 'on' && dish.available}
                          disabled={busyId === dish.id}
                          onChange={() => toggleAvailability(dish)}
                          label="上架状态"
                        />
                        <span className="text-[11px] text-ink/45">{dish.available ? '在售' : dish.status === 'off' ? '下架' : '售罄'}</span>
                      </div>
                    ) : (
                      <Badge tone={dish.available ? 'jade' : 'gray'}>{dish.available ? '在售' : dish.status === 'off' ? '下架' : '售罄'}</Badge>
                    )}
                    {canEdit && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditDish(dish)}
                          className="rounded-lg p-1.5 text-ink/40 transition hover:bg-ink/[0.06] hover:text-ink"
                          aria-label="编辑"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteDish(dish)}
                          className="rounded-lg p-1.5 text-ink/40 transition hover:bg-[#FBEAE7] hover:text-[#A63727]"
                          aria-label="删除"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 菜品编辑弹窗 */}
      <Modal
        open={dishModalOpen}
        onClose={() => {
          if (!savingDish) setDishModalOpen(false);
        }}
        size="lg"
        title={editingDish ? `编辑菜品 · ${editingDish.name}` : '新增菜品'}
        footer={
          <>
            <Button variant="outline" onClick={() => setDishModalOpen(false)} disabled={savingDish}>
              取消
            </Button>
            <Button onClick={submitDish} loading={savingDish}>
              保存菜品
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="菜品名称" required>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={30} placeholder="例如：禾味红烧肉" />
            </Field>
            <Field label="所属分类">
              <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                <option value="">未分类</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="售价（元）" required>
              <Input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} inputMode="decimal" placeholder="0.00" />
            </Field>
            <Field label="划线价（元）">
              <Input value={form.originalPrice} onChange={(e) => setForm({ ...form, originalPrice: e.target.value })} inputMode="decimal" placeholder="选填" />
            </Field>
            <Field label="库存" hint="留空不限">
              <Input value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} inputMode="numeric" placeholder="不限" />
            </Field>
            <Field label="排序" hint="越小越前">
              <Input value={form.sort} onChange={(e) => setForm({ ...form, sort: e.target.value })} inputMode="numeric" />
            </Field>
          </div>

          <Field label="菜品描述">
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              maxLength={200}
              placeholder="介绍食材、做法与口味，吸引顾客下单"
            />
          </Field>

          <Field label="标签" hint="用顿号或逗号分隔，最多 6 个">
            <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="招牌、微辣、下饭" />
          </Field>

          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-ink/80">菜品图片</span>
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-cream-deep">
                {form.image ? (
                  <img src={form.image} alt="预览" className="h-full w-full object-cover" />
                ) : (
                  <ImagePlus size={22} className="text-ink/25" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadFile(f);
                    }}
                  />
                  <Button variant="outline" size="sm" loading={uploading} onClick={() => fileRef.current?.click()}>
                    {!uploading && <Upload size={14} />} 上传图片
                  </Button>
                  {form.image && (
                    <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, image: '' })}>
                      <X size={14} /> 移除
                    </Button>
                  )}
                </div>
                <Input
                  className="mt-2"
                  value={form.image}
                  onChange={(e) => setForm({ ...form, image: e.target.value })}
                  placeholder="或直接粘贴图片地址，如 /images/dish-hongshaorou.jpg"
                />
                <p className="mt-1 text-[11px] text-ink/35">支持 JPG / PNG / WebP，单张不超过 5MB。</p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-cream/70 px-4 py-3">
            <div>
              <p className="text-[13px] font-medium text-ink">上架售卖</p>
              <p className="mt-0.5 text-[11px] text-ink/40">关闭后顾客端不展示该菜品</p>
            </div>
            <Toggle checked={form.status === 'on'} onChange={(v) => setForm({ ...form, status: v ? 'on' : 'off' })} />
          </div>

          {/* 规格编辑 */}
          <div className="rounded-2xl border border-line bg-cream/40 p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-[13px] font-semibold text-ink">规格分组</p>
                <p className="mt-0.5 text-[11px] text-ink/40">例如：份量（必选单选）、加料（多选加价）；不配置则直接加入购物车</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    specGroups: [...f.specGroups, { name: '', required: true, multiple: false, options: [{ name: '', delta: '0' }] }],
                  }))
                }
              >
                <Plus size={14} /> 添加规格组
              </Button>
            </div>
            {form.specGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line py-6 text-center text-xs text-ink/35">暂未配置规格</div>
            ) : (
              <div className="space-y-3">
                {form.specGroups.map((g, gi) => (
                  <div key={gi} className="rounded-xl border border-line bg-paper p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        className="!w-auto min-w-0 flex-1 !py-2"
                        value={g.name}
                        onChange={(e) => updateGroup(gi, { name: e.target.value })}
                        placeholder={`规格组名称，如：份量`}
                        maxLength={20}
                      />
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink/60">
                        <input
                          type="checkbox"
                          checked={g.required}
                          onChange={(e) => updateGroup(gi, { required: e.target.checked })}
                          className="h-3.5 w-3.5 accent-[#D85A2B]"
                        />
                        必选
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink/60">
                        <input
                          type="checkbox"
                          checked={g.multiple}
                          onChange={(e) => updateGroup(gi, { multiple: e.target.checked })}
                          className="h-3.5 w-3.5 accent-[#D85A2B]"
                        />
                        多选
                      </label>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => moveGroup(gi, -1)}
                          disabled={gi === 0}
                          className="rounded-lg p-1.5 text-ink/40 hover:bg-cream disabled:opacity-25"
                          aria-label="上移"
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveGroup(gi, 1)}
                          disabled={gi === form.specGroups.length - 1}
                          className="rounded-lg p-1.5 text-ink/40 hover:bg-cream disabled:opacity-25"
                          aria-label="下移"
                        >
                          <ChevronDown size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, specGroups: f.specGroups.filter((_, i) => i !== gi) }))}
                          className="rounded-lg p-1.5 text-ink/40 hover:bg-[#FBEAE7] hover:text-[#A63727]"
                          aria-label="删除规格组"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2.5 space-y-2">
                      {g.options.map((o, oi) => (
                        <div key={oi} className="flex items-center gap-2">
                          <Input
                            className="!py-2"
                            value={o.name}
                            onChange={(e) =>
                              updateGroup(gi, { options: g.options.map((x, i) => (i === oi ? { ...x, name: e.target.value } : x)) })
                            }
                            placeholder="选项名称，如：大份"
                            maxLength={20}
                          />
                          <div className="relative w-28 shrink-0">
                            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink/35">+¥</span>
                            <Input
                              className="!py-2 !pl-7"
                              value={o.delta}
                              onChange={(e) =>
                                updateGroup(gi, { options: g.options.map((x, i) => (i === oi ? { ...x, delta: e.target.value } : x)) })
                              }
                              inputMode="decimal"
                              placeholder="0"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => updateGroup(gi, { options: g.options.filter((_, i) => i !== oi) })}
                            disabled={g.options.length <= 1}
                            className="rounded-lg p-1.5 text-ink/35 hover:bg-[#FBEAE7] hover:text-[#A63727] disabled:opacity-25"
                            aria-label="删除选项"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => updateGroup(gi, { options: [...g.options, { name: '', delta: '0' }] })}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                      >
                        <Plus size={13} /> 添加选项
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* 分类管理 */}
      <Modal
        open={catManagerOpen}
        onClose={() => setCatManagerOpen(false)}
        size="md"
        title="分类管理"
        subtitle="调整分类名称、排序与显示状态；分类下还有菜品时不能删除"
        footer={
          <Button
            onClick={openCreateCat}
            size="sm"
          >
            <Plus size={14} /> 新增分类
          </Button>
        }
      >
        {categories.length === 0 ? (
          <div className="py-10 text-center text-sm text-ink/40">还没有分类，点击下方新增吧</div>
        ) : (
          <div className="space-y-2">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-ink">{c.name}</span>
                    <Badge tone={c.active ? 'jade' : 'gray'}>{c.active ? '显示' : '隐藏'}</Badge>
                    <span className="text-[11px] text-ink/35">{c.dishCount ?? 0} 个菜品 · 排序 {c.sort}</span>
                  </div>
                  {c.description && <p className="mt-0.5 truncate text-xs text-ink/45">{c.description}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => openEditCat(c)}
                  className="rounded-lg p-1.5 text-ink/40 transition hover:bg-cream hover:text-ink"
                  aria-label="编辑分类"
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteCat(c)}
                  className="rounded-lg p-1.5 text-ink/40 transition hover:bg-[#FBEAE7] hover:text-[#A63727]"
                  aria-label="删除分类"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* 分类表单 */}
      <Modal
        open={catFormOpen}
        onClose={() => {
          if (!savingCat) setCatFormOpen(false);
        }}
        size="sm"
        title={editingCat ? '编辑分类' : '新增分类'}
        footer={
          <>
            <Button variant="outline" onClick={() => setCatFormOpen(false)} disabled={savingCat}>
              取消
            </Button>
            <Button onClick={submitCat} loading={savingCat}>
              保存分类
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="分类名称" required>
            <Input value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} maxLength={20} placeholder="例如：招牌必点" />
          </Field>
          <Field label="分类描述">
            <Input value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} maxLength={60} placeholder="一句话介绍，如：慢火与烟火气" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="排序" hint="越小越前">
              <Input value={catForm.sort} onChange={(e) => setCatForm({ ...catForm, sort: e.target.value })} inputMode="numeric" />
            </Field>
            <div>
              <span className="mb-1.5 block text-[13px] font-medium text-ink/80">顾客端显示</span>
              <div className="flex h-[42px] items-center gap-2">
                <Toggle checked={catForm.active} onChange={(v) => setCatForm({ ...catForm, active: v })} />
                <span className="text-xs text-ink/50">{catForm.active ? '显示' : '隐藏'}</span>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteDish}
        onClose={() => setDeleteDish(null)}
        onConfirm={confirmDeleteDish}
        title={`删除「${deleteDish?.name || ''}」？`}
        description="删除后无法恢复，历史订单仍会保留菜品快照。"
        confirmText="确认删除"
        tone="danger"
        loading={deletingDish}
      />

      <ConfirmDialog
        open={!!deleteCat}
        onClose={() => setDeleteCat(null)}
        onConfirm={confirmDeleteCat}
        title={`删除分类「${deleteCat?.name || ''}」？`}
        description={
          (deleteCat?.dishCount ?? 0) > 0
            ? `该分类下还有 ${deleteCat?.dishCount} 个菜品，需先移动或删除这些菜品。`
            : '删除后无法恢复。'
        }
        confirmText="确认删除"
        tone="danger"
        loading={deletingCat}
      />
    </div>
  );
}
