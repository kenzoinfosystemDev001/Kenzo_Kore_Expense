import React from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import { cn, initials } from './utils';

export const Spinner: React.FC<{ className?: string; label?: string }> = ({ className, label = 'Loading' }) => (
  <Loader2 className={cn('w-5 h-5 animate-spin text-teal-700', className)} role="status" aria-label={label} />
);

/** Centered loading block for cards and pages. */
export const LoadingState: React.FC<{ label?: string; className?: string }> = ({ label = 'Loading…', className }) => (
  <div className={cn('flex flex-col items-center justify-center gap-3 py-12 text-sm text-muted', className)}>
    <Spinner />
    <span>{label}</span>
  </div>
);

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action, className, compact }) => (
  <div className={cn('flex flex-col items-center justify-center text-center', compact ? 'py-8 px-4' : 'py-14 px-6', className)}>
    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500 [&_svg]:w-5 [&_svg]:h-5">
      {icon || <Inbox />}
    </div>
    <p className="text-sm font-medium text-ink">{title}</p>
    {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/** Inline banner for errors / warnings / info inside cards and forms. */
export const Alert: React.FC<{
  tone?: 'danger' | 'warning' | 'info' | 'success';
  title?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  icon?: React.ReactNode;
}> = ({ tone = 'info', title, children, className, icon }) => {
  const styles = {
    danger: 'bg-danger-soft border-danger-border text-danger-strong',
    warning: 'bg-warning-soft border-warning-border text-warning-strong',
    info: 'bg-info-soft border-info-border text-info-strong',
    success: 'bg-success-soft border-success-border text-success-strong',
  }[tone];
  return (
    <div className={cn('flex gap-2.5 rounded-md border px-3 py-2.5 text-sm', styles, className)} role={tone === 'danger' ? 'alert' : 'status'}>
      <span className="mt-0.5 shrink-0 [&_svg]:w-4 [&_svg]:h-4">{icon || <AlertCircle />}</span>
      <div className="min-w-0">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5', 'text-[13px] leading-relaxed')}>{children}</div>}
      </div>
    </div>
  );
};

/** Avatar with initials fallback when the image is missing or fails to load. */
export const Avatar: React.FC<{ src?: string; name?: string; size?: number; className?: string }> = ({
  src,
  name,
  size = 32,
  className,
}) => {
  const [failed, setFailed] = React.useState(false);
  const style = { width: size, height: size, minWidth: size, fontSize: Math.max(10, Math.round(size * 0.38)) };
  if (!src || failed) {
    return (
      <span
        className={cn('inline-flex items-center justify-center rounded-full bg-navy-100 text-navy-700 font-semibold', className)}
        style={style}
        aria-label={name}
      >
        {initials(name)}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={name || ''}
      onError={() => setFailed(true)}
      className={cn('rounded-full object-cover bg-slate-100', className)}
      style={style}
    />
  );
};
