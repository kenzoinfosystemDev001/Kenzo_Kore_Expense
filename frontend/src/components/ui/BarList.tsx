import React from 'react';
import { cn, formatINR } from './utils';

interface BarListProps {
  data: { name: string; value: number }[];
  valueFormatter?: (v: number) => string;
  /** Bar colour (Tailwind bg class) */
  barClassName?: string;
  className?: string;
}

/**
 * Ranked horizontal bars rendered in HTML: labels never clip, it reflows at any width,
 * and screen readers get plain text.
 */
export const BarList: React.FC<BarListProps> = ({ data, valueFormatter = formatINR, barClassName = 'bg-navy-700', className }) => {
  const max = Math.max(...data.map(d => d.value), 0) || 1;
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <ul className={cn('space-y-3', className)}>
      {data.map(d => (
        <li key={d.name}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-ink" title={d.name}>
              {d.name}
            </span>
            <span className="shrink-0 tabular">
              <span className="font-medium text-ink">{valueFormatter(d.value)}</span>
              <span className="ml-2 text-xs text-muted">{Math.round((d.value / total) * 100)}%</span>
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full rounded-full bg-slate-100" aria-hidden>
            <div className={cn('h-2 rounded-full', barClassName)} style={{ width: `${Math.max(2, (d.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
};
