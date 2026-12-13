import type { ReactNode } from 'react';

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#111827] px-6 py-10 text-center">
      <h3 className="text-base font-semibold text-[#F9FAFB]">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-[#9CA3AF]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SectionSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading section">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 w-full animate-pulse rounded-lg border border-slate-800/60 bg-[#111827]"
        />
      ))}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-slate-800/90 bg-[#111827] p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-[#F9FAFB]">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-[#9CA3AF]">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  accent = 'default',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: 'default' | 'blue' | 'emerald' | 'amber' | 'purple';
}) {
  const accentClass =
    accent === 'blue'
      ? 'text-[#3B82F6]'
      : accent === 'emerald'
      ? 'text-[#10B981]'
      : accent === 'amber'
      ? 'text-[#F59E0B]'
      : accent === 'purple'
      ? 'text-[#8B5CF6]'
      : 'text-[#F9FAFB]';

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4 flex flex-col justify-between">
      <div className="text-xs font-medium text-[#9CA3AF]">{label}</div>
      <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${accentClass}`}>
        {value}
      </div>
      {subtext && <div className="mt-1.5 text-xs text-[#6B7280] font-mono">{subtext}</div>}
    </div>
  );
}
