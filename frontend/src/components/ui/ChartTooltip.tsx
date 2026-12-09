import React from 'react';
import { formatINR } from './utils';

/** Recharts tooltip in the product style. Pass as <Tooltip content={<ChartTooltip />} />. */
export const ChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string; payload?: any }>;
  label?: React.ReactNode;
  valueFormatter?: (v: number) => string;
}> = ({ active, payload, label, valueFormatter = formatINR }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-md border border-line bg-white px-3 py-2 shadow-raised text-xs">
      {label !== undefined && label !== '' && <div className="mb-1 font-medium text-ink">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-muted">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.payload?.fill }} aria-hidden />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-medium text-ink tabular">{valueFormatter(Number(p.value) || 0)}</span>
        </div>
      ))}
    </div>
  );
};
