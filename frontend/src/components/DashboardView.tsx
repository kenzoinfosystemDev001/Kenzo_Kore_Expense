import React, { useMemo, useState } from 'react';
import { useApp } from '../AppContext';
import {
  Wallet,
  Clock,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Plus,
  Users,
  Trash2,
  AlertTriangle,
  BarChart3,
  PieChart as PieIcon,
  Building2,
  Inbox,
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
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
  RoleBadge,
  Select,
  StatCard,
  StatusBadge,
  CHART_COLORS,
  chartAxisProps,
  chartGridProps,
  formatDate,
  formatINR,
  formatINRCompact,
  formatMonth,
  useConfirm,
  useToast,
  type Column,
} from './ui';

const PENDING = ['Submitted', 'Pending Manager', 'Pending Finance'];
const APPROVED = ['Approved', 'Reimbursed'];

const sum = (list: Expense[]) => list.reduce((s, e) => s + (Number(e.amount) || 0), 0);
const ymd = (d: string) => (d ? d.slice(0, 10) : '');

/** Months between an expense date and today (0 = this month). */
const monthsAgo = (dateStr: string) => {
  const d = new Date(dateStr);
  const now = new Date();
  return (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
};

const PERIODS = [
  { value: 'ALL', label: 'All time' },
  { value: '15', label: 'Last 15 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '60', label: 'Last 60 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'Q1', label: 'Last 3 months' },
  { value: 'Q2', label: '3–6 months ago' },
  { value: 'Q3', label: '6–9 months ago' },
  { value: 'Q4', label: '9–12 months ago' },
];

export const DashboardView: React.FC = () => {
  const { currentUser, expenses, setCurrentTab, users, deleteUser } = useApp();
  const toast = useToast();
  const confirm = useConfirm();

  const [selectedDate, setSelectedDate] = useState('');
  const [period, setPeriod] = useState('ALL');

  const isEmployee = currentUser?.role === 'Employee';
  const scope = useMemo(
    () => (isEmployee ? expenses.filter(e => e.employeeId === currentUser?.id) : expenses),
    [expenses, isEmployee, currentUser?.id],
  );

  // KPI figures
  const pending = scope.filter(e => PENDING.includes(e.status));
  const approved = scope.filter(e => APPROVED.includes(e.status));
  const rejected = scope.filter(e => e.status === 'Rejected');
  const returned = scope.filter(e => e.status === 'Returned');
  const totalSpend = sum(scope);

  // Period / date filter for the trend chart
  const filtered = useMemo(() => {
    if (selectedDate) return scope.filter(e => ymd(e.date) === selectedDate);
    if (period === 'ALL') return scope;
    const quarter = { Q1: 0, Q2: 3, Q3: 6, Q4: 9 }[period as 'Q1'];
    if (quarter !== undefined) {
      return scope.filter(e => {
        const m = monthsAgo(e.date);
        return m >= quarter && m < quarter + 3;
      });
    }
    const cutoff = Date.now() - Number(period) * 86400000;
    return scope.filter(e => new Date(e.date).getTime() >= cutoff);
  }, [scope, selectedDate, period]);

  // Daily buckets for short windows, monthly buckets otherwise
  const granularity: 'day' | 'month' = selectedDate || ['15', '30', '60', '90'].includes(period) ? 'day' : 'month';
  const trendData = useMemo(() => {
    const buckets: Record<string, number> = {};
    filtered.forEach(e => {
      const key = granularity === 'day' ? ymd(e.date) : ymd(e.date).slice(0, 7);
      if (key) buckets[key] = (buckets[key] || 0) + (Number(e.amount) || 0);
    });
    return Object.keys(buckets)
      .sort()
      .map(k => ({
        key: k,
        label: granularity === 'day' ? formatDate(k).slice(0, 6) : formatMonth(k),
        amount: Math.round(buckets[k] * 100) / 100,
      }));
  }, [filtered, granularity]);

  // Category breakdown (highest first)
  const categoryData = useMemo(() => {
    const map: Record<string, number> = {};
    scope.forEach(e => (map[e.category] = (map[e.category] || 0) + (Number(e.amount) || 0)));
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [scope]);

  // Department spend (admin)
  const departmentData = useMemo(() => {
    const map: Record<string, number> = {};
    scope.forEach(e => {
      const name = e.departmentName || 'Unassigned';
      map[name] = (map[name] || 0) + (Number(e.amount) || 0);
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [scope]);

  const recent = useMemo(() => [...scope].sort((a, b) => ymd(b.date).localeCompare(ymd(a.date))).slice(0, 6), [scope]);
  const pendingQueue = useMemo(() => [...pending].sort((a, b) => ymd(a.date).localeCompare(ymd(b.date))).slice(0, 5), [pending]);

  const handleDeleteUser = async (id: string, name: string) => {
    const ok = await confirm({
      title: `Delete ${name}?`,
      description: 'This permanently removes the employee account and their expense records. This cannot be undone.',
      confirmLabel: 'Delete employee',
      tone: 'danger',
    });
    if (!ok) return;
    const res = await deleteUser(id);
    if (res.success) toast.success('Employee deleted', `${name} was removed.`);
    else toast.error('Could not delete employee', res.message);
  };

  const recentColumns: Column<Expense>[] = [
    {
      key: 'merchant',
      header: 'Merchant',
      cell: e => (
        <div className="min-w-0">
          <div className="font-medium text-ink truncate max-w-[220px]">{e.merchant || e.title}</div>
          <div className="text-xs text-muted truncate max-w-[220px]">{e.title}</div>
        </div>
      ),
    },
    ...(!isEmployee ? [{ key: 'employee', header: 'Employee', cell: (e: Expense) => e.employeeName, hideBelow: 'md' as const }] : []),
    { key: 'date', header: 'Date', cell: e => <span className="text-muted whitespace-nowrap">{formatDate(e.date)}</span>, hideBelow: 'sm' },
    { key: 'category', header: 'Category', cell: e => <span className="text-muted">{e.category}</span>, hideBelow: 'lg' },
    { key: 'amount', header: 'Amount', align: 'right', cell: e => <span className="font-medium tabular">{formatINR(e.amount)}</span> },
    { key: 'status', header: 'Status', cell: e => <StatusBadge status={e.status} /> },
  ];

  const directoryColumns: Column<(typeof users)[number]>[] = [
    {
      key: 'name',
      header: 'Employee',
      sortValue: u => u.name.toLowerCase(),
      cell: u => (
        <div className="flex items-center gap-3 min-w-0">
          <Avatar src={u.avatar} name={u.name} size={32} />
          <div className="min-w-0">
            <div className="font-medium text-ink truncate">{u.name}</div>
            <div className="text-xs text-muted truncate">{u.email}</div>
          </div>
        </div>
      ),
    },
    { key: 'role', header: 'Role', sortValue: u => u.role, cell: u => <RoleBadge role={u.role} /> },
    { key: 'designation', header: 'Designation', hideBelow: 'xl', sortValue: u => u.designation || '', cell: u => <span className="text-muted">{u.designation || '—'}</span> },
    {
      key: 'spend',
      header: 'Total claimed',
      align: 'right',
      hideBelow: 'sm',
      sortValue: u => sum(expenses.filter(e => e.employeeId === u.id)),
      cell: u => <span className="tabular">{formatINR(sum(expenses.filter(e => e.employeeId === u.id)))}</span>,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: u =>
        u.id !== currentUser?.id ? (
          <Button variant="ghost" size="icon-sm" onClick={() => handleDeleteUser(u.id, u.name)} aria-label={`Delete ${u.name}`} className="hover:text-danger hover:bg-danger-soft">
            <Trash2 />
          </Button>
        ) : (
          <span className="text-2xs text-muted">You</span>
        ),
    },
  ];

  const firstName = currentUser?.name?.split(' ')[0] || 'there';

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description={isEmployee ? 'Track your claims, reimbursements and spending.' : 'Company-wide spend, approvals and employee activity.'}
        actions={
          isEmployee ? (
            <Button icon={<Plus />} onClick={() => setCurrentTab('new-expense')}>
              New expense
            </Button>
          ) : (
            <>
              <Button variant="secondary" icon={<BarChart3 />} onClick={() => setCurrentTab('analytics')}>
                Reports
              </Button>
              <Button icon={<ArrowRight />} onClick={() => setCurrentTab('approvals')}>
                Review approvals
              </Button>
            </>
          )
        }
      />

      {/* Attention banner for returned claims */}
      {isEmployee && returned.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-card border border-warning-border bg-warning-soft px-4 py-3">
          <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
          <p className="text-sm text-warning-strong flex-1">
            {returned.length} claim{returned.length === 1 ? ' was' : 's were'} returned for corrections. Review and resubmit them.
          </p>
          <Button size="sm" variant="secondary" onClick={() => setCurrentTab('expenses')}>
            View claims
          </Button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label={isEmployee ? 'Total submitted' : 'Total spend'}
          value={formatINR(totalSpend)}
          icon={<Wallet />}
          tone="navy"
          hint={`${scope.length} claim${scope.length === 1 ? '' : 's'}`}
        />
        <StatCard
          label="Pending"
          value={formatINR(sum(pending))}
          icon={<Clock />}
          tone="warning"
          hint={`${pending.length} awaiting review`}
          onClick={!isEmployee ? () => setCurrentTab('approvals') : undefined}
        />
        <StatCard label="Approved" value={formatINR(sum(approved))} icon={<CheckCircle2 />} tone="success" hint={`${approved.length} claim${approved.length === 1 ? '' : 's'}`} />
        <StatCard
          label="Rejected"
          value={formatINR(sum(rejected))}
          icon={<XCircle />}
          tone="danger"
          hint={`${rejected.length} rejected${returned.length ? ` · ${returned.length} returned` : ''}`}
        />
      </div>

      {/* Trend + category */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Spend trend"
            description={granularity === 'day' ? 'Daily totals for the selected range' : 'Monthly totals'}
            actions={
              <>
                <div className="w-[150px]">
                  <Input
                    type="date"
                    value={selectedDate}
                    aria-label="Filter by date"
                    onChange={e => {
                      setSelectedDate(e.target.value);
                      setPeriod('ALL');
                    }}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="w-[150px]">
                  <Select
                    value={selectedDate ? '' : period}
                    aria-label="Time period"
                    onChange={e => {
                      setPeriod(e.target.value);
                      setSelectedDate('');
                    }}
                    className="h-8 text-xs"
                  >
                    {selectedDate && <option value="">Single date</option>}
                    {PERIODS.map(p => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </>
            }
          />
          <CardBody>
            {trendData.length === 0 ? (
              <EmptyState compact icon={<BarChart3 />} title="No spend in this range" description="Try a wider period or clear the date filter." className="h-64" />
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0F766E" stopOpacity={0.18} />
                        <stop offset="100%" stopColor="#0F766E" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid {...chartGridProps} />
                    <XAxis dataKey="label" {...chartAxisProps} dy={6} />
                    <YAxis {...chartAxisProps} width={64} tickFormatter={v => formatINRCompact(v)} />
                    <Tooltip content={<ChartTooltip />} cursor={{ stroke: '#CBD5E1' }} />
                    <Area type="monotone" dataKey="amount" name="Spend" stroke="#0F766E" strokeWidth={2} fill="url(#trendFill)" dot={trendData.length < 3} activeDot={{ r: 4 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="By category" description={`${categoryData.length} categor${categoryData.length === 1 ? 'y' : 'ies'}`} />
          <CardBody>
            {categoryData.length === 0 ? (
              <EmptyState compact icon={<PieIcon />} title="No expenses yet" className="h-64" />
            ) : (
              <>
                <div className="relative h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={76} paddingAngle={categoryData.length > 1 ? 1.5 : 0} stroke="#fff" strokeWidth={categoryData.length > 1 ? 2 : 0}>
                        {categoryData.map((_, i) => (
                          <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xs text-muted">Total</span>
                    <span className="text-sm font-semibold text-ink tabular">{formatINRCompact(totalSpend)}</span>
                  </div>
                </div>
                <ul className="mt-3 space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {categoryData.map((c, i) => (
                    <li key={c.name} className="flex items-center gap-2 text-xs">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                      <span className="text-muted truncate">{c.name}</span>
                      <span className="ml-auto font-medium text-ink tabular">{formatINR(c.value)}</span>
                      <span className="w-10 text-right text-muted tabular">{totalSpend ? Math.round((c.value / totalSpend) * 100) : 0}%</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Admin: departments + pending queue */}
      {!isEmployee && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <Card>
            <CardHeader title="Spend by department" icon={<Building2 />} />
            <CardBody>
              {departmentData.length === 0 ? (
                <EmptyState compact icon={<Building2 />} title="No department spend yet" className="h-56" />
              ) : (
                <BarList data={departmentData} />
              )}
            </CardBody>
          </Card>

          <Card className="flex flex-col">
            <CardHeader
              title="Pending approvals"
              description={`${pending.length} claim${pending.length === 1 ? '' : 's'} · ${formatINR(sum(pending))}`}
              actions={
                pending.length > 0 && (
                  <Button variant="link" size="sm" onClick={() => setCurrentTab('approvals')}>
                    Open queue <ArrowRight />
                  </Button>
                )
              }
            />
            {pendingQueue.length === 0 ? (
              <EmptyState compact icon={<CheckCircle2 />} title="Nothing waiting for review" description="New submissions will appear here." />
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {pendingQueue.map(e => (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => setCurrentTab('approvals')}
                      className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-ink truncate">{e.title || e.merchant}</div>
                        <div className="text-xs text-muted truncate">
                          {e.employeeName} · {formatDate(e.date)} · {e.category}
                        </div>
                      </div>
                      <span className="text-sm font-medium text-ink tabular">{formatINR(e.amount)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Recent transactions */}
      <Card className="overflow-hidden">
        <CardHeader
          title={isEmployee ? 'My recent expenses' : 'Recent transactions'}
          actions={
            <Button variant="link" size="sm" onClick={() => setCurrentTab('expenses')}>
              View all <ArrowRight />
            </Button>
          }
        />
        <DataTable
          columns={recentColumns}
          rows={recent}
          rowKey={e => e.id}
          pageSize={6}
          pageSizeOptions={[6]}
          caption="Recent expenses"
          empty={
            <EmptyState
              icon={<Inbox />}
              title="No expenses yet"
              description={isEmployee ? 'Submit your first expense claim to see it here.' : 'Expenses submitted by employees will appear here.'}
              action={isEmployee && <Button icon={<Plus />} onClick={() => setCurrentTab('new-expense')}>New expense</Button>}
            />
          }
        />
      </Card>

      {/* Admin: employee monitoring */}
      {!isEmployee && (
        <Card className="overflow-hidden">
          <CardHeader
            title="Employees"
            icon={<Users />}
            description={`${users.length} account${users.length === 1 ? '' : 's'} in the directory`}
            actions={
              <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => setCurrentTab('settings')}>
                Add employee
              </Button>
            }
          />
          <DataTable
            columns={directoryColumns}
            rows={users}
            rowKey={u => u.id}
            pageSize={5}
            pageSizeOptions={[5, 10, 25]}
            initialSort={{ key: 'name', direction: 'asc' }}
            caption="Employee directory"
            empty={<EmptyState compact icon={<Users />} title="No employees yet" />}
          />
        </Card>
      )}
    </div>
  );
};
