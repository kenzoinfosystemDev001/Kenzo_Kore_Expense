import { Injectable } from '@nestjs/common';
import { InsightSnapshot } from './insights.service';

/**
 * Turns a snapshot into a finished, figure-for-figure report.
 *
 * Nothing here estimates or rounds beyond two decimals: every line is printed
 * from the snapshot, so a report and a chat answer can never disagree.
 */

export type ReportType =
  | 'executive'
  | 'spend'
  | 'approvals'
  | 'compliance'
  | 'department'
  | 'category'
  | 'trend'
  | 'personal';

export const REPORT_CATALOG: { id: ReportType; title: string; description: string; adminOnly: boolean }[] = [
  { id: 'executive', title: 'Executive summary', description: 'Headline spend, approval health and the three things to act on.', adminOnly: false },
  { id: 'spend', title: 'Spend analysis', description: 'Where the money went: category, merchant, payment method, currency.', adminOnly: false },
  { id: 'approvals', title: 'Approval performance', description: 'Queue size, ageing buckets, decision speed and the oldest claims.', adminOnly: true },
  { id: 'compliance', title: 'Policy & compliance', description: 'Limit breaches with exact overage, duplicates and missing documents.', adminOnly: false },
  { id: 'department', title: 'Department & budget', description: 'Spend per department against its budget limit, with headroom left.', adminOnly: true },
  { id: 'category', title: 'Category deep dive', description: 'Every category ranked by spend, share and average claim size.', adminOnly: false },
  { id: 'trend', title: 'Monthly trend', description: 'Month-by-month claims and approved spend with month-on-month change.', adminOnly: false },
  { id: 'personal', title: 'My claim summary', description: 'Your own claims: what is approved, pending, returned and what to fix.', adminOnly: false },
];

const inr = (n: number) =>
  `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${inr(Math.abs(n))}`;

/** "1 claim" / "4 claims" — the reports quote small counts constantly. */
const plural = (count: number, singular: string, pluralForm = `${singular}s`) =>
  `${count} ${count === 1 ? singular : pluralForm}`;

@Injectable()
export class ReportsService {
  catalogFor(role: string) {
    const privileged = role === 'SUPER_ADMIN' || role === 'ADMIN';
    return REPORT_CATALOG.filter((r) => privileged || !r.adminOnly);
  }

  build(type: ReportType, s: InsightSnapshot): { title: string; markdown: string } {
    switch (type) {
      case 'spend':
        return { title: 'Spend analysis', markdown: this.spend(s) };
      case 'approvals':
        return { title: 'Approval performance', markdown: this.approvals(s) };
      case 'compliance':
        return { title: 'Policy & compliance', markdown: this.compliance(s) };
      case 'department':
        return { title: 'Department & budget', markdown: this.department(s) };
      case 'category':
        return { title: 'Category deep dive', markdown: this.category(s) };
      case 'trend':
        return { title: 'Monthly trend', markdown: this.trend(s) };
      case 'personal':
        return { title: 'My claim summary', markdown: this.personal(s) };
      default:
        return { title: 'Executive summary', markdown: this.executive(s) };
    }
  }

  private header(s: InsightSnapshot, title: string) {
    const scope = s.scope === 'ORGANIZATION' ? 'Organisation-wide' : `${s.viewer.name}'s own claims`;
    return [
      `## ${title}`,
      '',
      `**Scope:** ${scope}  |  **Period:** ${s.period.label}  |  **Claims in scope:** ${s.totals.claimCount}  |  **Currency:** ${s.currency}`,
      '',
    ].join('\n');
  }

  // ---------------------------------------------------------------- reports

  executive(s: InsightSnapshot): string {
    const t = s.totals;
    const topCat = s.byCategory[0];
    const lines = [
      this.header(s, 'Executive summary'),
      '### Headline figures',
      '',
      '| Measure | Value |',
      '| --- | --- |',
      `| Total claimed | ${inr(t.claimedAmount)} across ${plural(t.claimCount, 'claim')} |`,
      `| Approved (incl. reimbursed) | ${inr(t.approvedAmount)} — ${plural(t.approvedCount, 'claim')} |`,
      `| Awaiting a decision | ${inr(t.pendingAmount)} — ${plural(t.pendingCount, 'claim')} |`,
      `| Rejected | ${inr(t.rejectedAmount)} — ${plural(t.rejectedCount, 'claim')} |`,
      `| Average claim | ${inr(t.averageClaim)} (median ${inr(t.medianClaim)}, largest ${inr(t.largestClaim)}) |`,
      `| Approval rate | ${t.approvalRatePct === null ? 'no decided claims yet' : `${t.approvalRatePct}% of ${t.approvedCount + t.rejectedCount} decided claims`} |`,
      `| Tax component | ${inr(t.taxAmount)} |`,
      `| Billable to clients | ${inr(t.billableAmount)} |`,
      '',
      '### This month vs last month',
      '',
      `- **${s.thisMonth.label}:** ${inr(s.thisMonth.approvedAmount)} approved from ${s.thisMonth.claimCount} claims (${inr(s.thisMonth.claimedAmount)} claimed).`,
      `- **${s.lastMonth.label}:** ${inr(s.lastMonth.approvedAmount)} approved from ${s.lastMonth.claimCount} claims.`,
      `- **Change:** ${signed(s.monthOverMonth.approvedChangeAmount)}${
        s.monthOverMonth.approvedChangePct === null ? '' : ` (${s.monthOverMonth.approvedChangePct > 0 ? '+' : ''}${s.monthOverMonth.approvedChangePct}%)`
      }.`,
      '',
    ];

    if (topCat) {
      lines.push(
        '### Where the money goes',
        '',
        `${topCat.category} is the largest category at ${inr(topCat.amount)} — ${topCat.sharePct}% of all spend across ${plural(topCat.count, 'claim')} (average ${inr(topCat.averageAmount)}).`,
        '',
        ...s.byCategory.slice(0, 5).map((c, i) => `${i + 1}. **${c.category}** — ${inr(c.amount)} (${c.sharePct}%, ${plural(c.count, 'claim')})`),
        '',
      );
    }

    lines.push('### What to act on', '', this.actionList(s));
    return lines.join('\n');
  }

  spend(s: InsightSnapshot): string {
    const t = s.totals;
    const lines = [
      this.header(s, 'Spend analysis'),
      `Total claimed **${inr(t.claimedAmount)}** across **${plural(t.claimCount, 'claim')}**. Of that, ${inr(t.approvedAmount)} is approved, ${inr(t.pendingAmount)} is still in the queue and ${inr(t.rejectedAmount)} was rejected.`,
      '',
      '### By category',
      '',
      '| Category | Amount | Share | Claims | Average |',
      '| --- | ---: | ---: | ---: | ---: |',
      ...s.byCategory.slice(0, 15).map((c) => `| ${c.category} | ${inr(c.amount)} | ${c.sharePct}% | ${c.count} | ${inr(c.averageAmount)} |`),
      '',
      '### Top merchants',
      '',
      s.topMerchants.length
        ? ['| Merchant | Amount | Claims |', '| --- | ---: | ---: |', ...s.topMerchants.map((m) => `| ${m.merchant} | ${inr(m.amount)} | ${m.count} |`)].join('\n')
        : 'No merchant data recorded yet.',
      '',
      '### Payment methods',
      '',
      '| Method | Amount | Share | Claims |',
      '| --- | ---: | ---: | ---: |',
      ...s.byPaymentMethod.map((p) => `| ${p.method} | ${inr(p.amount)} | ${p.sharePct}% | ${p.count} |`),
      '',
    ];

    if (s.byCurrency.length > 1) {
      lines.push(
        '### Currencies in use',
        '',
        'Amounts in different currencies are **not** added together anywhere in this report.',
        '',
        ...s.byCurrency.map((c) => `- **${c.currency}** — ${c.amount.toLocaleString('en-IN')} across ${c.count} claims`),
        '',
      );
    }

    if (s.topSpenders.length) {
      lines.push(
        '### Top claimants',
        '',
        '| Employee | Department | Claimed | Approved | Claims |',
        '| --- | --- | ---: | ---: | ---: |',
        ...s.topSpenders.map((p) => `| ${p.name} | ${p.department} | ${inr(p.amount)} | ${inr(p.approvedAmount)} | ${p.count} |`),
        '',
      );
    }
    return lines.join('\n');
  }

  approvals(s: InsightSnapshot): string {
    const a = s.pendingAging;
    const t = s.totals;
    const lines = [
      this.header(s, 'Approval performance'),
      `**${plural(t.pendingCount, 'claim')}** worth **${inr(t.pendingAmount)}** ${t.pendingCount === 1 ? 'is' : 'are'} waiting for a decision.`,
      a.averageAgeDays === null
        ? 'Nothing is currently queued.'
        : `They have been waiting **${a.averageAgeDays} days on average**, and the oldest has been open **${a.oldestDays} days**.`,
      a.averageDecisionDays === null
        ? ''
        : `Claims that have already been decided took **${a.averageDecisionDays} days on average** from submission to a final status.`,
      '',
      '### How long the queue has been waiting',
      '',
      '| Age | Claims | Amount |',
      '| --- | ---: | ---: |',
      ...a.buckets.map((b) => `| ${b.label} | ${b.count} | ${inr(b.amount)} |`),
      '',
    ];

    if (a.oldest.length) {
      lines.push(
        '### Oldest open claims — clear these first',
        '',
        '| Reference | Claim | Employee | Amount | Status | Waiting |',
        '| --- | --- | --- | ---: | --- | ---: |',
        ...a.oldest.map((o) => `| ${o.reference} | ${o.title} | ${o.employee} | ${inr(o.amount)} | ${o.status} | ${o.ageDays} days |`),
        '',
      );
    }

    lines.push(
      '### Decision mix',
      '',
      t.approvalRatePct === null
        ? 'No claim has been approved or rejected yet, so there is no approval rate to report.'
        : `Of ${plural(t.approvedCount + t.rejectedCount, 'decided claim')}, **${t.approvalRatePct}% were approved** and ${t.rejectionRatePct}% rejected. ${plural(t.returnedCount, 'claim was', 'claims were')} returned for changes (${inr(t.returnedAmount)}), which means the employee still has work to do before they can be decided.`,
      '',
      '### What to act on',
      '',
      this.actionList(s),
    );
    return lines.join('\n');
  }

  compliance(s: InsightSnapshot): string {
    const p = s.policy;
    const q = s.dataQuality;
    const lines = [this.header(s, 'Policy & compliance')];

    if (!p.configured) {
      lines.push(
        '### Policy limits',
        '',
        '**No spending policy is configured**, so no claim can be checked against a limit. Until limits are set in Settings, every claim passes by default — the figures below cover document quality and duplicates only.',
        '',
      );
    } else {
      lines.push(
        '### Policy limits in force',
        '',
        '| Policy | Category | Limit |',
        '| --- | --- | ---: |',
        ...p.rules.map((r) => `| ${r.name} | ${r.category} | ${inr(r.limitAmount)} |`),
        '',
        '### Breaches',
        '',
        p.violations.length
          ? `**${plural(p.violations.length, 'claim exceeds', 'claims exceed')} their category limit**, worth ${inr(p.violationAmount)} in total and **${inr(p.violationOverageAmount)} over the limits**.`
          : 'No claim exceeds its category limit.',
        '',
      );
      if (p.violations.length) {
        lines.push(
          '| Reference | Employee | Category | Claimed | Limit | Over by | Status |',
          '| --- | --- | --- | ---: | ---: | ---: | --- |',
          ...p.violations.map(
            (v) => `| ${v.reference} | ${v.employee} | ${v.category} | ${inr(v.amount)} | ${inr(v.limitAmount)} | ${inr(v.overBy)} (${v.overByPct}%) | ${v.status} |`,
          ),
          '',
        );
      }
    }

    lines.push(
      '### Possible duplicate claims',
      '',
      q.possibleDuplicates.pairs
        ? `**${plural(q.possibleDuplicates.pairs, 'claim pair')}** look${q.possibleDuplicates.pairs === 1 ? 's' : ''} like a duplicate — same employee, same merchant, same amount, filed within three days — worth **${inr(q.possibleDuplicates.amount)}** in potentially doubled spend.`
        : 'No duplicate-looking claims found.',
      '',
    );

    if (q.possibleDuplicates.samples.length) {
      lines.push(
        '| Employee | Merchant | Amount | Dates | References |',
        '| --- | --- | ---: | --- | --- |',
        ...q.possibleDuplicates.samples.map((d) => `| ${d.employee} | ${d.merchant} | ${inr(d.amount)} | ${d.dates.join(', ')} | ${d.references.join(', ')} |`),
        '',
      );
    }

    lines.push(
      '### Document quality',
      '',
      '| Issue | Claims | Amount at risk |',
      '| --- | ---: | ---: |',
      `| No receipt attached | ${q.missingReceipt.count} | ${inr(q.missingReceipt.amount)} |`,
      `| No business purpose given | ${q.missingBusinessPurpose.count} | ${inr(q.missingBusinessPurpose.amount)} |`,
      `| Tax claimed without a GST number | ${q.missingGstOnTaxed.count} | ${inr(q.missingGstOnTaxed.amount)} |`,
      `| Drafts untouched for over a week | ${q.staleDrafts.count} | ${inr(q.staleDrafts.amount)} |`,
      '',
      '### What to act on',
      '',
      this.actionList(s),
    );
    return lines.join('\n');
  }

  department(s: InsightSnapshot): string {
    const over = s.byDepartment.filter((d) => d.budgetUsedPct !== null && d.budgetUsedPct >= 100);
    const near = s.byDepartment.filter((d) => d.budgetUsedPct !== null && d.budgetUsedPct >= 80 && d.budgetUsedPct < 100);
    const lines = [
      this.header(s, 'Department & budget'),
      '| Department | Code | Claimed | Approved | Budget | Used | Headroom |',
      '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
      ...s.byDepartment.map(
        (d) =>
          `| ${d.department} | ${d.code} | ${inr(d.amount)} | ${inr(d.approvedAmount)} | ${d.budgetLimit ? inr(d.budgetLimit) : 'not set'} | ${
            d.budgetUsedPct === null ? '—' : `${d.budgetUsedPct}%`
          } | ${d.budgetLimit ? inr(d.budgetRemaining) : '—'} |`,
      ),
      '',
      '### Budget standing',
      '',
      over.length
        ? `**${over.length} department${over.length > 1 ? 's have' : ' has'} spent its full budget:** ${over
            .map((d) => `${d.department} at ${d.budgetUsedPct}% (${inr(d.approvedAmount)} approved against ${inr(d.budgetLimit)})`)
            .join('; ')}.`
        : 'No department has exceeded its budget.',
      '',
      near.length ? `**Close to the limit:** ${near.map((d) => `${d.department} at ${d.budgetUsedPct}%, ${inr(d.budgetRemaining)} left`).join('; ')}.` : '',
      '',
    ];

    if (s.projects.length) {
      lines.push(
        '### Project budgets',
        '',
        '| Project | Code | Budget | Spent | Used |',
        '| --- | --- | ---: | ---: | ---: |',
        ...s.projects.map((p) => `| ${p.name} | ${p.code} | ${inr(p.budget)} | ${inr(p.spent)} | ${p.usedPct === null ? '—' : `${p.usedPct}%`} |`),
        '',
      );
    }
    lines.push('### What to act on', '', this.actionList(s));
    return lines.join('\n');
  }

  category(s: InsightSnapshot): string {
    const total = s.totals.claimedAmount;
    const top3 = s.byCategory.slice(0, 3);
    const top3Share = Math.round(top3.reduce((sum, c) => sum + c.sharePct, 0) * 10) / 10;
    return [
      this.header(s, 'Category deep dive'),
      `${s.byCategory.length} categories account for ${inr(total)}. The top three — ${top3.map((c) => c.category).join(', ')} — make up **${top3Share}%** of all spend.`,
      '',
      '| # | Category | Amount | Share | Claims | Average claim |',
      '| ---: | --- | ---: | ---: | ---: | ---: |',
      ...s.byCategory.map((c, i) => `| ${i + 1} | ${c.category} | ${inr(c.amount)} | ${c.sharePct}% | ${c.count} | ${inr(c.averageAmount)} |`),
      '',
      '### Reading this',
      '',
      ...(s.byCategory.length
        ? [
            `- Highest total spend: **${s.byCategory[0].category}** at ${inr(s.byCategory[0].amount)}.`,
            `- Highest average claim: **${[...s.byCategory].sort((a, b) => b.averageAmount - a.averageAmount)[0].category}** at ${inr(
              [...s.byCategory].sort((a, b) => b.averageAmount - a.averageAmount)[0].averageAmount,
            )} per claim — the place where a single mistake costs the most.`,
            `- Most frequent: **${[...s.byCategory].sort((a, b) => b.count - a.count)[0].category}** with ${
              [...s.byCategory].sort((a, b) => b.count - a.count)[0].count
            } claims — the best candidate for a standing rule or a corporate card.`,
          ]
        : ['No categorised spend yet.']),
      '',
    ].join('\n');
  }

  trend(s: InsightSnapshot): string {
    const rows = s.byMonth;
    const lines = [
      this.header(s, 'Monthly trend'),
      rows.length ? '| Month | Claims | Claimed | Approved | Change vs previous |' : 'No dated claims yet.',
      rows.length ? '| --- | ---: | ---: | ---: | ---: |' : '',
    ];
    rows.forEach((m, i) => {
      const prev = i > 0 ? rows[i - 1].approvedAmount : null;
      const delta = prev === null ? '—' : `${signed(m.approvedAmount - prev)}${prev > 0 ? ` (${Math.round(((m.approvedAmount - prev) / prev) * 1000) / 10}%)` : ''}`;
      lines.push(`| ${m.label} | ${m.count} | ${inr(m.amount)} | ${inr(m.approvedAmount)} | ${delta} |`);
    });

    if (rows.length) {
      const peak = [...rows].sort((a, b) => b.amount - a.amount)[0];
      const avg = rows.reduce((sum, m) => sum + m.amount, 0) / rows.length;
      lines.push(
        '',
        '### Reading this',
        '',
        `- Busiest month: **${peak.label}** at ${inr(peak.amount)} claimed over ${plural(peak.count, 'claim')}.`,
        `- Average month across the ${rows.length} months shown: ${inr(avg)}.`,
        `- Latest month (${s.thisMonth.label}): ${inr(s.thisMonth.approvedAmount)} approved, ${signed(s.monthOverMonth.approvedChangeAmount)} against ${s.lastMonth.label}.`,
        '',
      );
    }
    return lines.join('\n');
  }

  personal(s: InsightSnapshot): string {
    const t = s.totals;
    const returnedNote = t.returnedCount
      ? `**${plural(t.returnedCount, 'of your claims was', 'of your claims were')} returned** for changes (${inr(t.returnedAmount)}). ${t.returnedCount === 1 ? 'It stays' : 'They stay'} out of the approval queue until you edit and resubmit.`
      : 'Nothing has been returned to you for changes.';
    return [
      this.header(s, 'My claim summary'),
      '| Measure | Value |',
      '| --- | --- |',
      `| Claims filed | ${t.claimCount} |`,
      `| Total claimed | ${inr(t.claimedAmount)} |`,
      `| Approved / reimbursed | ${inr(t.approvedAmount)} (${plural(t.approvedCount, 'claim')}) |`,
      `| Waiting for a decision | ${inr(t.pendingAmount)} (${plural(t.pendingCount, 'claim')}) |`,
      `| Returned to you | ${inr(t.returnedAmount)} (${plural(t.returnedCount, 'claim')}) |`,
      `| Rejected | ${inr(t.rejectedAmount)} (${plural(t.rejectedCount, 'claim')}) |`,
      `| Still in draft | ${inr(t.draftAmount)} (${plural(t.draftCount, 'claim')}) |`,
      `| Your average claim | ${inr(t.averageClaim)} |`,
      `| Your largest claim | ${inr(t.largestClaim)} |`,
      '',
      '### Status of your money',
      '',
      t.pendingCount
        ? `${inr(t.pendingAmount)} is sitting in the approval queue${
            s.pendingAging.averageAgeDays === null ? '' : `, waiting ${s.pendingAging.averageAgeDays} days on average`
          }.${s.pendingAging.averageDecisionDays === null ? '' : ` Claims like yours are usually decided in about ${s.pendingAging.averageDecisionDays} days.`}`
        : 'You have nothing waiting for approval.',
      '',
      returnedNote,
      '',
      '### What to do next',
      '',
      this.actionList(s),
    ].join('\n');
  }

  // ------------------------------------------------------------- actions

  /**
   * Ranked, concrete next steps. Each one names the figure that triggered it,
   * so nothing here is generic advice.
   */
  actionList(s: InsightSnapshot): string {
    const actions = this.actions(s);
    if (!actions.length) return 'Nothing needs attention right now — the queue is clear, no limits are breached and documents are complete.';
    return actions.map((a, i) => `${i + 1}. **${a.title}** — ${a.detail}`).join('\n');
  }

  actions(s: InsightSnapshot): { title: string; detail: string; severity: 'high' | 'medium' | 'low' }[] {
    const out: { title: string; detail: string; severity: 'high' | 'medium' | 'low' }[] = [];
    const t = s.totals;
    const q = s.dataQuality;
    const admin = s.scope === 'ORGANIZATION';

    const stale = s.pendingAging.buckets.filter((b) => b.label === '15–30 days' || b.label === 'Over 30 days');
    const staleCount = stale.reduce((n, b) => n + b.count, 0);
    const staleAmount = stale.reduce((n, b) => n + b.amount, 0);
    if (staleCount) {
      out.push({
        severity: 'high',
        title: `Clear ${plural(staleCount, 'claim')} that ${staleCount === 1 ? 'has' : 'have'} waited over two weeks`,
        detail: `${staleCount === 1 ? 'It holds' : 'They hold'} ${inr(staleAmount)}${
          s.pendingAging.oldest.length ? `; the oldest is ${s.pendingAging.oldest[0].reference} (${inr(s.pendingAging.oldest[0].amount)}, ${s.pendingAging.oldest[0].ageDays} days)` : ''
        }. ${admin ? `Open Approvals and decide ${staleCount === 1 ? 'it' : 'them'}.` : 'Chase your approver with the reference number.'}`,
      });
    }

    if (s.policy.violations.length) {
      const openBreaches = s.policy.violations.filter((v) => ['Submitted', 'Pending Manager', 'Pending Finance'].includes(v.status));
      out.push({
        severity: 'high',
        title: `${plural(s.policy.violations.length, 'claim breaks', 'claims break')} a policy limit`,
        detail: `${inr(s.policy.violationOverageAmount)} is above the limits in total${
          openBreaches.length ? `, and ${openBreaches.length} of them ${openBreaches.length === 1 ? 'is' : 'are'} still awaiting a decision` : ''
        }. Largest: ${s.policy.violations[0].reference} at ${inr(s.policy.violations[0].amount)} against a ${inr(s.policy.violations[0].limitAmount)} limit.`,
      });
    }

    if (q.possibleDuplicates.pairs) {
      out.push({
        severity: 'high',
        title: `Check ${plural(q.possibleDuplicates.pairs, 'possible duplicate claim')}`,
        detail: `Same employee, merchant and amount within three days, worth ${inr(q.possibleDuplicates.amount)}${
          q.possibleDuplicates.samples.length ? `, starting with ${q.possibleDuplicates.samples[0].merchant} (${q.possibleDuplicates.samples[0].references.join(' / ')})` : ''
        }.`,
      });
    }

    const overBudget = s.byDepartment.filter((d) => d.budgetUsedPct !== null && d.budgetUsedPct >= 90);
    if (overBudget.length && admin) {
      out.push({
        severity: overBudget.some((d) => (d.budgetUsedPct || 0) >= 100) ? 'high' : 'medium',
        title: `${overBudget.length} department${overBudget.length > 1 ? 's are' : ' is'} at or near its budget`,
        detail: overBudget
          .map((d) => `${d.department} has used ${d.budgetUsedPct}% (${inr(d.approvedAmount)} of ${inr(d.budgetLimit)}, ${inr(d.budgetRemaining)} left)`)
          .join('; ') + '.',
      });
    }

    if (q.missingReceipt.count) {
      out.push({
        severity: 'medium',
        title: `${plural(q.missingReceipt.count, 'submitted claim has', 'submitted claims have')} no receipt`,
        detail: `${inr(q.missingReceipt.amount)} is unsupported. ${admin ? 'Return them for a receipt rather than approving blind.' : 'Attach the receipts before they are reviewed.'}`,
      });
    }

    if (q.missingGstOnTaxed.count) {
      out.push({
        severity: 'medium',
        title: `${plural(q.missingGstOnTaxed.count, 'claim records', 'claims record')} tax but no GST number`,
        detail: `${inr(q.missingGstOnTaxed.amount)} of claimed spend cannot support an input-tax credit without the supplier GSTIN.`,
      });
    }

    if (t.returnedCount) {
      out.push({
        severity: 'medium',
        title: `${plural(t.returnedCount, 'returned claim is', 'returned claims are')} stuck`,
        detail: `${inr(t.returnedAmount)} is waiting on the employee to edit and resubmit — it is not in anyone's approval queue.`,
      });
    }

    if (q.staleDrafts.count) {
      out.push({
        severity: 'low',
        title: `${plural(q.staleDrafts.count, 'draft is', 'drafts are')} over a week old`,
        detail: `${inr(q.staleDrafts.amount)} has never been submitted, so it is invisible to finance and to the budget.`,
      });
    }

    if (!s.policy.configured && admin) {
      out.push({
        severity: 'medium',
        title: 'No spending policy is configured',
        detail: 'Nothing is checked against a limit today. Set per-category limits so breaches surface automatically instead of in review.',
      });
    }

    if (q.missingBusinessPurpose.count) {
      out.push({
        severity: 'low',
        title: `${plural(q.missingBusinessPurpose.count, 'claim has', 'claims have')} no business purpose`,
        detail: `${inr(q.missingBusinessPurpose.amount)} would be hard to defend in an audit.`,
      });
    }

    const order = { high: 0, medium: 1, low: 2 };
    return out.sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 6);
  }
}
