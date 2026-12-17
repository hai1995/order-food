import { cn } from '../lib/utils';

interface LogoProps {
  variant?: 'dark' | 'light';
  compact?: boolean;
  className?: string;
  subtitle?: string;
}

export function Logo({ variant = 'dark', compact = false, className, subtitle = '餐饮一站式系统' }: LogoProps) {
  const textColor = variant === 'light' ? 'text-cream' : 'text-ink';
  const subColor = variant === 'light' ? 'text-cream/50' : 'text-ink/45';
  return (
    <div className={cn('flex items-center gap-2.5 select-none', className)}>
      <span
        className={cn(
          'relative flex shrink-0 items-center justify-center rounded-[13px] shadow-sm',
          compact ? 'h-9 w-9' : 'h-10 w-10',
          variant === 'light' ? 'bg-cream text-ink' : 'bg-ink text-cream',
        )}
      >
        <svg viewBox="0 0 40 40" className={compact ? 'h-6 w-6' : 'h-7 w-7'} fill="none" aria-hidden="true">
          <path d="M7.5 21.5h25a12.5 12.5 0 0 1-25 0Z" fill="currentColor" />
          <path d="M25.5 21.5a5.5 5.5 0 0 0 5.5-5.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M13.5 17.5c0-2.7 1.7-4.1 1.7-6.5M20 17.5c0-2.7 1.7-4.1 1.7-6.5M26.5 17.5c0-2.7 1.7-4.1 1.7-6.5" stroke="#E06434" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="20" cy="27" r="2" fill="#E06434" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className={cn('font-serif font-bold tracking-[0.14em]', compact ? 'text-[19px]' : 'text-[22px]', textColor)}>
          食刻
        </span>
        {!compact && (
          <span className={cn('mt-1 text-[9px] font-medium tracking-[0.26em]', subColor)}>
            {subtitle === '餐饮一站式系统' ? 'SHIKE · 餐饮一站式系统' : subtitle}
          </span>
        )}
      </span>
    </div>
  );
}

export function StoreStamp({ name, size = 44, className }: { name: string; size?: number; className?: string }) {
  const ch = name.replace(/[·\s].*$/, '').slice(0, 1) || '禾';
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#D85A2B] to-[#A83A18] font-serif font-bold text-cream shadow-md shadow-brand/20 ring-2 ring-white/50', className)}
      style={{ width: size, height: size, fontSize: size * 0.46 }}
    >
      {ch}
    </span>
  );
}

export function BrandStamp({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-2xl bg-ink font-serif font-bold text-cream shadow-lg shadow-ink/20', className)}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      食
    </span>
  );
}
