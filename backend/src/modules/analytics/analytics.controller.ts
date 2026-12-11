import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

const APPROVED = ['APPROVED', 'REIMBURSED'];
const PENDING = ['SUBMITTED', 'PENDING_MANAGER', 'PENDING_FINANCE'];
const round2 = (n: number | null | undefined) => Math.round((n || 0) * 100) / 100;

@Controller('api/v1/analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Role-scoped analytics overview, computed in the database (no full-table load).
   * - EMPLOYEE: their own claims; ADMIN / SUPER_ADMIN: the whole organisation.
   * Totals are grouped per currency, since amounts in different currencies can't be added.
   */
  @Get('overview')
  async getOverview(@Req() req: any) {
    const user = req.user;
    const isPrivileged = user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';
    const scope = isPrivileged ? {} : { employeeId: user.id };

    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);

    const [byStatus, byCategory, monthApproved, expenseCount, budget] = await Promise.all([
      this.prisma.expense.groupBy({ by: ['currency', 'status'], where: scope, _sum: { amount: true } }),
      this.prisma.expense.groupBy({ by: ['currency', 'category'], where: scope, _sum: { amount: true } }),
      this.prisma.expense.groupBy({
        by: ['currency'],
        where: { ...scope, status: { in: APPROVED as any }, date: { gte: monthStart } },
        _sum: { amount: true },
      }),
      this.prisma.expense.count({ where: scope }),
      isPrivileged
        ? this.prisma.department.aggregate({ _sum: { budgetLimit: true } })
        : user.departmentId
          ? this.prisma.department.aggregate({ where: { id: user.departmentId }, _sum: { budgetLimit: true } })
          : Promise.resolve({ _sum: { budgetLimit: 0 } }),
    ]);

    const currencies: Record<string, any> = {};
    const bucket = (c: string) =>
      (currencies[c] ||= {
        totalClaimed: 0,
        totalApproved: 0,
        totalPending: 0,
        approvedThisMonth: 0,
        categoryBreakdown: {} as Record<string, number>,
      });

    for (const row of byStatus) {
      const b = bucket(row.currency);
      const sum = row._sum.amount || 0;
      b.totalClaimed += sum;
      if (APPROVED.includes(row.status)) b.totalApproved += sum;
      else if (PENDING.includes(row.status)) b.totalPending += sum;
    }
    for (const row of byCategory) {
      const b = bucket(row.currency);
      b.categoryBreakdown[row.category] = round2((b.categoryBreakdown[row.category] || 0) + (row._sum.amount || 0));
    }
    for (const row of monthApproved) {
      bucket(row.currency).approvedThisMonth += row._sum.amount || 0;
    }
    for (const b of Object.values(currencies)) {
      b.totalClaimed = round2(b.totalClaimed);
      b.totalApproved = round2(b.totalApproved);
      b.totalPending = round2(b.totalPending);
      b.approvedThisMonth = round2(b.approvedThisMonth);
    }

    // Headline figures use INR (the company currency); other currencies are listed separately
    const inr = currencies.INR || bucket('INR');
    const budgetLimit = round2((budget as any)._sum.budgetLimit);

    return {
      scope: isPrivileged ? 'ORGANIZATION' : 'INDIVIDUAL',
      currency: 'INR',
      totalClaimed: inr.totalClaimed,
      totalApproved: inr.totalApproved,
      totalPending: inr.totalPending,
      monthlySpent: inr.approvedThisMonth,
      budgetLimit,
      budgetRemaining: round2(Math.max(0, budgetLimit - inr.approvedThisMonth)),
      expenseCount,
      categoryBreakdown: inr.categoryBreakdown,
      byCurrency: currencies,
      activePolicyViolations: 0,
    };
  }
}
