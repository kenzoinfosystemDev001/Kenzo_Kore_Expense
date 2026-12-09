import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

/**
 * Resets the database to a clean state:
 *  - wipes ALL data (expenses, users, logs, departments, ...) — the schema is left untouched
 *  - creates a single admin account
 *
 * Run with:  npx tsx prisma/seed.ts
 * It uses DATABASE_URL from backend/.env (or the environment), so check which database it points at first.
 */
const prisma = new PrismaClient();

const ADMIN_EMAIL = 'admin@kenzoinfosystems.com';
const ADMIN_PASSWORD = 'Kenzo@123';

async function main() {
  const dbHost = (process.env.DATABASE_URL || '').replace(/^.*@/, '').replace(/\?.*$/, '');
  console.log(`Wiping all data in database: ${dbHost}`);

  // 1. Delete every record, children before parents, in one transaction
  await prisma.$transaction([
    prisma.verificationChallenge.deleteMany({}),
    prisma.userSession.deleteMany({}),
    prisma.auditLog.deleteMany({}),
    prisma.notification.deleteMany({}),
    prisma.expenseApproval.deleteMany({}),
    prisma.reimbursement.deleteMany({}),
    prisma.expenseItem.deleteMany({}),
    prisma.expenseTag.deleteMany({}),
    prisma.tag.deleteMany({}),
    prisma.expense.deleteMany({}),
    prisma.user.updateMany({ data: { managerId: null } }),
    prisma.user.deleteMany({}),
    prisma.employeeIdentity.deleteMany({}),
    prisma.department.deleteMany({}),
    prisma.costCenter.deleteMany({}),
    prisma.project.deleteMany({}),
    prisma.policy.deleteMany({}),
    prisma.budget.deleteMany({}),
  ]);
  console.log('All data wiped.');

  // 2. Minimal reference data required by the User model
  const department = await prisma.department.create({
    data: { id: 'dept_eng', name: 'Engineering & Operations', code: 'ENG', budgetLimit: 500000.0 },
  });
  const costCenter = await prisma.costCenter.create({
    data: { id: 'cc_dev', name: 'Corporate Cost Center', code: 'CORP' },
  });

  // 3. The single admin account (plain email + password login, no activation)
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  const now = new Date();
  await prisma.user.create({
    data: {
      email: ADMIN_EMAIL,
      passwordHash,
      name: 'Administrator',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      designation: 'System Administrator',
      departmentId: department.id,
      costCenterId: costCenter.id,
      emailVerifiedAt: now,
      activatedAt: now,
    },
  });

  console.log(`Admin account created: ${ADMIN_EMAIL}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
