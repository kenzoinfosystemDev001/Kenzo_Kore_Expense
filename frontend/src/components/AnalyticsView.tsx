import React, { useMemo, useState } from 'react';
import { useApp } from '../AppContext';
import { Wallet, Receipt, Percent, Calculator, BarChart3, Building2, PieChart as PieIcon, Users, Activity } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import type { Expense } from '../types';
import {
  Avatar,
  Button,
  Card,
  CardBody,
  CardHeader,
  BarList,
  ChartTooltip,
  DataTable,
  EmptyState,
  Input,
  PageHeader,
  Select,
  StatCard,
  CHART_COLORS,
  chartAxisProps,
  chartGridProps,
  formatINR,
  formatINRCompact,
  formatMonth,
  type Column,
} from './ui';

const PENDING = ['Submitted', 'Pending Manager', 'Pending Finance'];
const APPROVED = ['Approved', 'Reimbursed'];

const STATUS_COLORS: Record<string, string> = {
  Approved: '#16A34A',
  Reimbursed: '#0F766E',
  Rejected: '#DC2626',
  Returned: '#D97706',
  Submitted: '#2563EB',
  'Pending Manager': '#F59E0B',
  'Pending Finance': '#FBBF24',
  Draft: '#94A3B8',
  Cancelled: '#64748B',
};

const ymd = (d: string) => (d ? d.slice(0, 10) : '');
const amount = (e: Expense) => Number(e.amount) || 0;
const sum = (list: Expense[]) => list.reduce((s, e) => s + amount(e), 0);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Preset = 'all' | 'this-month' | '3m' | '6m' | 'this-year' | 'custom';

const presetRange = (p: Preset): { from: string; to: string } => {
  const now = new Date();
  switch (p) {
    case 'this-month':
      return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
    case '3m':
      return { from: iso(new Date(now.getFullYear(), now.getMonth() - 2, 1)), to: iso(now) };
    case '6m':
      return { from: iso(new Date(now.getFullYear(), now.getMonth() - 5, 1)), to: iso(now) };
    case 'this-year':
      return { from: iso(new Date(now.getFullYear(), 0, 1)), to: iso(now) };
    default:
      return { from: '', to: '' };
  }
};

interface SpenderRow {
  id: string;
  name: string;
  avatar?: string;
  department: string;
  count: number;
  total: number;
  approved: number;
  pending: number;
}

export const AnalyticsView: React.FC = () => {
  const { expenses, users } = useApp();
  const [preset, setPreset] = useState<Preset>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const applyPreset = (p: Preset) => {
    setPreset(p);
    if (p !== 'custom') {
      const r = presetRange(p);
      setFrom(r.from);
      setTo(r.to);
    }
  };

  const rangeInvalid = !!from && !!to && from > to;

  const filtered = useMemo(() => {
    if (rangeInvalid) return [];
    return expenses.filter(e => {
      const d = ymd(e.date);
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });
  }, [expenses, from, to, rangeInvalid]);

  // KPIs
  const total = sum(filtered);
  const approvedList = filtered.filter(e => APPROVED.includes(e.status));
  const rejectedList = filtered.filter(e => e.status === 'Rejected');
  const pendingList = filtered.filter(e => PENDING.includes(e.status));
  const decided = approvedList.length + rejectedList.length;
  const approvalRate = decided ? Math.round((approvedList.length / decided) * 100) : null;
  const avgClaim = filtered.length ? total / filtered.length : 0;

  // Monthly trend split by outcome
  const monthly = useMemo(() => {
    const map: Record<string, { approved: number; pending: number; other: number }> = {};
    filtered.forEach(e => {
      const key = ymd(e.date).slice(0, 7);
      if (!key) return;
      const m = (map[key] ||= { approved: 0, pending: 0, other: 0 });
      if (APPROVED.includes(e.status)) m.approved += amount(e);
      else if (PENDING.includes(e.status)) m.pending += amount(e);
      else m.other += amount(e);
    });
    return Object.keys(map)
      .sort()
      .map(k => ({ label: formatMonth(k), Approved: map[k].approved, Pending: map[k].pending, 'Rejected / other': map[k].other }));
  }, [filtered]);

  const departmentData = useMemo(() => {
    const map: Record<string, number> = {};
    filtered.forEach(e => {
      const n = e.departmentName || 'Unassigned';
      map[n] = (map[n] || 0) + amount(e);
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filtered]);

  const categoryData = useMemo(() => {
    const map: Record<string, number> = {};
    filtered.forEach(e => (map[e.category] = (map[e.category] || 0) + amount(e)));
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filtered]);

  const statusData = useMemo(() => {
    const map: Record<string, { count: number; value: number }> = {};
    filtered.forEach(e => {
      const m = (map[e.status] ||= { count: 0, value: 0 });
      m.count += 1;
      m.value += amount(e);
    });
    return Object.entries(map)
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.count - a.count);
  }, [filtered]);

  const spenders: SpenderRow[] = useMemo(() => {
    const map: Record<string, SpenderRow> = {};
    filtered.forEach(e => {
      const u = users.find(x => x.id === e.employeeId);
      const row = (map[e.employeeId] ||= {
        id: e.employeeId,
        name: u?.name || e.employeeName || 'Unknown',
        avatar: u?.avatar,
        department: e.departmentName || 'Unassigned',
        count: 0,
        total: 0,
        approved: 0,
        pending: 0,
      });
      row.count += 1;
      row.total += amount(e);
      if (APPROVED.includes(e.status)) row.approved += amount(e);
      if (PENDING.includes(e.status)) row.pending += amount(e);
    });
    return Object.values(map);
  }, [filtered, users]);

  const spenderColumns: Column<SpenderRow>[] = [
    {
      key: 'rank',
      header: '#',
      cell: r => <span className="text-muted tabular">{[...spenders].sort((a, b) => b.total - a.total).findIndex(s => s.id === r.id) + 1}</span>,
      className: 'w-10',
    },
    {
      key: 'name',
      header: 'Employee',
      sortValue: r => r.name.toLowerCase(),
      cell: r => (
        <div className="flex items-center gap-3 min-w-0">
          <Avatar src={r.avatar} name={r.name} size={28} />
          <div className="min-w-0">
            <div className="font-medium text-ink truncate">{r.name}</div>
            <div className="text-xs text-muted truncate">{r.department}</div>
          </div>
        </div>
      ),
    },
    { key: 'count', header: 'Claims', align: 'right', sortValue: r => r.count, cell: r => <span className="tabular">{r.count}</span> },
    { key: 'approved', header: 'Approved', align: 'right', hideBelow: 'md', sortValue: r => r.approved, cell: r => <span className="tabular">{formatINR(r.approved)}</span> },
    { key: 'pending', header: 'Pending', align: 'right', hideBelow: 'lg', sortValue: r => r.pending, cell: r => <span className="tabular text-muted">{formatINR(r.pending)}</span> },
    { key: 'total', header: 'Total', align: 'right', sortValue: r => r.total, cell: r => <span className="font-medium tabular">{formatINR(r.total)}</span> },
    {
      key: 'share',
      header: 'Share',
      hideBelow: 'xl',
      cell: r => {
        const pct = total ? (r.total / total) * 100 : 0;
        return (
          <div className="flex items-center gap-2 min-w-[90px]">
            <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full rounded-full bg-navy-700" style={{ width: `${pct}%` }} />
            </div>
            <span className="w-9 text-right text-xs text-muted tabular">{pct.toFixed(0)}%</span>
          </div>
        );
      },
    },
  ];

  const noData = filtered.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Reports & Analytics" description="Company spend by period, department, category, employee and status." />

      {/* Period filter */}
      <Card className="p-3 sm:p-4">
        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
          <div className="space-y-1.5 lg:w-48">
            <label htmlFor="analytics-period" className="block text-xs font-medium text-ink">
              Period
            </label>
            <Select id="analytics-period" value={preset} onChange={e => applyPreset(e.target.value as Preset)}>
              <option value="all">All time</option>
              <option value="this-month">This month</option>
              <option value="3m">Last 3 months</option>
              <option value="6m">Last 6 months</option>
              <option value="this-year">This year</option>
              <option value="custom">Custom range</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:w-80">
            <div className="space-y-1.5">
              <label htmlFor="analytics-from" className="block text-xs font-medium text-ink">
                From
              </label>
              <Input
                id="analytics-from"
                type="date"
                value={from}
                max={to || undefined}
                invalid={rangeInvalid}
                onChange={e => {
                  setFrom(e.target.value);
                  setPreset('custom');
                }}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="analytics-to" className="block text-xs font-medium text-ink">
                To
              </label>
              <Input
                id="analytics-to"
                type="date"
                value={to}
                min={from || undefined}
                invalid={rangeInvalid}
                onChange={e => {
                  setTo(e.target.value);
                  setPreset('custom');
                }}
              />
            </div>
          </div>
          <div className="flex items-center gap-3 lg:ml-auto">
            {rangeInvalid ? (
              <span className="text-xs text-danger" role="alert">
                “From” date must be before “To” date.
              </span>
            ) : (
              <span className="text-xs text-muted">
                {filtered.length} of {expenses.length} claims
              </span>
            )}
            {(from || to) && (
              <Button variant="ghost" size="sm" onClick={() => applyPreset('all')}>
                Reset
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Total spend" value={formatINR(total)} icon={<Wallet />} tone="navy" hint={`${formatINR(sum(approvedList))} approved`} />
        <StatCard label="Claims" value={filtered.length} icon={<Receipt />} tone="teal" hint={`${pendingList.length} pending · ${rejectedList.length} rejected`} />
        <StatCard label="Average claim" value={formatINR(avgClaim)} icon={<Calculator />} tone="info" hint="per submitted claim" />
        <StatCard
          label="Approval rate"
          value={approvalRate === null ? '—' : `${approvalRate}%`}
          icon={<Percent />}
          tone="success"
          hint={decided ? `${approvedList.length} of ${decided} decided claims` : 'No decided claims yet'}
        />
      </div>

      {noData ? (
        <Card>
          <EmptyState
            icon={<BarChart3 />}
            title={expenses.length === 0 ? 'No expense data yet' : 'No expenses in this period'}
            description={expenses.length === 0 ? 'Reports will appear once employees submit claims.' : 'Choose a wider period to see results.'}
            action={expenses.length > 0 && <Button variant="secondary" onClick={() => applyPreset('all')}>Show all time</Button>}
          />
        </Card>
      ) : (
        <>
          {/* Monthly trend */}
          <Card>
            <CardHeader title="Monthly spend" description="By outcome, per month" icon={<BarChart3 />} />
            <CardBody>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="28%">
                    <CartesianGrid {...chartGridProps} />
                    <XAxis dataKey="label" {...chartAxisProps} dy={6} />
                    <YAxis {...chartAxisProps} width={64} tickFormatter={v => formatINRCompact(v)} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: '#F1F5F9' }} />
                    <Bar dataKey="Approved" stackId="a" fill="#0F766E" maxBarSize={48} />
                    <Bar dataKey="Pending" stackId="a" fill="#8098B6" maxBarSize={48} />
                    <Bar dataKey="Rejected / other" stackId="a" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
                {[
                  ['Approved', '#0F766E'],
                  ['Pending', '#8098B6'],
                  ['Rejected / other', '#CBD5E1'],
                ].map(([l, c]) => (
                  <span key={l} className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm" style={{ background: c }} />
                    {l}
                  </span>
                ))}
              </div>
            </CardBody>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            {/* Department */}
            <Card>
              <CardHeader title="Spend by department" icon={<Building2 />} />
              <CardBody>
                <BarList data={departmentData} />
              </CardBody>
            </Card>

            {/* Category */}
            <Card>
              <CardHeader title="Spend by category" icon={<PieIcon />} description={`${categoryData.length} categor${categoryData.length === 1 ? 'y' : 'ies'}`} />
              <CardBody>
                <div className="flex flex-col 2xl:flex-row items-center gap-4">
                  <div className="relative h-48 w-48 shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={56} outerRadius={84} paddingAngle={categoryData.length > 1 ? 1.5 : 0} stroke="#fff" strokeWidth={categoryData.length > 1 ? 2 : 0}>
                          {categoryData.map((_, i) => (
                            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xs text-muted">Total</span>
                      <span className="text-sm font-semibold text-ink tabular">{formatINRCompact(total)}</span>
                    </div>
                  </div>
                  <ul className="w-full space-y-1.5 max-h-48 overflow-y-auto overflow-x-hidden pr-1">
                    {categoryData.map((c, i) => (
                      <li key={c.name} className="flex items-center gap-2 text-xs">
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                        <span className="text-muted truncate">{c.name}</span>
                        <span className="ml-auto font-medium text-ink tabular">{formatINR(c.value)}</span>
                        <span className="w-9 text-right text-muted tabular">{total ? Math.round((c.value / total) * 100) : 0}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 2xl:grid-cols-3 gap-4 sm:gap-6">
            {/* Top spenders */}
            <Card className="2xl:col-span-2 overflow-hidden">
              <CardHeader title="Top spenders" icon={<Users />} description="Employees ranked by total claimed in this period" />
              <DataTable
                columns={spenderColumns}
                rows={spenders}
                rowKey={r => r.id}
                pageSize={5}
                pageSizeOptions={[5, 10, 25]}
                initialSort={{ key: 'total', direction: 'desc' }}
                caption="Top spenders"
              />
            </Card>

            {/* Status distribution */}
            <Card>
              <CardHeader title="Status distribution" icon={<Activity />} description="Claims by workflow status" />
              <CardBody className="space-y-3">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  {statusData.map(s => (
                    <div
                      key={s.name}
                      style={{ width: `${(s.count / filtered.length) * 100}%`, background: STATUS_COLORS[s.name] || '#94A3B8' }}
                      title={`${s.name}: ${s.count}`}
                    />
                  ))}
                </div>
                <ul className="divide-y divide-line">
                  {statusData.map(s => (
                    <li key={s.name} className="flex items-center gap-2 py-2 text-sm">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ background: STATUS_COLORS[s.name] || '#94A3B8' }} />
                      <span className="text-ink">{s.name}</span>
                      <span className="ml-auto text-muted tabular">{formatINR(s.value)}</span>
                      <span className="w-14 text-right font-medium text-ink tabular">
                        {s.count} <span className="text-xs font-normal text-muted">({Math.round((s.count / filtered.length) * 100)}%)</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};
