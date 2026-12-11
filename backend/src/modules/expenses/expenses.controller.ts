import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { SAFE_EMPLOYEE_FIELDS } from '../../common/safe-user';
import { validateExpenseInput } from '../../common/expense-validation';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('api/v1/expenses')
@UseGuards(JwtAuthGuard)
export class ExpensesController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get Expenses scoped strictly to user role:
   * - EMPLOYEE: sees only their own expense claims (NO ACCESS to other employees' claims)
   * - ADMIN / SUPER_ADMIN: sees all enterprise expense claims
   */
  @Get()
  async getExpenses(@Req() req: any) {
    const user = req.user;
    const isPrivileged = user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';

    return this.prisma.expense.findMany({
      where: isPrivileged ? {} : { employeeId: user.id },
      include: {
        employee: { select: SAFE_EMPLOYEE_FIELDS },
        department: { select: { name: true } },
        items: true,
        approvals: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Get Single Expense by ID with strict IDOR protection
   */
  @Get(':id')
  async getExpenseById(@Param('id') id: string, @Req() req: any) {
    const expense = await this.prisma.expense.findUnique({
      where: { id },
      include: {
        employee: { select: SAFE_EMPLOYEE_FIELDS },
        department: { select: { name: true } },
        items: true,
        approvals: true,
      },
    });

    if (!expense) {
      throw new NotFoundException('Expense claim not found');
    }

    if (expense.employeeId !== req.user.id && req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ADMIN') {
      throw new ForbiddenException('Access denied: You do not have permission to view another employee expense claim.');
    }

    return expense;
  }

  @Post()
  async createExpense(@Body() body: any, @Req() req: any) {
    const user = req.user;
    const input = validateExpenseInput(body, false);
    const status = body.isDraft ? 'DRAFT' : 'SUBMITTED';

    // Department / cost centre come from the signed-in user, falling back to the first configured ones
    const departmentId = user.departmentId || (await this.prisma.department.findFirst({ select: { id: true } }))?.id;
    const costCenterId = user.costCenterId || (await this.prisma.costCenter.findFirst({ select: { id: true } }))?.id;
    if (!departmentId || !costCenterId) {
      throw new BadRequestException('Your account has no department or cost centre. Ask an administrator to set one up.');
    }

    const referenceNumber =
      input.referenceNumber || `EXP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newExpense = await this.prisma.expense.create({
      data: {
        title: input.title!,
        employeeId: user.id,
        departmentId,
        costCenterId,
        category: input.category!,
        amount: input.amount!,
        currency: input.currency || 'INR',
        date: input.date || new Date(),
        paymentMethod: (input.paymentMethod as any) || 'UPI',
        status: status as any,
        merchant: input.merchant || 'General Merchant',
        businessPurpose: input.businessPurpose || '',
        billable: input.billable || false,
        location: input.location || '',
        receiptUrl: input.receiptUrl || '',
        taxAmount: input.taxAmount || 0,
        referenceNumber,
        items: {
          create: (input.items || []).map((item) => ({
            ...item,
            category: item.category || input.category!,
          })),
        },
      },
      include: {
        items: true,
        employee: { select: SAFE_EMPLOYEE_FIELDS },
      },
    });

    return {
      message: 'Expense created in database',
      expense: newExpense,
    };
  }

  @Put(':id')
  async updateExpense(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    const expense = await this.prisma.expense.findUnique({ where: { id } });
    if (!expense) throw new NotFoundException('Expense not found');

    // Strict Ownership & Permission Enforcement
    if (expense.employeeId !== req.user.id && req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ADMIN') {
      throw new ForbiddenException('Access denied: You are not authorized to edit another employee expense claim.');
    }

    // Claims can only be edited before review starts (or after being returned for changes),
    // so an amount can never change after an approver has acted on it.
    const EDITABLE_STATUSES = ['DRAFT', 'SUBMITTED', 'RETURNED'];
    if (!EDITABLE_STATUSES.includes(expense.status)) {
      throw new ForbiddenException('This claim is under review or already decided and can no longer be edited.');
    }

    // Status is never taken from the client: approve / return / reject go through /approvals.
    // The only transition allowed here is the owner (re)submitting a draft or returned claim.
    let nextStatus: string = expense.status;
    if (body.status !== undefined && body.status !== null && body.status !== '') {
      const requested = String(body.status).toUpperCase();
      const isOwner = expense.employeeId === req.user.id;
      if (requested === 'SUBMITTED' && isOwner && (expense.status === 'DRAFT' || expense.status === 'RETURNED')) {
        nextStatus = 'SUBMITTED';
      } else if (requested !== expense.status) {
        throw new ForbiddenException('Expense status cannot be changed here. Use the approval workflow.');
      }
    }

    const input = validateExpenseInput(body, true);
    const amount = input.amount ?? expense.amount;
    const taxAmount = input.taxAmount ?? expense.taxAmount;
    if (taxAmount > amount) {
      throw new BadRequestException('Tax amount cannot exceed the claim amount.');
    }

    // Replace line items (only when the client sends them) and update the claim in one transaction.
    // The status condition makes the write fail if the claim changed state in the meantime.
    const replaceItems = Array.isArray(input.items);
    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.expense.updateMany({
        where: { id, status: expense.status },
        data: {
          title: input.title ?? expense.title,
          category: input.category ?? expense.category,
          amount,
          taxAmount,
          currency: input.currency ?? expense.currency,
          date: input.date ?? expense.date,
          paymentMethod: (input.paymentMethod as any) ?? expense.paymentMethod,
          merchant: input.merchant || expense.merchant,
          businessPurpose: input.businessPurpose ?? expense.businessPurpose,
          billable: input.billable ?? expense.billable,
          location: input.location ?? expense.location,
          receiptUrl: input.receiptUrl ?? expense.receiptUrl,
          referenceNumber: input.referenceNumber ?? expense.referenceNumber,
          status: nextStatus as any,
        },
      });
      if (res.count === 0) {
        throw new ConflictException('This claim was changed by someone else. Refresh and try again.');
      }
      if (replaceItems) {
        await tx.expenseItem.deleteMany({ where: { expenseId: id } });
        if (input.items!.length) {
          await tx.expenseItem.createMany({
            data: input.items!.map((item) => ({
              ...item,
              expenseId: id,
              category: item.category || input.category || expense.category,
            })),
          });
        }
      }
      return tx.expense.findUnique({
        where: { id },
        include: { items: true, employee: { select: SAFE_EMPLOYEE_FIELDS } },
      });
    });

    return {
      message: 'Expense updated in database',
      expense: updated,
    };
  }

  @Delete(':id')
  async deleteExpense(@Param('id') id: string, @Req() req: any) {
    const expense = await this.prisma.expense.findUnique({ where: { id } });
    if (!expense) throw new NotFoundException('Expense not found');

    const isAdmin = req.user.role === 'SUPER_ADMIN' || req.user.role === 'ADMIN';

    // Strict Ownership & Permission Enforcement
    if (expense.employeeId !== req.user.id && !isAdmin) {
      throw new ForbiddenException('Access denied: You are not authorized to delete another employee expense claim.');
    }

    // Approved / reimbursed claims are financial records: only a Super Admin may remove them
    const isFinal = expense.status === 'APPROVED' || expense.status === 'REIMBURSED';
    if (isFinal && req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Approved or reimbursed claims can only be deleted by a Super Admin.');
    }
    // Claims in review can't be pulled out from under the approver by the employee
    if (!isAdmin && (expense.status === 'PENDING_MANAGER' || expense.status === 'PENDING_FINANCE')) {
      throw new ForbiddenException('This claim is under review and can no longer be deleted.');
    }

    // Cascade delete all child associations safely in a transaction, and keep an audit trail entry
    await this.prisma.$transaction([
      this.prisma.expenseItem.deleteMany({ where: { expenseId: id } }),
      this.prisma.expenseApproval.deleteMany({ where: { expenseId: id } }),
      this.prisma.reimbursement.deleteMany({ where: { expenseId: id } }),
      this.prisma.expenseTag.deleteMany({ where: { expenseId: id } }),
      this.prisma.expense.delete({ where: { id } }),
      this.prisma.auditLog.create({
        data: {
          userId: req.user.id,
          action: 'EXPENSE_DELETED',
          details: `Deleted claim ${expense.referenceNumber || id} "${expense.title}" (${expense.currency} ${expense.amount}, status ${expense.status}, owner ${expense.employeeId}).`,
          ipAddress: req.ip || '',
        },
      }),
    ]);

    return {
      message: `Expense claim ${id} successfully deleted from database by ${isAdmin ? 'Administrator' : 'User'}`,
    };
  }
}
