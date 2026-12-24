import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

/**
 * Deterministic analytics engine for the AI assistant.
 *
 * Every figure the assistant quotes is produced here, straight from the database.
 * The language model never invents a number: it is handed this snapshot and may
 * only restate what is in it. That keeps "exact figures" literally true.
 */

export const APPROVED_STATUSES = ['APPROVED', 'REIMBURSED'];
export const PENDING_STATUSES = ['SUBMITTED', 'PENDING_MANAGER', 'PENDING_FINANCE'];
export const CLOSED_STATUSES = ['APPROVED', 'REIMBURSED', 'REJECTED', 'CANCELLED'];

const DAY_MS = 86_400_000;
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  PENDING_MANAGER: 'Pending Manager',
  PENDING_FINANCE: 'Pending Finance',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  REIMBURSED: 'Reimbursed',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
};

const PAYMENT_LABEL: Record<string, string> = {
  BANK_TRANSFER: 'Bank Transfer',
  UPI: 'UPI',
  CASH: 'Cash',
  CHEQUE: 'Cheque',
  CORPORATE_CARD: 'Corporate Card',
};

export interface SnapshotUser {
  id: string;
  name: string;
  email: string;
  role: string;
  departmentId?: string | null;
}

export interface SnapshotOptions {
  /** Inclusive lower bound on expense date (YYYY-MM-DD). */
  from?: string;
  /** Inclusive upper bound on expense date (YYYY-MM-DD). */
  to?: string;
}

/** The complete, exact picture the assistant is allowed to talk about. */
export interface InsightSnapshot {
  generatedAt: string;
  scope: 'ORGANIZATION' | 'INDIVIDUAL';
  viewer: { name: string; role: string; department: string | null };
  period: { from: string | null; to: string | null; label: string };
  currency: string;
  totals: {
    claimCount: number;
    claimedAmount: number;
    approvedAmount: number;
    approvedCount: number;
    pendingAmount: number;
    pendingCount: number;
    rejectedAmount: number;
    rejectedCount: number;
    reimbursedAmount: number;
    reimbursedCount: number;
    draftAmount: number;
    draftCount: number;
    returnedAmount: number;
    returnedCount: number;
    taxAmount: number;
    billableAmount: number;
    averageClaim: number;
    medianClaim: number;
    largestClaim: number;
    approvalRatePct: number | null;
    rejectionRatePct: number | null;
  };
  thisMonth: { label: string; approvedAmount: number; claimedAmount: number; claimCount: number };
  lastMonth: { label: string; approvedAmount: number; claimedAmount: number; claimCount: number };
  monthOverMonth: { approvedChangeAmount: number; approvedChangePct: number | null };
  byStatus: { status: string; count: number; amount: number; sharePct: number }[];
  byCategory: { category: string; count: number; amount: number; sharePct: number; averageAmount: number }[];
  byMonth: { month: string; label: string; count: number; amount: number; approvedAmount: number }[];
  byDepartment: {
    department: string;
    code: string;
    count: number;
    amount: number;
    approvedAmount: number;
    budgetLimit: number;
    budgetUsedPct: number | null;
    budgetRemaining: number;
  }[];
  byPaymentMethod: { method: string; count: number; amount: number; sharePct: number }[];
  byCurrency: { currency: string; count: number; amount: number }[];
  topMerchants: { merchant: string; count: number; amount: number }[];
  topSpenders: { name: string; department: string; count: number; amount: number; approvedAmount: number }[];
  pendingAging: {
    buckets: { label: string; count: number; amount: number }[];
    oldestDays: number | null;
    averageAgeDays: number | null;
    averageDecisionDays: number | null;
    oldest: { reference: string; title: string; employee: string; amount: number; status: string; ageDays: number }[];
  };
  policy: {
    configured: number;
    rules: { category: string; limitAmount: number; name: string }[];
    violations: {
      reference: string;
      title: string;
      employee: string;
      category: string;
      amount: number;
      limitAmount: number;
      overBy: number;
      overByPct: number;
      status: string;
      date: string;
    }[];
    violationAmount: number;
    violationOverageAmount: number;
  };
  dataQuality: {
    missingReceipt: { count: number; amount: number };
    missingBusinessPurpose: { count: number; amount: number };
    missingGstOnTaxed: { count: number; amount: number };
    staleDrafts: { count: number; amount: number };
    possibleDuplicates: {
      pairs: number;
      amount: number;
      samples: { employee: string; merchant: string; amount: number; dates: string[]; references: string[] }[];
    };
  };
  projects: { name: string; code: string; budget: number; spent: number; usedPct: number | null }[];
  reimbursements: { status: string; count: number; amount: number }[];
  headcount: { employees: number; activeClaimants: number };
}

@Injectable()
export class InsightsService {
  constructor(private readonly prisma: PrismaService) {}

  isPrivileged(user: SnapshotUser) {
    return user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';
  }

  /**
   * Builds the full snapshot in one pass. Expenses are loaded once (scoped to the
   * viewer) and every figure is derived from that same set, so no two numbers in
   * one answer can disagree with each other.
   */
  async buildSnapshot(user: SnapshotUser, options: SnapshotOptions = {}): Promise<InsightSnapshot> {
    const privileged = this.isPrivileged(user);
    const dateFilter: any = {};
    if (options.from) dateFilter.gte = new Date(`${options.from}T00:00:00.000Z`);
    if (options.to) dateFilter.lte = new Date(`${options.to}T23:59:59.999Z`);

    const where: any = privileged ? {} : { employeeId: user.id };
    if (options.from || options.to) where.date = dateFilter;

    const [expenses, departments, policies, projects, reimbursements, employeeCount, viewerDept] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        select: {
          id: true,
          referenceNumber: true,
          title: true,
          category: true,
          amount: true,
          taxAmount: true,
          currency: true,
          date: true,
          status: true,
          merchant: true,
          paymentMethod: true,
          billable: true,
          receiptUrl: true,
          businessPurpose: true,
          gstNumber: true,
          createdAt: true,
          updatedAt: true,
          employeeId: true,
          employee: { select: { name: true, department: { select: { name: true } } } },
          department: { select: { name: true, code: true } },
        },
        orderBy: { date: 'desc' },
      }),
      this.prisma.department.findMany({ select: { id: true, name: true, code: true, budgetLimit: true, spentAmount: true } }),
      this.prisma.policy.findMany({ where: { isEnabled: true }, select: { name: true, category: true, limitAmount: true } }),
      this.prisma.project.findMany({ select: { name: true, code: true, budget: true, spent: true } }),
      this.prisma.reimbursement.findMany({ select: { status: true, expense: { select: { amount: true } } } }),
      privileged ? this.prisma.user.count({ where: { status: 'ACTIVE' } }) : Promise.resolve(1),
      user.departmentId
        ? this.prisma.department.findUnique({ where: { id: user.departmentId }, select: { name: true } })
        : Promise.resolve(null),
    ]);

    const now = new Date();
    const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const thisMonthKey = monthKey(now);
    const lastMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const lastMonthKey = monthKey(lastMonthDate);

    const amountOf = (e: any) => Number(e.amount) || 0;
    const isApproved = (e: any) => APPROVED_STATUSES.includes(e.status);
    const isPending = (e: any) => PENDING_STATUSES.includes(e.status);

    const claimedAmount = expenses.reduce((s, e) => s + amountOf(e), 0);
    const approved = expenses.filter(isApproved);
    const pending = expenses.filter(isPending);
    const rejected = expenses.filter((e) => e.status === 'REJECTED');
    const reimbursed = expenses.filter((e) => e.status === 'REIMBURSED');
    const drafts = expenses.filter((e) => e.status === 'DRAFT');
    const returned = expenses.filter((e) => e.status === 'RETURNED');

    const sum = (list: any[]) => r2(list.reduce((s, e) => s + amountOf(e), 0));
    const sorted = expenses.map(amountOf).sort((a, b) => a - b);
    const median = sorted.length
      ? sorted.length % 2
        ? sorted[(sorted.length - 1) / 2]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      : 0;

    const decided = approved.length + rejected.length;

    // ---- Status breakdown -------------------------------------------------
    const statusMap = new Map<string, { count: number; amount: number }>();
    for (const e of expenses) {
      const b = statusMap.get(e.status) || { count: 0, amount: 0 };
      b.count += 1;
      b.amount += amountOf(e);
      statusMap.set(e.status, b);
    }

    // ---- Category breakdown ----------------------------------------------
    const categoryMap = new Map<string, { count: number; amount: number }>();
    for (const e of expenses) {
      const b = categoryMap.get(e.category) || { count: 0, amount: 0 };
      b.count += 1;
      b.amount += amountOf(e);
      categoryMap.set(e.category, b);
    }

    // ---- Monthly trend (last 12 calendar months present in the data) ------
    const monthMap = new Map<string, { count: number; amount: number; approvedAmount: number }>();
    for (const e of expenses) {
      const key = monthKey(new Date(e.date));
      const b = monthMap.get(key) || { count: 0, amount: 0, approvedAmount: 0 };
      b.count += 1;
      b.amount += amountOf(e);
      if (isApproved(e)) b.approvedAmount += amountOf(e);
      monthMap.set(key, b);
    }
    const byMonth = [...monthMap.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .slice(-12)
      .map(([month, v]) => ({
        month,
        label: monthLabel(month),
        count: v.count,
        amount: r2(v.amount),
        approvedAmount: r2(v.approvedAmount),
      }));

    const thisMonthBucket = monthMap.get(thisMonthKey) || { count: 0, amount: 0, approvedAmount: 0 };
    const lastMonthBucket = monthMap.get(lastMonthKey) || { count: 0, amount: 0, approvedAmount: 0 };
    const momChange = thisMonthBucket.approvedAmount - lastMonthBucket.approvedAmount;

    // ---- Department breakdown --------------------------------------------
    const deptMap = new Map<string, { count: number; amount: number; approvedAmount: number; code: string }>();
    for (const e of expenses) {
      const name = e.department?.name || 'Unassigned';
      const b = deptMap.get(name) || { count: 0, amount: 0, approvedAmount: 0, code: e.department?.code || '—' };
      b.count += 1;
      b.amount += amountOf(e);
      if (isApproved(e)) b.approvedAmount += amountOf(e);
      deptMap.set(name, b);
    }
    const budgetByName = new Map(departments.map((d) => [d.name, Number(d.budgetLimit) || 0]));
    const byDepartment = [...deptMap.entries()]
      .map(([department, v]) => {
        const budgetLimit = r2(budgetByName.get(department) || 0);
        return {
          department,
          code: v.code,
          count: v.count,
          amount: r2(v.amount),
          approvedAmount: r2(v.approvedAmount),
          budgetLimit,
          budgetUsedPct: budgetLimit > 0 ? Math.round((v.approvedAmount / budgetLimit) * 1000) / 10 : null,
          budgetRemaining: r2(Math.max(0, budgetLimit - v.approvedAmount)),
        };
      })
      .sort((a, b) => b.amount - a.amount);

    // ---- Payment method / currency / merchants ---------------------------
    const payMap = new Map<string, { count: number; amount: number }>();
    for (const e of expenses) {
      const label = PAYMENT_LABEL[e.paymentMethod] || e.paymentMethod;
      const b = payMap.get(label) || { count: 0, amount: 0 };
      b.count += 1;
      b.amount += amountOf(e);
      payMap.set(label, b);
    }

    const currencyMap = new Map<string, { count: number; amount: number }>();
    for (const e of expenses) {
      const b = currencyMap.get(e.currency) || { count: 0, amount: 0 };
      b.count += 1;
      b.amount += amountOf(e);
      currencyMap.set(e.currency, b);
    }

    const merchantMap = new Map<string, { count: number; amount: number }>();
    for (const e of expenses) {
      const name = (e.merchant || 'Unknown').trim() || 'Unknown';
      const b = merchantMap.get(name) || { count: 0, amount: 0 };
      b.count += 1;
      b.amount += amountOf(e);
      merchantMap.set(name, b);
    }

    // ---- Spenders (only meaningful for an org-wide view) ------------------
    const spenderMap = new Map<string, { name: string; department: string; count: number; amount: number; approvedAmount: number }>();
    for (const e of expenses) {
      const key = e.employeeId;
      const b =
        spenderMap.get(key) ||
        { name: e.employee?.name || 'Unknown', department: e.employee?.department?.name || '—', count: 0, amount: 0, approvedAmount: 0 };
      b.count += 1;
      b.amount += amountOf(e);
      if (isApproved(e)) b.approvedAmount += amountOf(e);
      spenderMap.set(key, b);
    }

    // ---- Pending aging ----------------------------------------------------
    const ageDays = (e: any) => Math.floor((now.getTime() - new Date(e.createdAt).getTime()) / DAY_MS);
    const buckets = [
      { label: '0–3 days', min: 0, max: 3 },
      { label: '4–7 days', min: 4, max: 7 },
      { label: '8–14 days', min: 8, max: 14 },
      { label: '15–30 days', min: 15, max: 30 },
      { label: 'Over 30 days', min: 31, max: Infinity },
    ].map((b) => {
      const items = pending.filter((e) => {
        const a = ageDays(e);
        return a >= b.min && a <= b.max;
      });
      return { label: b.label, count: items.length, amount: sum(items) };
    });

    const pendingAges = pending.map(ageDays);
    const decidedItems = expenses.filter((e) => CLOSED_STATUSES.includes(e.status));
    const decisionDays = decidedItems.map((e) =>
      Math.max(0, Math.round((new Date(e.updatedAt).getTime() - new Date(e.createdAt).getTime()) / DAY_MS)),
    );

    const oldestPending = [...pending]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .slice(0, 8)
      .map((e) => ({
        reference: e.referenceNumber || e.id.slice(0, 8),
        title: e.title,
        employee: e.employee?.name || '—',
        amount: r2(amountOf(e)),
        status: STATUS_LABEL[e.status] || e.status,
        ageDays: ageDays(e),
      }));

    // ---- Policy violations (exact overage per claim) ----------------------
    const limitByCategory = new Map(policies.map((p) => [p.category.toLowerCase(), p]));
    const violations = expenses
      .filter((e) => {
        const rule = limitByCategory.get((e.category || '').toLowerCase());
        return rule && amountOf(e) > Number(rule.limitAmount);
      })
      .map((e) => {
        const rule = limitByCategory.get((e.category || '').toLowerCase())!;
        const limitAmount = Number(rule.limitAmount);
        const overBy = amountOf(e) - limitAmount;
        return {
          reference: e.referenceNumber || e.id.slice(0, 8),
          title: e.title,
          employee: e.employee?.name || '—',
          category: e.category,
          amount: r2(amountOf(e)),
          limitAmount: r2(limitAmount),
          overBy: r2(overBy),
          overByPct: limitAmount > 0 ? Math.round((overBy / limitAmount) * 1000) / 10 : 0,
          status: STATUS_LABEL[e.status] || e.status,
          date: new Date(e.date).toISOString().slice(0, 10),
        };
      })
      .sort((a, b) => b.overBy - a.overBy);

    // ---- Data quality -----------------------------------------------------
    const missingReceipt = expenses.filter((e) => !e.receiptUrl && e.status !== 'DRAFT');
    const missingPurpose = expenses.filter((e) => !((e.businessPurpose || '').trim()) && e.status !== 'DRAFT');
    const missingGst = expenses.filter((e) => Number(e.taxAmount) > 0 && !((e.gstNumber || '').trim()));
    const staleDrafts = drafts.filter((e) => ageDays(e) > 7);

    // Same person, same merchant, same amount, dates within 3 days of each other
    const dupGroups = new Map<string, any[]>();
    for (const e of expenses) {
      if (e.status === 'CANCELLED' || e.status === 'REJECTED') continue;
      const key = `${e.employeeId}|${(e.merchant || '').trim().toLowerCase()}|${amountOf(e).toFixed(2)}`;
      dupGroups.set(key, [...(dupGroups.get(key) || []), e]);
    }
    let duplicatePairs = 0;
    let duplicateAmount = 0;
    const duplicateSamples: InsightSnapshot['dataQuality']['possibleDuplicates']['samples'] = [];
    for (const group of dupGroups.values()) {
      if (group.length < 2) continue;
      const ordered = [...group].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      const near: any[] = [];
      for (let i = 1; i < ordered.length; i += 1) {
        const gap = Math.abs(new Date(ordered[i].date).getTime() - new Date(ordered[i - 1].date).getTime()) / DAY_MS;
        if (gap <= 3) {
          duplicatePairs += 1;
          duplicateAmount += amountOf(ordered[i]);
          if (!near.length) near.push(ordered[i - 1]);
          near.push(ordered[i]);
        }
      }
      if (near.length && duplicateSamples.length < 5) {
        duplicateSamples.push({
          employee: near[0].employee?.name || '—',
          merchant: near[0].merchant || 'Unknown',
          amount: r2(amountOf(near[0])),
          dates: near.map((e) => new Date(e.date).toISOString().slice(0, 10)),
          references: near.map((e) => e.referenceNumber || e.id.slice(0, 8)),
        });
      }
    }

    // ---- Reimbursement pipeline ------------------------------------------
    const reimbMap = new Map<string, { count: number; amount: number }>();
    for (const r of reimbursements) {
      const b = reimbMap.get(r.status) || { count: 0, amount: 0 };
      b.count += 1;
      b.amount += Number(r.expense?.amount) || 0;
      reimbMap.set(r.status, b);
    }

    const periodLabel =
      options.from && options.to
        ? `${options.from} to ${options.to}`
        : options.from
          ? `since ${options.from}`
          : options.to
            ? `up to ${options.to}`
            : 'All time (every claim on record)';

    return {
      generatedAt: now.toISOString(),
      scope: privileged ? 'ORGANIZATION' : 'INDIVIDUAL',
      viewer: { name: user.name, role: user.role, department: viewerDept?.name || null },
      period: { from: options.from || null, to: options.to || null, label: periodLabel },
      currency: 'INR',
      totals: {
        claimCount: expenses.length,
        claimedAmount: r2(claimedAmount),
        approvedAmount: sum(approved),
        approvedCount: approved.length,
        pendingAmount: sum(pending),
        pendingCount: pending.length,
        rejectedAmount: sum(rejected),
        rejectedCount: rejected.length,
        reimbursedAmount: sum(reimbursed),
        reimbursedCount: reimbursed.length,
        draftAmount: sum(drafts),
        draftCount: drafts.length,
        returnedAmount: sum(returned),
        returnedCount: returned.length,
        taxAmount: r2(expenses.reduce((s, e) => s + (Number(e.taxAmount) || 0), 0)),
        billableAmount: sum(expenses.filter((e) => e.billable)),
        averageClaim: expenses.length ? r2(claimedAmount / expenses.length) : 0,
        medianClaim: r2(median),
        largestClaim: r2(sorted.length ? sorted[sorted.length - 1] : 0),
        approvalRatePct: decided ? Math.round((approved.length / decided) * 1000) / 10 : null,
        rejectionRatePct: decided ? Math.round((rejected.length / decided) * 1000) / 10 : null,
      },
      thisMonth: {
        label: monthLabel(thisMonthKey),
        approvedAmount: r2(thisMonthBucket.approvedAmount),
        claimedAmount: r2(thisMonthBucket.amount),
        claimCount: thisMonthBucket.count,
      },
      lastMonth: {
        label: monthLabel(lastMonthKey),
        approvedAmount: r2(lastMonthBucket.approvedAmount),
        claimedAmount: r2(lastMonthBucket.amount),
        claimCount: lastMonthBucket.count,
      },
      monthOverMonth: {
        approvedChangeAmount: r2(momChange),
        approvedChangePct:
          lastMonthBucket.approvedAmount > 0 ? Math.round((momChange / lastMonthBucket.approvedAmount) * 1000) / 10 : null,
      },
      byStatus: [...statusMap.entries()]
        .map(([status, v]) => ({
          status: STATUS_LABEL[status] || status,
          count: v.count,
          amount: r2(v.amount),
          sharePct: pct(v.amount, claimedAmount),
        }))
        .sort((a, b) => b.amount - a.amount),
      byCategory: [...categoryMap.entries()]
        .map(([category, v]) => ({
          category,
          count: v.count,
          amount: r2(v.amount),
          sharePct: pct(v.amount, claimedAmount),
          averageAmount: r2(v.amount / v.count),
        }))
        .sort((a, b) => b.amount - a.amount),
      byMonth,
      byDepartment,
      byPaymentMethod: [...payMap.entries()]
        .map(([method, v]) => ({ method, count: v.count, amount: r2(v.amount), sharePct: pct(v.amount, claimedAmount) }))
        .sort((a, b) => b.amount - a.amount),
      byCurrency: [...currencyMap.entries()]
        .map(([currency, v]) => ({ currency, count: v.count, amount: r2(v.amount) }))
        .sort((a, b) => b.amount - a.amount),
      topMerchants: [...merchantMap.entries()]
        .map(([merchant, v]) => ({ merchant, count: v.count, amount: r2(v.amount) }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 10),
      topSpenders: privileged
        ? [...spenderMap.values()]
            .map((v) => ({ ...v, amount: r2(v.amount), approvedAmount: r2(v.approvedAmount) }))
            .sort((a, b) => b.amount - a.amount)
            .slice(0, 10)
        : [],
      pendingAging: {
        buckets,
        oldestDays: pendingAges.length ? Math.max(...pendingAges) : null,
        averageAgeDays: pendingAges.length ? Math.round((pendingAges.reduce((s, a) => s + a, 0) / pendingAges.length) * 10) / 10 : null,
        averageDecisionDays: decisionDays.length
          ? Math.round((decisionDays.reduce((s, a) => s + a, 0) / decisionDays.length) * 10) / 10
          : null,
        oldest: oldestPending,
      },
      policy: {
        configured: policies.length,
        rules: policies.map((p) => ({ category: p.category, limitAmount: r2(Number(p.limitAmount)), name: p.name })),
        violations: violations.slice(0, 20),
        violationAmount: r2(violations.reduce((s, v) => s + v.amount, 0)),
        violationOverageAmount: r2(violations.reduce((s, v) => s + v.overBy, 0)),
      },
      dataQuality: {
        missingReceipt: { count: missingReceipt.length, amount: sum(missingReceipt) },
        missingBusinessPurpose: { count: missingPurpose.length, amount: sum(missingPurpose) },
        missingGstOnTaxed: { count: missingGst.length, amount: sum(missingGst) },
        staleDrafts: { count: staleDrafts.length, amount: sum(staleDrafts) },
        possibleDuplicates: { pairs: duplicatePairs, amount: r2(duplicateAmount), samples: duplicateSamples },
      },
      projects: projects.map((p) => ({
        name: p.name,
        code: p.code,
        budget: r2(Number(p.budget)),
        spent: r2(Number(p.spent)),
        usedPct: Number(p.budget) > 0 ? Math.round((Number(p.spent) / Number(p.budget)) * 1000) / 10 : null,
      })),
      reimbursements: [...reimbMap.entries()].map(([status, v]) => ({ status, count: v.count, amount: r2(v.amount) })),
      headcount: { employees: employeeCount, activeClaimants: spenderMap.size },
    };
  }
}

export function monthLabel(key: string): string {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [y, m] = key.split('-').map(Number);
  return y && m ? `${MONTHS[m - 1]} ${y}` : key;
}
