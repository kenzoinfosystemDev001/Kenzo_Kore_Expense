import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge Tailwind class names, letting later classes override earlier ones. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** ₹1,23,456.00 */
export const formatINR = (value: number | string | null | undefined) => inrFormatter.format(Number(value) || 0);

/** ₹1.2L — for chart axes and tight spaces */
export const formatINRCompact = (value: number | string | null | undefined) => inrCompactFormatter.format(Number(value) || 0);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-07-29" or ISO timestamp -> "29 Jul 2026". Timezone-safe for date-only strings. */
export const formatDate = (value: string | null | undefined) => {
  if (!value) return '—';
  const ymd = value.slice(0, 10);
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return value;
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
};

/** "2026-07-29" -> "Jul 2026" */
export const formatMonth = (value: string) => {
  const [y, m] = value.slice(0, 7).split('-').map(Number);
  return y && m ? `${MONTHS[m - 1]} ${y}` : value;
};

/** Initials for avatar fallbacks: "Piyush Sharma" -> "PS" */
export const initials = (name?: string) =>
  (name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() || '')
    .join('') || '?';

/**
 * Restrained categorical palette for charts: brand navy/teal first,
 * then distinguishable neutrals. Semantic colours are not used for categories.
 */
export const CHART_COLORS = ['#0F766E', '#14243A', '#2563EB', '#0EA5E9', '#8098B6', '#5EEAD4', '#64748B', '#7C3AED', '#B3C2D6'];

export const chartAxisProps = {
  stroke: '#94A3B8',
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const;

export const chartGridProps = {
  stroke: '#E2E8F0',
  strokeDasharray: '3 3',
  vertical: false,
} as const;
