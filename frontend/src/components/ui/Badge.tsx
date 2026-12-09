import React from 'react';
import { cn } from './utils';
import type { ExpenseStatus } from '../../types';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'teal' | 'navy';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  success: 'bg-success-soft text-success-strong border-success-border',
  warning: 'bg-warning-soft text-warning-strong border-warning-border',
  danger: 'bg-danger-soft text-danger-strong border-danger-border',
  info: 'bg-info-soft text-info-strong border-info-border',
  teal: 'bg-teal-50 text-teal-800 border-teal-200',
  navy: 'bg-navy-50 text-navy-700 border-navy-100',
};

const dots: Record<BadgeTone, string> = {
  neutral: 'bg-slate-400',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  teal: 'bg-teal-600',
  navy: 'bg-navy-700',
};

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', dot, className, children, ...rest }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-2xs font-medium whitespace-nowrap',
      tones[tone],
      className,
    )}
    {...rest}
  >
    {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dots[tone])} aria-hidden />}
    {children}
  </span>
);

/** Semantic tone for every expense workflow status. */
export const expenseStatusTone = (status: ExpenseStatus | string): BadgeTone => {
  switch (status) {
    case 'Approved':
      return 'success';
    case 'Reimbursed':
      return 'teal';
    case 'Rejected':
      return 'danger';
    case 'Returned':
    case 'Pending Manager':
    case 'Pending Finance':
      return 'warning';
    case 'Submitted':
      return 'info';
    default:
      return 'neutral';
  }
};

export const StatusBadge: React.FC<{ status: ExpenseStatus | string; className?: string }> = ({ status, className }) => (
  <Badge tone={expenseStatusTone(status)} dot className={className}>
    {status}
  </Badge>
);

export const RoleBadge: React.FC<{ role: string; className?: string }> = ({ role, className }) => (
  <Badge tone={role === 'Super Admin' ? 'navy' : role === 'Admin' ? 'teal' : 'neutral'} className={className}>
    {role}
  </Badge>
);
