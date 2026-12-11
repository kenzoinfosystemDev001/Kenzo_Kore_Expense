import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Req,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { SAFE_EMPLOYEE_FIELDS } from '../../common/safe-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

/**
 * Approval workflow (two stages):
 *   SUBMITTED / PENDING_MANAGER --approve--> PENDING_FINANCE --approve--> APPROVED
 *   any open stage --return--> RETURNED (employee can edit and resubmit)
 *   any open stage --reject--> REJECTED (final)
 * Nothing else can be approved, returned or rejected.
 */
const OPEN_STATUSES = ['SUBMITTED', 'PENDING_MANAGER', 'PENDING_FINANCE'] as const;
const NEXT_ON_APPROVE: Record<string, 'PENDING_FINANCE' | 'APPROVED'> = {
  SUBMITTED: 'PENDING_FINANCE',
  PENDING_MANAGER: 'PENDING_FINANCE',
  PENDING_FINANCE: 'APPROVED',
};

type Decision = 'APPROVE' | 'RETURN' | 'REJECT';

@Controller('api/v1/approvals')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'ADMIN')
export class ApprovalsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('queue')
  async getApprovalQueue(@Req() req: any) {
    const queue = await this.prisma.expense.findMany({
      where: {
        status: { in: [...OPEN_STATUSES] },
        // You can't act on your own claims, so they don't belong in your queue
        employeeId: { not: req.user.id },
      },
      include: {
        items: true,
        employee: { select: SAFE_EMPLOYEE_FIELDS },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      pendingCount: queue.length,
      queue,
    };
  }

  @Post(':id/approve')
  approveExpense(@Param('id') id: string, @Body() body: { comment?: string }, @Req() req: any) {
    return this.decide(id, 'APPROVE', body?.comment, req);
  }

  @Post(':id/return')
  returnExpense(@Param('id') id: string, @Body() body: { comment?: string }, @Req() req: any) {
    return this.decide(id, 'RETURN', body?.comment, req);
  }

  @Post(':id/reject')
  rejectExpense(@Param('id') id: string, @Body() body: { comment?: string }, @Req() req: any) {
    return this.decide(id, 'REJECT', body?.comment, req);
  }

  private async decide(id: string, decision: Decision, rawComment: string | undefined, req: any) {
    const comment = typeof rawComment === 'string' ? rawComment.trim().slice(0, 1000) : '';
    if (rawComment !== undefined && typeof rawComment !== 'string') {
      throw new BadRequestException('Comment must be text.');
    }

    const expense = await this.prisma.expense.findUnique({ where: { id } });
    if (!expense) throw new NotFoundException('Expense claim not found');

    // Segregation of duties: nobody acts on their own claim
    if (expense.employeeId === req.user.id) {
      throw new ForbiddenException('Segregation of duties violation: you cannot review your own expense claim.');
    }

    if (!(OPEN_STATUSES as readonly string[]).includes(expense.status)) {
      throw new ConflictException(
        `This claim is ${expense.status.replace('_', ' ').toLowerCase()} and can no longer be ${
          decision === 'APPROVE' ? 'approved' : decision === 'RETURN' ? 'returned' : 'rejected'
        }.`,
      );
    }

    const nextStatus =
      decision === 'APPROVE' ? NEXT_ON_APPROVE[expense.status] : decision === 'RETURN' ? 'RETURNED' : 'REJECTED';
    const defaultComment =
      decision === 'APPROVE'
        ? nextStatus === 'APPROVED'
          ? 'Final approval'
          : 'Approved, sent to finance review'
        : decision === 'RETURN'
          ? 'Returned for revision'
          : 'Rejected';

    const result = await this.prisma.$transaction(async (tx) => {
      // Only succeeds if nobody else changed the claim since we read it (double clicks, two admins)
      const res = await tx.expense.updateMany({
        where: { id, status: expense.status },
        data: { status: nextStatus as any },
      });
      if (res.count === 0) {
        throw new ConflictException('This claim was just updated by someone else. Refresh to see its current status.');
      }
      const approval = await tx.expenseApproval.create({
        data: {
          expenseId: id,
          approverId: req.user.id,
          status: nextStatus as any,
          comment: comment || defaultComment,
        },
      });
      const updated = await tx.expense.findUnique({ where: { id } });
      return { updated, approval };
    });

    return {
      message:
        nextStatus === 'PENDING_FINANCE'
          ? 'Claim approved and sent to finance review.'
          : nextStatus === 'APPROVED'
            ? 'Claim fully approved.'
            : nextStatus === 'RETURNED'
              ? 'Claim returned to the employee for changes.'
              : 'Claim rejected.',
      status: nextStatus,
      expense: result.updated,
      approval: result.approval,
    };
  }
}
