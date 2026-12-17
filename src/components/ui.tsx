import {
  forwardRef,
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, type OrderStatus } from '@shared/types';
import { cn } from '../lib/utils';

/* ---------------- Button ---------------- */
type ButtonVariant = 'primary' | 'dark' | 'outline' | 'ghost' | 'danger' | 'soft' | 'jade';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variantCls: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark shadow-sm shadow-brand/25 disabled:bg-brand/50',
  dark: 'bg-ink text-cream hover:bg-[#352a21] shadow-sm disabled:bg-ink/50',
  outline: 'border border-line bg-paper text-ink hover:border-ink/30 hover:bg-white',
  ghost: 'text-ink/70 hover:bg-ink/[0.06] hover:text-ink',
  danger: 'bg-[#B23A2A] text-white hover:bg-[#982f21] shadow-sm disabled:bg-[#B23A2A]/50',
  soft: 'bg-brand/10 text-brand-dark hover:bg-brand/15',
  jade: 'bg-jade text-white hover:bg-[#255640] shadow-sm',
};

const sizeCls: Record<ButtonSize, string> = {
  xs: 'h-7 rounded-lg px-2.5 text-xs gap-1',
  sm: 'h-9 rounded-xl px-3.5 text-[13px] gap-1.5',
  md: 'h-11 rounded-xl px-4 text-sm gap-2',
  lg: 'h-12 rounded-2xl px-5 text-[15px] gap-2',
  icon: 'h-9 w-9 rounded-xl',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex shrink-0 items-center justify-center font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-1',
        variantCls[variant],
        sizeCls[size],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  );
});

/* ---------------- Form controls ---------------- */
export const inputCls =
  'w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/30 transition focus:border-brand/60 focus:outline-none focus:ring-[3px] focus:ring-brand/10 disabled:bg-cream disabled:text-ink/50';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(inputCls, className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={cn(inputCls, 'min-h-[84px] resize-y leading-relaxed', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={cn(inputCls, 'cursor-pointer appearance-none bg-[length:16px] pr-9', className)} {...rest}>
      {children}
    </select>
  );
});

export function Field({
  label,
  hint,
  required,
  children,
  className,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 flex items-center gap-1 text-[13px] font-medium text-ink/80">
        {label}
        {required && <span className="text-brand">*</span>}
        {hint && <span className="ml-1 text-xs font-normal text-ink/40">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

/* ---------------- Toggle ---------------- */
export function Toggle({
  checked,
  onChange,
  disabled,
  size = 'md',
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-50',
        size === 'sm' ? 'h-5 w-9' : 'h-6 w-11',
        checked ? 'bg-jade' : 'bg-ink/15',
      )}
    >
      <span
        className={cn(
          'inline-block rounded-full bg-white shadow-sm transition-transform duration-200',
          size === 'sm' ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]',
          checked ? (size === 'sm' ? 'translate-x-[18px]' : 'translate-x-[22px]') : 'translate-x-[3px]',
        )}
      />
    </button>
  );
}

/* ---------------- Badge ---------------- */
type BadgeTone = 'brand' | 'jade' | 'amber' | 'gray' | 'red' | 'blue' | 'ink';

const badgeTones: Record<BadgeTone, string> = {
  brand: 'bg-[#FCEEE5] text-[#B9471F] ring-[#F5D5C2]',
  jade: 'bg-[#E8F2EC] text-[#2A6047] ring-[#C8E0D2]',
  amber: 'bg-[#FBF3DF] text-[#94631A] ring-[#EFDFB7]',
  gray: 'bg-ink/[0.05] text-ink/55 ring-ink/[0.08]',
  red: 'bg-[#FBEAE7] text-[#A63727] ring-[#F0CCC7]',
  blue: 'bg-[#EAF0F8] text-[#356091] ring-[#CADAEF]',
  ink: 'bg-ink text-cream ring-ink',
};

export function Badge({
  tone = 'gray',
  children,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset', badgeTones[tone], className)}>
      {children}
    </span>
  );
}

const statusTone: Record<OrderStatus, BadgeTone> = {
  pending_payment: 'amber',
  pending: 'brand',
  preparing: 'blue',
  ready: 'jade',
  completed: 'gray',
  cancelled: 'gray',
};

export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return (
    <Badge tone={statusTone[status]} className={className}>
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          status === 'pending' && 'bg-brand animate-pulse',
          status === 'pending_payment' && 'bg-[#C38A2B]',
          status === 'preparing' && 'bg-[#356091]',
          status === 'ready' && 'bg-jade',
          status === 'completed' && 'bg-ink/35',
          status === 'cancelled' && 'bg-ink/30',
        )}
      />
      {ORDER_STATUS_LABEL[status]}
    </Badge>
  );
}

export function PaymentBadge({ status, method }: { status: string; method?: string | null }) {
  if (status === 'paid') {
    return (
      <Badge tone="jade">
        已收款{method && method !== 'pay_later' ? ` · ${PAYMENT_METHOD_LABEL[method] || method}` : ''}
      </Badge>
    );
  }
  if (status === 'refunded') return <Badge tone="gray">已退款</Badge>;
  return <Badge tone="amber">待收款</Badge>;
}

/* ---------------- Modal / Confirm ---------------- */
const modalSize: Record<string, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  full: 'sm:max-w-6xl',
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
  hideClose = false,
  bodyClassName,
  panelClassName,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  hideClose?: boolean;
  bodyClassName?: string;
  panelClassName?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-end justify-center sm:items-center sm:p-5">
      <div className="absolute inset-0 bg-ink/45 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative flex max-h-[93dvh] w-full flex-col overflow-hidden rounded-t-[26px] bg-paper shadow-2xl shadow-ink/25 animate-sheet-up sm:rounded-[26px] sm:animate-pop-in',
          modalSize[size],
          panelClassName,
        )}
      >
        {(title || !hideClose) && (
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line/70 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              {title && <h3 className="font-serif text-lg font-bold text-ink">{title}</h3>}
              {subtitle && <p className="mt-0.5 text-xs text-ink/50">{subtitle}</p>}
            </div>
            {!hideClose && (
              <button
                type="button"
                onClick={onClose}
                className="-mr-1 -mt-1 rounded-full p-2 text-ink/45 transition hover:bg-ink/[0.06] hover:text-ink"
                aria-label="关闭"
              >
                <X size={18} />
              </button>
            )}
          </div>
        )}
        <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6', bodyClassName)}>{children}</div>
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-line/70 bg-cream/50 px-5 py-3.5 sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = '确认',
  cancelText = '取消',
  tone = 'primary',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      hideClose
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            {cancelText}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmText}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3.5">
        <span
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
            tone === 'danger' ? 'bg-[#FBEAE7] text-[#B23A2A]' : 'bg-brand/10 text-brand',
          )}
        >
          <AlertTriangle size={19} />
        </span>
        <div className="pt-0.5">
          <h3 className="font-serif text-[17px] font-bold text-ink">{title}</h3>
          {description && <div className="mt-1.5 text-sm leading-relaxed text-ink/60">{description}</div>}
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Misc ---------------- */
export function Spinner({ className, size = 20 }: { className?: string; size?: number }) {
  return <Loader2 size={size} className={cn('animate-spin text-brand', className)} />;
}

export function PageLoader({ label = '加载中…' }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-ink/50">
      <Spinner size={26} />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function FullPageLoader({ label = '正在准备…' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-cream text-ink/50">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-ink text-cream">
        <Loader2 size={22} className="animate-spin text-[#E06434]" />
      </span>
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon && <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-cream text-ink/35">{icon}</div>}
      <p className="font-serif text-[15px] font-semibold text-ink/80">{title}</p>
      {description && <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-ink/45">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('h-px w-full bg-line/70', className)} />;
}
