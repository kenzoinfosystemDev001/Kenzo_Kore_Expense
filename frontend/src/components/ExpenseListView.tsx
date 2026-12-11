import React, { useCallback, useMemo, useState } from 'react';
import { useApp } from '../AppContext';
import { Expense, ExpenseStatus } from '../types';
import { downloadFileAutomatically } from '../utils/downloadHelper';
import { exportCsv, exportExcel, exportPdf, printExpenses, filterByDateRange } from '../utils/exportExpenses';
import { ReceiptViewer } from './ReceiptViewer';
import {
  Search,
  Eye,
  FileDown,
  Download,
  Trash2,
  AlertTriangle,
  Plus,
  FileText,
  FileSpreadsheet,
  Printer,
  Receipt,
  CheckCircle2,
  Undo2,
  XCircle,
  FilterX,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  FormField,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
  cn,
  formatDate,
  formatINR,
  useConfirm,
  useFeedback,
  useToast,
  type Column,
} from './ui';

const STATUS_OPTIONS: ExpenseStatus[] = [
  'Draft',
  'Submitted',
  'Pending Manager',
  'Pending Finance',
  'Approved',
  'Returned',
  'Rejected',
  'Reimbursed',
  'Cancelled',
];

const BASE_CATEGORIES = [
  'Travel',
  'Meals',
  'Accommodation',
  'Fuel',
  'Office Supplies',
  'Software Subscription',
  'Cloud Services',
  'Internet',
  'Other',
];

const EXPORT_PRESETS = [
  ['this-month', 'This month'],
  ['last-month', 'Last month'],
  ['last-90', 'Last 90 days'],
  ['this-year', 'This year'],
  ['all', 'All dates'],
] as const;

const EXPORT_FORMATS = [
  ['excel', 'Excel (.xlsx)', FileSpreadsheet],
  ['pdf', 'PDF', FileText],
  ['csv', 'CSV', FileDown],
  ['print', 'Print', Printer],
] as const;

/** Small label/value row used in the detail panel */
const DetailRow: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <div className={cn('flex items-start justify-between gap-4 py-2 text-sm', className)}>
    <dt className="text-muted shrink-0">{label}</dt>
    <dd className="text-ink font-medium text-right break-words min-w-0">{children || '—'}</dd>
  </div>
);

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h4 className="text-xs font-semibold text-ink mb-2">{children}</h4>
);

export const ExpenseListView: React.FC = () => {
  const { expenses, currentUser, updateExpenseStatus, deleteExpense, setCurrentTab } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const { prompt } = useFeedback();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [activeExpense, setActiveExpense] = useState<Expense | null>(null);
  const [adminComment, setAdminComment] = useState('');
  const [actionBusy, setActionBusy] = useState<ExpenseStatus | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [viewerReceipt, setViewerReceipt] = useState<{ url: string; title: string } | null>(null);

  // Export panel state
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFrom, setExportFrom] = useState('');
  const [exportTo, setExportTo] = useState('');
  const [exportBusy, setExportBusy] = useState<string | null>(null);

  const isEmployee = currentUser.role === 'Employee';

  // Role scoping: employees only see their own expenses
  const scoped = useMemo(
    () => (isEmployee ? expenses.filter(exp => exp.employeeId === currentUser.id) : expenses),
    [expenses, isEmployee, currentUser.id],
  );

  // Filters logic
  const filteredExpenses = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return scoped.filter(exp => {
      const searchMatch =
        (exp.merchant || '').toLowerCase().includes(q) ||
        (exp.title || '').toLowerCase().includes(q) ||
        (exp.employeeName || '').toLowerCase().includes(q) ||
        exp.id.toLowerCase().includes(q);
      const statusMatch = selectedStatus === 'ALL' || exp.status === selectedStatus;
      const catMatch = selectedCategory === 'ALL' || exp.category === selectedCategory;
      return searchMatch && statusMatch && catMatch;
    });
  }, [scoped, searchTerm, selectedStatus, selectedCategory]);

  // Base category list plus any category actually present in the data
  const categoriesList = useMemo(
    () => Array.from(new Set([...BASE_CATEGORIES, ...scoped.map(e => e.category).filter(Boolean)])),
    [scoped],
  );

  const hasOtherFilters = !!searchTerm || selectedStatus !== 'ALL' || selectedCategory !== 'ALL';
  const clearFilters = () => {
    setSearchTerm('');
    setSelectedStatus('ALL');
    setSelectedCategory('ALL');
  };

  // Stable close handlers (Modal re-runs its focus effect when onClose changes)
  const closeDetail = useCallback(() => {
    setActiveExpense(null);
    setAdminComment('');
  }, []);
  const closeExport = useCallback(() => setExportOpen(false), []);

  const handleAction = async (status: ExpenseStatus) => {
    if (!activeExpense) return;
    let commentToUse = adminComment;

    if ((status === 'Rejected' || status === 'Returned') && !adminComment.trim()) {
      const reason = await prompt({
        title: status === 'Returned' ? 'Return expense for changes' : 'Reject expense',
        description: `Please enter the reason for ${status === 'Returned' ? 'returning' : 'rejecting'} this expense claim.`,
        label: 'Reason',
        placeholder: status === 'Returned' ? 'e.g. Please attach the GST invoice' : 'e.g. Duplicate claim',
        confirmLabel: status === 'Returned' ? 'Return claim' : 'Reject claim',
        tone: status === 'Rejected' ? 'danger' : 'primary',
      });
      if (reason === null) return; // Cancelled
      commentToUse = reason.trim() || `${status} by Admin ${currentUser.name}`;
    }

    if (actionBusy) return;
    setActionBusy(status);
    const result = await updateExpenseStatus(activeExpense.id, status, commentToUse);
    setActionBusy(null);

    if (!result.success) {
      toast.error('Could not update the claim', result.message);
      return;
    }

    const newStatus = result.newStatus || status;
    if (newStatus === 'Approved') {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
      });
    }
    if (newStatus === 'Pending Finance') toast.success('Approved, sent to finance review', activeExpense.title);
    else toast.success(`Expense ${newStatus.toLowerCase()}`, activeExpense.title);

    // Show the claim's real new status in the open dialog
    setActiveExpense(prev =>
      prev
        ? {
            ...prev,
            status: newStatus,
            history: [
              ...prev.history,
              {
                id: `h_temp_${Date.now()}`,
                status: newStatus,
                updatedBy: currentUser.name,
                updatedAt: new Date().toISOString(),
                comment: commentToUse,
              },
            ],
          }
        : null,
    );

    setAdminComment('');
  };

  const handleDelete = async (exp: Expense) => {
    const ok = await confirm({
      title: 'Delete expense claim?',
      description: `This permanently deletes "${exp.title}" from ${exp.employeeName} for ${formatINR(exp.amount)}. This cannot be undone.`,
      confirmLabel: 'Delete expense',
      tone: 'danger',
    });
    if (!ok) return;
    setDeletingId(exp.id);
    const result = await deleteExpense(exp.id);
    setDeletingId(null);
    if (result.success) toast.success('Expense deleted', exp.title);
    else toast.error('Could not delete expense', result.message);
  };

  // Expenses that will be exported: current search/status/category filters + chosen date range
  const exportRangeInvalid = !!exportFrom && !!exportTo && exportFrom > exportTo;
  const expensesToExport = exportRangeInvalid ? [] : filterByDateRange(filteredExpenses, exportFrom, exportTo);

  const toYmd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const applyPreset = (preset: 'this-month' | 'last-month' | 'last-90' | 'this-year' | 'all') => {
    const now = new Date();
    if (preset === 'all') {
      setExportFrom('');
      setExportTo('');
    } else if (preset === 'this-month') {
      setExportFrom(toYmd(new Date(now.getFullYear(), now.getMonth(), 1)));
      setExportTo(toYmd(now));
    } else if (preset === 'last-month') {
      setExportFrom(toYmd(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
      setExportTo(toYmd(new Date(now.getFullYear(), now.getMonth(), 0)));
    } else if (preset === 'last-90') {
      setExportFrom(toYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89)));
      setExportTo(toYmd(now));
    } else {
      setExportFrom(toYmd(new Date(now.getFullYear(), 0, 1)));
      setExportTo(toYmd(now));
    }
  };

  const runExport = async (format: 'csv' | 'excel' | 'pdf' | 'print') => {
    if (expensesToExport.length === 0 || exportBusy) return;
    const meta = { from: exportFrom, to: exportTo, generatedBy: currentUser.name };
    setExportBusy(format);
    try {
      if (format === 'csv') exportCsv(expensesToExport, meta);
      else if (format === 'excel') await exportExcel(expensesToExport, meta);
      else if (format === 'pdf') await exportPdf(expensesToExport, meta);
      else printExpenses(expensesToExport, meta);
    } catch (err) {
      console.error('Export failed:', err);
      toast.error('Export failed', 'Please try again.');
    } finally {
      setExportBusy(null);
    }
  };

  const exportTotal = expensesToExport.reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const columns: Column<Expense>[] = [
    {
      key: 'title',
      header: 'Expense',
      sortValue: e => (e.title || '').toLowerCase(),
      cell: e => (
        <div className="min-w-0">
          <div className="font-medium text-ink truncate max-w-[240px]">{e.title}</div>
          <div className="text-xs text-muted truncate max-w-[240px]">{e.merchant}</div>
        </div>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      hideBelow: 'sm',
      sortValue: e => (e.date || '').slice(0, 10),
      cell: e => <span className="text-muted whitespace-nowrap">{formatDate(e.date)}</span>,
    },
    ...(!isEmployee
      ? [
          {
            key: 'employee',
            header: 'Employee',
            hideBelow: 'md' as const,
            sortValue: (e: Expense) => (e.employeeName || '').toLowerCase(),
            cell: (e: Expense) => <span className="whitespace-nowrap">{e.employeeName}</span>,
          },
        ]
      : []),
    {
      key: 'category',
      header: 'Category',
      hideBelow: 'xl',
      sortValue: e => e.category || '',
      cell: e => <span className="text-muted">{e.category}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortValue: e => Number(e.amount) || 0,
      cell: e => <span className="font-medium tabular whitespace-nowrap">{formatINR(e.amount)}</span>,
    },
    {
      key: 'compliance',
      header: 'Compliance',
      hideBelow: 'xl',
      sortValue: e => e.policyViolations.length,
      cell: e =>
        e.policyViolations.length > 0 ? (
          <Badge tone="warning">
            <AlertTriangle className="w-3 h-3" />
            {e.policyViolations.length} flag{e.policyViolations.length === 1 ? '' : 's'}
          </Badge>
        ) : (
          <span className="text-xs text-muted">Compliant</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: e => e.status,
      cell: e => <StatusBadge status={e.status} />,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: e => (
        <div className="flex items-center justify-end gap-1" onClick={ev => ev.stopPropagation()}>
          <Button variant="ghost" size="icon-sm" onClick={() => setActiveExpense(e)} aria-label={`View ${e.title}`} title="View details">
            <Eye />
          </Button>
          {(e.status === 'Draft' ||
            (!isEmployee && (currentUser.role === 'Super Admin' || (e.status !== 'Approved' && e.status !== 'Reimbursed')))) && (
            <Button
              variant="ghost"
              size="icon-sm"
              loading={deletingId === e.id}
              disabled={!!deletingId}
              onClick={() => handleDelete(e)}
              aria-label={`Delete ${e.title}`}
              title="Delete expense"
              className="hover:text-danger hover:bg-danger-soft"
            >
              <Trash2 />
            </Button>
          )}
        </div>
      ),
    },
  ];

  const ae = activeExpense;
  const receiptIsPdf =
    !!ae?.receiptUrl &&
    (ae.receiptUrl.toLowerCase().includes('.pdf') ||
      ae.receiptUrl.includes('application/pdf') ||
      ae.title.toLowerCase().includes('pdf') ||
      ae.businessPurpose.toLowerCase().includes('pdf'));
  const receiptIsImage =
    !!ae?.receiptUrl && (ae.receiptUrl.startsWith('blob:') || ae.receiptUrl.startsWith('http') || ae.receiptUrl.startsWith('data:'));
  // Reviewers can't act on their own claims (the server refuses it too)
  const canReview =
    !isEmployee && !!ae && ae.employeeId !== currentUser.id && ['Submitted', 'Pending Manager', 'Pending Finance'].includes(ae.status);

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEmployee ? 'My expenses' : 'All expenses'}
        description={isEmployee ? 'Track the status of your claims and review their history.' : 'Every claim across the company, with audit history and receipts.'}
        actions={
          <>
            <Button variant="secondary" icon={<FileDown />} onClick={() => setExportOpen(true)}>
              Export / Print
            </Button>
            <Button icon={<Plus />} onClick={() => setCurrentTab('new-expense')}>
              {isEmployee ? 'New expense' : 'Add expense'}
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        {/* Filters toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
          <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[220px] lg:max-w-sm">
            <Input
              type="search"
              leadingIcon={<Search />}
              placeholder="Search title, merchant, employee or ID"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              aria-label="Search expenses"
            />
          </div>
          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2 lg:ml-auto">
            <div className="w-full sm:w-44">
              <Select value={selectedStatus} onChange={e => setSelectedStatus(e.target.value)} aria-label="Filter by status">
                <option value="ALL">All statuses</option>
                {STATUS_OPTIONS.map(s => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-full sm:w-48">
              <Select value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)} aria-label="Filter by category">
                <option value="ALL">All categories</option>
                {categoriesList.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>
            {hasOtherFilters && (
              <Button variant="ghost" size="sm" icon={<FilterX />} onClick={clearFilters}>
                Clear
              </Button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-2 text-xs text-muted border-b border-line bg-slate-50/50">
          <span>
            {filteredExpenses.length} of {scoped.length} expense{scoped.length === 1 ? '' : 's'}
          </span>
          <span className="tabular">
            Total <span className="font-medium text-ink">{formatINR(filteredExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0))}</span>
          </span>
        </div>

        <DataTable
          columns={columns}
          rows={filteredExpenses}
          rowKey={e => e.id}
          pageSize={10}
          initialSort={{ key: 'date', direction: 'desc' }}
          onRowClick={e => setActiveExpense(e)}
          caption="Expenses"
          empty={
            scoped.length === 0 ? (
              <EmptyState
                icon={<Receipt />}
                title="No expenses yet"
                description={isEmployee ? 'Submit your first expense claim to start tracking it here.' : 'Claims submitted by employees will appear here.'}
                action={
                  <Button icon={<Plus />} onClick={() => setCurrentTab('new-expense')}>
                    New expense
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<Search />}
                title="No matching expenses"
                description="Try a different search term or clear the filters."
                action={
                  <Button variant="secondary" icon={<FilterX />} onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            )
          }
        />
      </Card>

      {/* Expense detail */}
      <Modal
        open={!!ae}
        onClose={closeDetail}
        size="xl"
        eyebrow={ae ? `Expense ${ae.referenceNumber || ae.id}` : undefined}
        title={ae?.title}
        footer={
          canReview ? (
            <>
              <Button variant="secondary" icon={<Undo2 />} onClick={() => handleAction('Returned')} loading={actionBusy === 'Returned'} disabled={!!actionBusy}>
                Return for changes
              </Button>
              <Button variant="danger" icon={<XCircle />} onClick={() => handleAction('Rejected')} loading={actionBusy === 'Rejected'} disabled={!!actionBusy}>
                Reject
              </Button>
              <Button icon={<CheckCircle2 />} onClick={() => handleAction('Approved')} loading={actionBusy === 'Approved'} disabled={!!actionBusy}>
                {ae?.status === 'Pending Finance' ? 'Final approval' : 'Approve claim'}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={closeDetail}>
              Close
            </Button>
          )
        }
      >
        {ae && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Left: details, violations, timeline */}
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-slate-50/60 px-4 py-3">
                <div>
                  <div className="text-xs text-muted">Claim amount</div>
                  <div className="text-xl font-semibold text-ink tabular">{formatINR(ae.amount)}</div>
                </div>
                <StatusBadge status={ae.status} />
              </div>

              <div>
                <SectionTitle>Details</SectionTitle>
                <dl className="divide-y divide-line rounded-card border border-line px-4">
                  <DetailRow label="Employee">{ae.employeeName}</DetailRow>
                  <DetailRow label="Date">{formatDate(ae.date)}</DetailRow>
                  <DetailRow label="Merchant">{ae.merchant}</DetailRow>
                  <DetailRow label="Location">{ae.location}</DetailRow>
                  <DetailRow label="Category">{ae.category}</DetailRow>
                  {ae.departmentName && <DetailRow label="Department">{ae.departmentName}</DetailRow>}
                  <DetailRow label="Description">{ae.businessPurpose}</DetailRow>
                  <DetailRow label="Payment mode">{ae.paymentMethod}</DetailRow>
                  <DetailRow label="Tax amount">
                    <span className="tabular">{formatINR(ae.taxAmount)}</span>
                  </DetailRow>
                  {ae.gstNumber && (
                    <DetailRow label="GST number">
                      <span className="font-mono text-xs">{ae.gstNumber}</span>
                    </DetailRow>
                  )}
                  {ae.billable && <DetailRow label="Billable">Yes</DetailRow>}
                </dl>
              </div>

              {ae.items && ae.items.length > 0 && (
                <div>
                  <SectionTitle>Line items</SectionTitle>
                  <div className="overflow-hidden rounded-card border border-line">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50/80 text-2xs uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold">Description</th>
                          <th className="px-3 py-2 text-left font-semibold hidden sm:table-cell">Category</th>
                          <th className="px-3 py-2 text-right font-semibold">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {ae.items.map(it => (
                          <tr key={it.id}>
                            <td className="px-3 py-2 text-ink">{it.description}</td>
                            <td className="px-3 py-2 text-muted hidden sm:table-cell">{it.category}</td>
                            <td className="px-3 py-2 text-right tabular">{formatINR(it.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {ae.policyViolations.length > 0 && (
                <div className="rounded-card border border-warning-border bg-warning-soft p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-warning-strong">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Policy violations & risk flags
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-6 text-[13px] text-warning-strong">
                    {ae.policyViolations.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <SectionTitle>Activity</SectionTitle>
                {ae.history.length === 0 ? (
                  <p className="text-sm text-muted">No activity recorded yet.</p>
                ) : (
                  <ol className="relative ml-1.5 space-y-4 border-l border-line pl-5">
                    {ae.history.map((item, i) => (
                      <li key={item.id} className="relative">
                        <span
                          className={cn(
                            'absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white',
                            i === ae.history.length - 1 ? 'bg-teal-600' : 'bg-slate-300',
                          )}
                          aria-hidden
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge status={item.status} />
                          <span className="text-xs text-muted">{new Date(item.updatedAt).toLocaleDateString()}</span>
                        </div>
                        <p className="mt-1 text-xs text-muted">by {item.updatedBy}</p>
                        {item.comment && <p className="mt-1 text-sm text-ink">“{item.comment}”</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>

            {/* Right: receipt + review */}
            <div className="space-y-6">
              <div>
                <SectionTitle>Receipt / bill</SectionTitle>
                {ae.receiptUrl ? (
                  receiptIsPdf ? (
                    <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-card border border-line bg-slate-50/60 p-6 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-danger-soft text-danger">
                        <FileText className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-ink">PDF bill document</p>
                        <p className="text-xs text-muted mt-0.5">Uploaded by the employee</p>
                      </div>
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button size="sm" icon={<Eye />} onClick={() => setViewerReceipt({ url: ae.receiptUrl!, title: ae.title })}>
                          View PDF
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Download />}
                          onClick={() => downloadFileAutomatically(ae.receiptUrl!, `${ae.title.replace(/\s+/g, '_')}_Bill`)}
                        >
                          Download PDF
                        </Button>
                      </div>
                    </div>
                  ) : receiptIsImage ? (
                    <div className="space-y-2">
                      <div className="group relative">
                        <img
                          src={ae.receiptUrl}
                          onClick={() => setViewerReceipt({ url: ae.receiptUrl!, title: ae.title })}
                          className="h-64 w-full cursor-zoom-in rounded-card border border-line bg-slate-50 object-contain"
                          alt="Receipt preview"
                          title="Click to enlarge"
                        />
                        <button
                          type="button"
                          onClick={() => setViewerReceipt({ url: ae.receiptUrl!, title: ae.title })}
                          className="absolute right-2 top-2 rounded-md border border-line bg-white/95 p-2 text-ink shadow-card transition-colors hover:bg-white hover:text-teal-700 cursor-pointer"
                          title="View full size"
                          aria-label="View receipt full size"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <Button className="flex-1" size="sm" icon={<Eye />} onClick={() => setViewerReceipt({ url: ae.receiptUrl!, title: ae.title })}>
                          View Full Size
                        </Button>
                        <Button
                          className="flex-1"
                          size="sm"
                          variant="secondary"
                          icon={<Download />}
                          onClick={() => downloadFileAutomatically(ae.receiptUrl!, `${ae.title.replace(/\s+/g, '_')}_Receipt`)}
                        >
                          Download
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-card border border-line bg-slate-50/60 p-6 text-center">
                      <FileDown className="w-6 h-6 text-muted" />
                      <span className="max-w-[240px] truncate text-sm font-medium text-ink">{ae.receiptUrl}</span>
                      <Button
                        variant="link"
                        size="sm"
                        icon={<Download />}
                        onClick={() => downloadFileAutomatically(ae.receiptUrl!, `${ae.title.replace(/\s+/g, '_')}_Document`)}
                      >
                        Download original document
                      </Button>
                    </div>
                  )
                ) : (
                  <EmptyState compact icon={<Receipt />} title="No receipt attached" className="rounded-card border border-dashed border-line" />
                )}
              </div>

              {canReview && (
                <FormField label="Reviewer comment" hint="Optional for approval. Required when returning or rejecting — you'll be asked if it's empty.">
                  {id => (
                    <Textarea
                      id={id}
                      placeholder="Add an internal comment or rejection reason…"
                      value={adminComment}
                      onChange={e => setAdminComment(e.target.value)}
                      rows={3}
                    />
                  )}
                </FormField>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Export / Print */}
      <Modal
        open={exportOpen}
        onClose={closeExport}
        dismissible={!exportBusy}
        title="Export / Print expenses"
        description="Choose a date range, then a format."
      >
        <div className="space-y-5">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <FormField label="From">
                {id => <Input id={id} type="date" value={exportFrom} max={exportTo || undefined} onChange={e => setExportFrom(e.target.value)} invalid={exportRangeInvalid} />}
              </FormField>
              <FormField label="To">
                {id => <Input id={id} type="date" value={exportTo} min={exportFrom || undefined} onChange={e => setExportTo(e.target.value)} invalid={exportRangeInvalid} />}
              </FormField>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EXPORT_PRESETS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPreset(key)}
                  className="rounded-md border border-line bg-white px-2.5 py-1 text-xs text-ink hover:bg-slate-50 hover:border-slate-300 cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
            {exportRangeInvalid && (
              <p className="text-xs text-danger" role="alert">
                "From" date must be on or before the "To" date.
              </p>
            )}
          </div>

          <div className="rounded-card border border-line bg-slate-50/60 px-4 py-3 text-sm text-muted">
            <span className="font-semibold text-ink tabular">{expensesToExport.length}</span> expense
            {expensesToExport.length === 1 ? '' : 's'} selected, total <span className="font-semibold text-ink tabular">{formatINR(exportTotal)}</span>
            {hasOtherFilters && <span className="mt-1 block text-xs">The search, status and category filters on the page are also applied.</span>}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {EXPORT_FORMATS.map(([fmt, label, Icon]) => (
              <Button
                key={fmt}
                variant="secondary"
                size="lg"
                loading={exportBusy === fmt}
                icon={<Icon />}
                disabled={expensesToExport.length === 0 || (!!exportBusy && exportBusy !== fmt)}
                onClick={() => runExport(fmt)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Full-screen receipt / PDF viewer */}
      {viewerReceipt && <ReceiptViewer url={viewerReceipt.url} title={viewerReceipt.title} onClose={() => setViewerReceipt(null)} />}
    </div>
  );
};
