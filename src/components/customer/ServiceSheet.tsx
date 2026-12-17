import { useEffect, useState } from 'react';
import { Bell, Check, ConciergeBell, CupSoda, MessageCircleMore, ReceiptText, UtensilsCrossed } from 'lucide-react';
import { api } from '../../lib/api';
import { cn } from '../../lib/utils';
import { Button, Modal, Spinner, Textarea } from '../ui';

const OPTIONS = [
  { type: 'waiter', label: '呼叫服务员', desc: '需要帮忙时', icon: ConciergeBell },
  { type: 'water', label: '添加茶水', desc: '加水或饮料', icon: CupSoda },
  { type: 'utensils', label: '添加餐具', desc: '碗筷、儿童餐具', icon: UtensilsCrossed },
  { type: 'checkout', label: '结账买单', desc: '请服务员来结账', icon: ReceiptText },
  { type: 'other', label: '其他需求', desc: '留言告诉服务员', icon: MessageCircleMore },
] as const;

export function ServiceSheet({
  open,
  onClose,
  tableToken,
  tableName,
  orderNo,
}: {
  open: boolean;
  onClose: () => void;
  tableToken: string;
  tableName?: string;
  orderNo?: string;
}) {
  const [selected, setSelected] = useState<string>('waiter');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setSelected('waiter');
      setNote('');
      setDone(false);
      setError('');
      setLoading(false);
    }
  }, [open]);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => onClose(), 1500);
    return () => window.clearTimeout(timer);
  }, [done, onClose]);

  async function submit() {
    setLoading(true);
    setError('');
    try {
      await api('/api/public/service-requests', {
        method: 'POST',
        body: { tableToken, type: selected, note, orderNo },
      });
      setDone(true);
    } catch (err: any) {
      setError(err?.message || '发送失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={done ? undefined : '呼叫服务'}
      subtitle={done ? undefined : tableName ? `桌台 ${tableName} · 服务员会尽快过来` : '服务员会尽快过来'}
      hideClose={done}
      footer={
        done ? undefined : (
          <div className="flex w-full items-center gap-3">
            <span className="flex-1 text-xs text-ink/45">同类型需求 90 秒内不会重复提醒</span>
            <Button variant="outline" onClick={onClose} disabled={loading}>
              取消
            </Button>
            <Button onClick={submit} loading={loading} className="min-w-[112px]">
              发送呼叫
            </Button>
          </div>
        )
      }
    >
      {done ? (
        <div className="flex flex-col items-center py-8 text-center">
          <span className="animate-check flex h-16 w-16 items-center justify-center rounded-full bg-jade text-white">
            <Check size={30} strokeWidth={2.5} />
          </span>
          <h3 className="mt-4 font-serif text-xl font-bold text-ink">已通知服务员</h3>
          <p className="mt-1.5 text-sm text-ink/55">请稍候片刻，我们马上就来</p>
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-2 gap-2.5">
            {OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = selected === opt.type;
              return (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => setSelected(opt.type)}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all',
                    opt.type === 'other' && 'col-span-2',
                    active
                      ? 'border-brand bg-brand/[0.06] shadow-sm shadow-brand/10'
                      : 'border-line bg-white hover:border-ink/20',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition',
                      active ? 'bg-brand text-white' : 'bg-cream text-ink/55',
                    )}
                  >
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className={cn('block text-sm font-semibold', active ? 'text-brand-dark' : 'text-ink')}>{opt.label}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-ink/40">{opt.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {selected === 'other' && (
            <div className="mt-3 animate-fade-in">
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={100}
                placeholder="请描述您的需求，例如：需要宝宝椅、帮忙打包剩菜…"
              />
            </div>
          )}
          {error && (
            <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-[#FBEAE7] px-3 py-2 text-xs text-[#A63727]">
              <Bell size={14} /> {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

export function ServiceSubmitting() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Spinner size={14} /> 发送中
    </span>
  );
}
