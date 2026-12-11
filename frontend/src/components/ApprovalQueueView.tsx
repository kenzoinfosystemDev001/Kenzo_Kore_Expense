import React, { useMemo, useState } from 'react';
import { useApp } from '../AppContext';
import { Expense, ExpenseStatus } from '../types';
import { downloadFileAutomatically } from '../utils/downloadHelper';
import { ReceiptViewer } from './ReceiptViewer';
import { Check, X, RotateCcw, AlertTriangle, Download, Eye, Search, Clock, Wallet, ShieldAlert, CheckCircle2, Copy } from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  StatCard,
  StatusBadge,
  Textarea,
  formatDate,
  formatINR,
  useToast,
} from './ui';

interface ActionModalState {
  isOpen: boolean;
  expense: Expense | null;
  actionType: 'Rejected' | 'Returned' | null;
  reason: string;
}

export const ApprovalQueueView: React.FC = () => {
  const { expenses, updateExpenseStatus, currentUser } = useApp();
  const toast = useToast();
  const [comments, setComments] = useState<{ [key: string]: string }>({});
  // Claim currently being approved / returned / rejected (blocks double clicks)
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewerReceipt, setViewerReceipt] = useState<{ url: string; title: string } | null>(null);
  const [search, setSearch] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'oldest' | 'newest' | 'amount'>('oldest');

  // Action Reason Modal State
  const [actionModal, setActionModal] = useState<ActionModalState>({
    isOpen: false,
    expense: null,
    actionType: null,
    reason: '',
  });

  // Your own claims are reviewed by someone else, so they aren't in your queue
  const pendingExpenses = useMemo(
    () =>
      expenses.filter(
        e =>
          e.employeeId !== currentUser.id &&
          (e.status === 'Submitted' || e.status === 'Pending Manager' || e.status === 'Pending Finance'),
      ),
    [expenses, currentUser.id],
  );

  const employeeOptions = useMemo(() => Array.from(new Set(pendingExpenses.map(e => e.employeeName))).sort(), [pendingExpenses]);
  const categoryOptions = useMemo(() => Array.from(new Set(pendingExpenses.map(e => e.category))).sort(), [pendingExpenses]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = pendingExpenses.filter(e => {
      if (employeeFilter !== 'ALL' && e.employeeName !== employeeFilter) return false;
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return [e.title, e.merchant, e.employeeName, e.description, e.referenceNumber, e.id]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q));
    });
    return list.sort((a, b) => {
      if (sortBy === 'amount') return b.amount - a.amount;
      const cmp = (a.date || '').localeCompare(b.date || '');
      return sortBy === 'oldest' ? cmp : -cmp;
    });
  }, [pendingExpenses, search, employeeFilter, categoryFilter, sortBy]);

  const totalPending = pendingExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const flaggedCount = pendingExpenses.filter(e => e.policyViolations.length > 0 || e.duplicateDetected).length;
  const filtersActive = search || employeeFilter !== 'ALL' || categoryFilter !== 'ALL';

  const handleAction = async (id: string, status: ExpenseStatus, customComment?: string) => {
    if (busyId) return;
    const comment = customComment !== undefined ? customComment : comments[id] || '';
    setBusyId(id);
    const result = await updateExpenseStatus(id, status, comment);
    setBusyId(null);

    if (!result.success) {
      toast.error('Could not update the claim', result.message);
      return;
    }

    const newStatus = result.newStatus || status;
    if (newStatus === 'Approved') {
      confetti({
        particleCount: 80,
        spread: 50,
        origin: { y: 0.7 },
      });
      toast.success('Expense fully approved');
    } else if (newStatus === 'Pending Finance') {
      toast.success('Approved, sent to finance review', 'It stays in the queue for the final approval.');
    } else if (newStatus === 'Returned') {
      toast.info('Expense returned to employee');
    } else if (newStatus === 'Rejected') {
      toast.warning('Expense rejected');
    }

    // Clear comment box
    setComments(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const handleCommentChange = (id: string, text: string) => {
    setComments(prev => ({ ...prev, [id]: text }));
  };

  const openActionModal = (expense: Expense, actionType: 'Rejected' | 'Returned') => {
    const initialReason = comments[expense.id] || '';
    setActionModal({
      isOpen: true,
      expense,
      actionType,
      reason: initialReason,
    });
  };

  const closeActionModal = () => {
    setActionModal({
      isOpen: false,
      expense: null,
      actionType: null,
      reason: '',
    });
  };

  const submitActionModal = () => {
    if (!actionModal.expense || !actionModal.actionType) return;
    const finalReason = actionModal.reason.trim() || `${actionModal.actionType} by Admin ${currentUser.name}`;
    handleAction(actionModal.expense.id, actionModal.actionType, finalReason);
    closeActionModal();
  };

  const quickTags =
    actionModal.actionType === 'Returned'
      ? ['Missing Receipt Image', 'GST Invoice Required', 'Incorrect Category', 'Policy Limit Clarification']
      : ['Policy Violation', 'Duplicate Claim Submission', 'Unapproved Vendor', 'Non-reimbursable Expense'];

  const isReturn = actionModal.actionType === 'Returned';

  return (
    <div className="space-y-6">
      <PageHeader title="Approvals" description="Review submitted claims and approve, return or reject them." />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <StatCard label="Awaiting review" value={pendingExpenses.length} icon={<Clock />} tone="warning" hint="claims in the queue" />
        <StatCard label="Pending amount" value={formatINR(totalPending)} icon={<Wallet />} tone="navy" hint="total value awaiting decision" />
        <StatCard label="Flagged" value={flaggedCount} icon={<ShieldAlert />} tone={flaggedCount ? 'danger' : 'neutral'} hint="policy or duplicate warnings" />
      </div>

      {/* Filters */}
      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_180px_180px_160px_auto] gap-2 sm:gap-3 items-center">
          <Input
            leadingIcon={<Search />}
            placeholder="Search title, merchant, employee or reference"
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label="Search pending claims"
          />
          <Select value={employeeFilter} onChange={e => setEmployeeFilter(e.target.value)} aria-label="Filter by employee">
            <option value="ALL">All employees</option>
            {employeeOptions.map(n => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
          <Select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} aria-label="Filter by category">
            <option value="ALL">All categories</option>
            {categoryOptions.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)} aria-label="Sort claims">
            <option value="oldest">Oldest first</option>
            <option value="newest">Newest first</option>
            <option value="amount">Highest amount</option>
          </Select>
          {filtersActive ? (
            <Button
              variant="ghost"
              onClick={() => {
                setSearch('');
                setEmployeeFilter('ALL');
                setCategoryFilter('ALL');
              }}
            >
              Clear
            </Button>
          ) : (
            <span className="hidden lg:block" />
          )}
        </div>
      </Card>

      {pendingExpenses.length === 0 ? (
        <Card>
          <EmptyState icon={<CheckCircle2 />} title="All caught up" description="There are no claims waiting for review. New submissions will appear here." />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState icon={<Search />} title="No claims match your filters" description="Try a different search or clear the filters." />
        </Card>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted">
            Showing {visible.length} of {pendingExpenses.length} pending claim{pendingExpenses.length === 1 ? '' : 's'}
          </p>
          {visible.map(exp => (
            <Card key={exp.id} className="overflow-hidden">
              <div className="flex flex-col lg:flex-row">
                {/* Claim details */}
                <div className="flex-1 min-w-0 p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={exp.employeeName} size={36} />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-ink truncate">{exp.employeeName}</div>
                        <div className="text-xs text-muted truncate">
                          {formatDate(exp.date)}
                          {exp.departmentName ? ` · ${exp.departmentName}` : ''}
                          {exp.referenceNumber ? ` · ${exp.referenceNumber}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-semibold text-ink tabular">{formatINR(exp.amount)}</div>
                      {exp.taxAmount > 0 && <div className="text-2xs text-muted tabular">incl. tax {formatINR(exp.taxAmount)}</div>}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-ink">{exp.title}</h3>
                    {exp.merchant && <p className="text-xs text-muted mt-0.5">{exp.merchant}</p>}
                    <p className="text-sm text-muted mt-1.5 line-clamp-2">{exp.description || exp.businessPurpose || 'No description provided.'}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={exp.status} />
                    <Badge tone="neutral">{exp.category}</Badge>
                    {exp.paymentMethod && <Badge tone="neutral">{exp.paymentMethod}</Badge>}
                    {exp.policyViolations.length > 0 && (
                      <Badge tone="warning" title={exp.policyViolations.join('\n')}>
                        <AlertTriangle className="w-3 h-3" />
                        {exp.policyViolations.length} policy violation{exp.policyViolations.length === 1 ? '' : 's'}
                      </Badge>
                    )}
                    {exp.duplicateDetected && (
                      <Badge tone="danger">
                        <Copy className="w-3 h-3" />
                        Possible duplicate
                      </Badge>
                    )}
                  </div>

                  {exp.receiptUrl ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Eye />}
                        onClick={() => setViewerReceipt({ url: exp.receiptUrl!, title: exp.title })}
                        title="View the bill full size without downloading"
                      >
                        View bill
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Download />}
                        onClick={() => downloadFileAutomatically(exp.receiptUrl!, `${exp.title.replace(/\s+/g, '_')}_Bill`)}
                        title="Download the attached bill (PDF or image)"
                      >
                        Download
                      </Button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted">No receipt attached.</p>
                  )}
                </div>

                {/* Decision panel */}
                <div className="lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-line bg-slate-50/60 p-4 sm:p-5 flex flex-col gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={`comment-${exp.id}`}>Approver note</Label>
                    <Textarea
                      id={`comment-${exp.id}`}
                      rows={2}
                      placeholder="Optional for approval"
                      value={comments[exp.id] || ''}
                      onChange={e => handleCommentChange(exp.id, e.target.value)}
                      className="text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-3 lg:grid-cols-1 gap-2 mt-auto">
                    <Button
                      icon={<Check />}
                      onClick={() => handleAction(exp.id, 'Approved')}
                      loading={busyId === exp.id}
                      disabled={!!busyId}
                      title={exp.status === 'Pending Finance' ? 'Give the final approval' : 'Approve and send to finance review'}
                    >
                      {exp.status === 'Pending Finance' ? 'Final approve' : 'Approve'}
                    </Button>
                    <Button variant="secondary" icon={<RotateCcw />} onClick={() => openActionModal(exp, 'Returned')} disabled={!!busyId} title="Return to employee for corrections">
                      Return
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<X />}
                      onClick={() => openActionModal(exp, 'Rejected')}
                      disabled={!!busyId}
                      className="text-danger hover:bg-danger-soft hover:border-danger-border"
                      title="Reject this expense"
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Reason dialog for Reject & Return */}
      <Modal
        open={actionModal.isOpen && !!actionModal.expense && !!actionModal.actionType}
        onClose={closeActionModal}
        title={isReturn ? 'Return expense' : 'Reject expense'}
        description={isReturn ? 'Tell the employee what to correct before resubmitting.' : 'Explain why this claim is being rejected.'}
        footer={
          <>
            <Button variant="secondary" onClick={closeActionModal}>
              Cancel
            </Button>
            <Button variant={isReturn ? 'primary' : 'danger'} icon={isReturn ? <RotateCcw /> : <X />} onClick={submitActionModal}>
              {isReturn ? 'Return to employee' : 'Reject expense'}
            </Button>
          </>
        }
      >
        {actionModal.expense && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-slate-50 px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-sm font-medium text-ink truncate">{actionModal.expense.title}</div>
                <div className="text-xs text-muted">Submitted by {actionModal.expense.employeeName}</div>
              </div>
              <div className="text-sm font-semibold text-ink tabular">{formatINR(actionModal.expense.amount)}</div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="action-reason">{isReturn ? 'Feedback for the employee' : 'Rejection reason'}</Label>
              <Textarea
                id="action-reason"
                rows={3}
                placeholder={
                  isReturn
                    ? 'e.g. Receipt image is blurry, please attach the GST tax invoice'
                    : 'e.g. Expense exceeds the policy limit, duplicate entry'
                }
                value={actionModal.reason}
                onChange={e => setActionModal(prev => ({ ...prev, reason: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-muted">Quick reasons</span>
              <div className="flex flex-wrap gap-1.5">
                {quickTags.map(tag => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setActionModal(prev => ({
                        ...prev,
                        reason: prev.reason ? `${prev.reason}. ${tag}` : tag,
                      }))
                    }
                    className="rounded-md border border-line bg-white px-2.5 py-1 text-xs text-ink hover:bg-slate-50 hover:border-slate-300 cursor-pointer"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Full-screen receipt / PDF viewer */}
      {viewerReceipt && <ReceiptViewer url={viewerReceipt.url} title={viewerReceipt.title} onClose={() => setViewerReceipt(null)} />}
    </div>
  );
};
