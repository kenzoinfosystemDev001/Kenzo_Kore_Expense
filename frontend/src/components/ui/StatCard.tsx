import React from 'react';
import { cn } from './utils';

type Tone = 'navy' | 'teal' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const iconTones: Record<Tone, string> = {
  navy: 'bg-navy-50 text-navy-700',
  teal: 'bg-teal-50 text-teal-700',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-slate-100 text-slate-600',
};

interface StatCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ReactNode;
  tone?: Tone;
  /** Supporting line under the value, e.g. "3 claims" */
  hint?: React.ReactNode;
  /** Makes the whole card a button */
  onClick?: () => void;
  className?: string;
}

/** KPI tile: label, large figure, optional icon and supporting text. */
export const StatCard: React.FC<StatCardProps> = ({ label, value, icon, tone = 'navy', hint, onClick, className }) => {
  const Comp: React.ElementType = onClick ? 'button' : 'div';
  return (
    <Comp
      {...(onClick ? { type: 'button', onClick } : {})}
      className={cn(
        'bg-surface border border-line rounded-card shadow-card p-4 sm:p-5 text-left w-full',
        onClick && 'cursor-pointer transition-shadow hover:shadow-raised hover:border-slate-300',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-muted">{label}</span>
        {icon && (
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md [&_svg]:w-4 [&_svg]:h-4', iconTones[tone])}>
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2 text-xl sm:text-2xl font-semibold tracking-tight text-ink tabular">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Comp>
  );
};
