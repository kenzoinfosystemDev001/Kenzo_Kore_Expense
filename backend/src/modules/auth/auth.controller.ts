import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Delete,
  Put,
  UseGuards,
  Req,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  Logger,
  HttpCode,
  HttpStatus,
  Ip,
  Headers,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import { SAFE_USER_PROFILE_FIELDS } from '../../common/safe-user';
import { passwordVersion } from '../../common/password-version';
import { LOGIN_ID_RULE, isValidLoginId, normalizeLoginId } from '../../common/login-id';

// bcrypt hash of a random throwaway value: lets unknown emails take as long as real ones at login
const DUMMY_PASSWORD_HASH = '$2b$12$sGeNA7rXMneO6HgqfvWiPOg28CCVCn5s.FcE6MaFer5tKpUYGywE2';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './decorators/roles.decorator';
import { PasswordService } from './services/password.service';
import { VerificationService } from './services/verification.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { EmailService } from './services/email.service';

@Controller('api/v1/auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly passwordService: PasswordService,
    private readonly verificationService: VerificationService,
    private readonly emailService: EmailService,
  ) {}

  // ==========================================
  // AUTHENTICATION & LOGIN
  // ==========================================

  /**
   * Enterprise Login Handler
   */
  @Post('login')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Ip() ip: string) {
    const cleanEmail = dto.email.trim().toLowerCase();

    // 1. Fetch User Record
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
    });

    // 2. Verify password hash using Bcrypt (same message for unknown email or wrong password)
    // Always run one bcrypt comparison so response time doesn't reveal whether the email exists
    const isMatch = await this.passwordService.comparePassword(dto.password, user?.passwordHash || DUMMY_PASSWORD_HASH);
    if (!user || !user.passwordHash || !isMatch) {
      throw new UnauthorizedException('Invalid username, email or password.');
    }

    // 3. Verify account is active in the application (admin can suspend/deactivate)
    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Your access to Kenzo Kore Expense has been suspended by your administrator.');
    }

    // Update last login timestamp
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // 5. Generate signed JWT token
    const payload = { sub: user.id, email: user.email, role: user.role, pv: passwordVersion(user.passwordHash) };
    const accessToken = this.jwtService.sign(payload);

    // 6. Security Audit Log
    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'USER_LOGIN_SUCCESS',
        details: `Authenticated user session with signed JWT. Bcrypt check passed.`,
        ipAddress: ip || '127.0.0.1',
      },
    }).catch(() => null);

    return {
      message: 'Logged in successfully',
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role === 'SUPER_ADMIN' ? 'Super Admin' : user.role === 'ADMIN' ? 'Admin' : 'Employee',
        designation: user.designation,
        departmentId: user.departmentId,
        costCenterId: user.costCenterId,
        joiningDate: user.joiningDate ? user.joiningDate.toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        avatar: user.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&h=150&q=80',
      },
    };
  }

  // ==========================================
  // PASSWORD RESET / FORGOT PASSWORD
  // ==========================================

  @Post('forgot-password')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Ip() ip: string) {
    const cleanEmail = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
    });

    // Same answer, same timing, whether or not the account exists (no user enumeration).
    // The email is sent in the background; failures and rate limits are only logged.
    if (user && user.status === 'ACTIVE') {
      this.verificationService
        .createChallenge(cleanEmail, 'PASSWORD_RESET')
        .catch((err) => this.logger.warn(`Password reset code not sent for ${cleanEmail}: ${err?.message || err}`));
    }

    return {
      success: true,
      message: `If an account exists for ${cleanEmail}, a 6-digit code is on its way. It can take a minute to arrive; check spam too.`,
      expiresInSeconds: 600,
    };
  }

  @Post('reset-password')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto, @Ip() ip: string) {
    const cleanEmail = dto.email.trim().toLowerCase();

    // 1. Check the new password first, so a rejected password doesn't use up the code
    this.passwordService.validatePasswordPolicy(dto.newPassword);

    // 2. Verify OTP
    await this.verificationService.verifyChallenge(cleanEmail, dto.otp, 'PASSWORD_RESET');

    const user = await this.prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      select: { id: true },
    });
    if (!user) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    // 3. Hash and store (this also signs out every existing session)
    const passwordHash = await this.passwordService.hashPassword(dto.newPassword);
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    // 4. Audit Log
    await this.prisma.auditLog.create({
      data: {
        userId: updated.id,
        action: 'PASSWORD_RESET_COMPLETED',
        details: `User completed self-service password reset via OTP verification.`,
        ipAddress: ip || '127.0.0.1',
      },
    }).catch(() => null);

    return {
      success: true,
      message: 'Password reset successfully. You can now log in with your new credentials.',
    };
  }

  // ==========================================
  // USER PROFILE & DIRECTORY STATUS
  // ==========================================

  /**
   * Get currently authenticated user profile
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getProfile(@Req() req: any) {
    const user = req.user;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role === 'SUPER_ADMIN' ? 'Super Admin' : user.role === 'ADMIN' ? 'Admin' : 'Employee',
      designation: user.designation,
      departmentId: user.departmentId,
      costCenterId: user.costCenterId,
      joiningDate: user.joiningDate ? user.joiningDate.toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      avatar: user.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&h=150&q=80',
    };
  }

  /**
   * List all users from PostgreSQL database (protected with JWT Auth)
   */
  @Get('users')
  @UseGuards(JwtAuthGuard)
  async listUsers(@Req() req: any) {
    const isAdmin = req.user.role === 'SUPER_ADMIN' || req.user.role === 'ADMIN';
    if (!isAdmin) {
      // Employees only need names and photos (e.g. who reviewed their claim), not the full directory
      return this.prisma.user.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, role: true, designation: true, avatar: true },
      });
    }
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        designation: true,
        departmentId: true,
        costCenterId: true,
        joiningDate: true,
        avatar: true,
        status: true,
        activatedAt: true,
      },
    });
  }

  // ==========================================
  // USER ADMINISTRATION
  // Rule: you can always manage yourself; a SUPER_ADMIN can manage anyone;
  // an ADMIN can manage EMPLOYEEs only. Nobody can escalate above their own role.
  // ==========================================

  private canManage(actor: { id: string; role: string }, target: { id: string; role: string }): boolean {
    if (actor.id === target.id) return true;
    if (actor.role === 'SUPER_ADMIN') return true;
    if (actor.role === 'ADMIN') return target.role === 'EMPLOYEE';
    return false;
  }

  private toDisplayRole(role: string) {
    return role === 'SUPER_ADMIN' ? 'Super Admin' : role === 'ADMIN' ? 'Admin' : 'Employee';
  }

  /**
   * Register a new employee (Admin/SuperAdmin endpoint).
   * Creates a new ACTIVE account. It never modifies an existing account.
   */
  @Post('register')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN')
  async registerEmployee(@Body() body: any, @Req() req: any) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    // The sign-in ID can be an email address or a plain username (e.g. "sujalkumar")
    const cleanEmail = normalizeLoginId(body.email);
    if (!name || !cleanEmail) {
      throw new BadRequestException('Employee name and username or email are required.');
    }
    if (!isValidLoginId(cleanEmail)) {
      throw new BadRequestException(LOGIN_ID_RULE);
    }

    const requestedRole = String(body.role || '').toUpperCase();
    const role = requestedRole.includes('SUPER') ? 'SUPER_ADMIN' : requestedRole.includes('ADMIN') ? 'ADMIN' : 'EMPLOYEE';
    if (role !== 'EMPLOYEE' && req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a Super Admin can create Admin or Super Admin accounts.');
    }

    // Register must never overwrite an existing account (password, role or status)
    const existing = await this.prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('An account with this username or email already exists.');
    }

    // A password is required; hashPassword enforces the password policy
    if (typeof body.password !== 'string' || !body.password.trim()) {
      throw new BadRequestException('A password is required for the new account.');
    }
    const passwordHash = await this.passwordService.hashPassword(body.password.trim());

    // Resolve Department & Cost Center safely
    let defaultDept = await this.prisma.department.findFirst();
    if (!defaultDept) {
      defaultDept = await this.prisma.department.create({
        data: { id: 'dept_eng', name: 'Engineering & Operations', code: 'ENG', budgetLimit: 500000.0 },
      });
    }
    let defaultCostCenter = await this.prisma.costCenter.findFirst();
    if (!defaultCostCenter) {
      defaultCostCenter = await this.prisma.costCenter.create({
        data: { id: 'cc_dev', name: 'Corporate Cost Center', code: 'CORP' },
      });
    }

    const now = new Date();
    const user = await this.prisma.user.create({
      data: {
        email: cleanEmail,
        name,
        designation: (typeof body.designation === 'string' && body.designation.trim()) || 'Corporate Staff',
        role,
        avatar:
          (typeof body.avatar === 'string' && body.avatar.trim()) ||
          'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&h=150&q=80',
        status: 'ACTIVE',
        passwordHash,
        activatedAt: now,
        emailVerifiedAt: now,
        departmentId: defaultDept.id,
        costCenterId: defaultCostCenter.id,
      },
      select: SAFE_USER_PROFILE_FIELDS,
    });

    return {
      message: `Employee ${user.name} successfully created. They can sign in with their username or email and password.`,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: this.toDisplayRole(user.role),
        designation: user.designation,
        status: user.status,
        joiningDate: (user.joiningDate || now).toISOString().split('T')[0],
        avatar: user.avatar,
      },
    };
  }

  /**
   * Check Email Delivery Subsystem Health (admins only: reveals provider configuration)
   */
  @Get('email-health')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN')
  async getEmailHealth() {
    return this.emailService.checkHealth();
  }

  /**
   * Change a password.
   * - Your own password: requires your current password.
   * - Someone else's: only if you are allowed to manage them (see canManage).
   */
  @Put('users/:id/password')
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @Param('id') id: string,
    @Body() body: { password?: string; currentPassword?: string },
    @Req() req: any,
  ) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) {
      throw new NotFoundException('User not found');
    }
    if (!this.canManage(req.user, target)) {
      throw new ForbiddenException('You are not authorized to change this user\'s password.');
    }

    const isSelf = target.id === req.user.id;
    if (isSelf) {
      const current = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const valid = !!current && !!target.passwordHash && (await this.passwordService.comparePassword(current, target.passwordHash));
      if (!valid) {
        throw new BadRequestException('Your current password is incorrect.');
      }
    }

    if (typeof body.password !== 'string' || !body.password) {
      throw new BadRequestException('A new password is required.');
    }
    if (isSelf && body.currentPassword === body.password) {
      throw new BadRequestException('The new password must be different from your current password.');
    }
    // hashPassword enforces the password policy (length and character mix)
    const passwordHash = await this.passwordService.hashPassword(body.password);
    await this.prisma.user.update({
      where: { id: target.id },
      data: { passwordHash },
    });

    await this.prisma.auditLog
      .create({
        data: {
          userId: req.user.id,
          action: isSelf ? 'PASSWORD_CHANGED' : 'PASSWORD_RESET_BY_ADMIN',
          details: isSelf ? 'User changed their own password.' : `Password reset for user ${target.email}.`,
          ipAddress: req.ip || '',
        },
      })
      .catch(() => null);

    // The password fingerprint changed, so all older tokens for this user are now invalid.
    // When you change your own password, this session continues with a fresh token.
    return {
      message: 'Password updated successfully',
      userId: target.id,
      ...(isSelf
        ? {
            accessToken: this.jwtService.sign({
              sub: target.id,
              email: target.email,
              role: target.role,
              pv: passwordVersion(passwordHash),
            }),
          }
        : {}),
    };
  }

  /**
   * Update profile fields (name, designation, avatar) for yourself or a user you can manage.
   */
  @Put('users/:id')
  @UseGuards(JwtAuthGuard)
  async updateUser(
    @Param('id') id: string,
    @Body() body: { name?: string; email?: string; designation?: string; avatar?: string },
    @Req() req: any,
  ) {
    const target = await this.prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
    if (!target) {
      throw new NotFoundException('User not found');
    }
    if (!this.canManage(req.user, target)) {
      throw new ForbiddenException('You are not authorized to modify this user\'s profile.');
    }

    const updated = await this.prisma.user.update({
      where: { id: target.id },
      data: {
        ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
        ...(typeof body.designation === 'string' && body.designation.trim() ? { designation: body.designation.trim() } : {}),
        ...(typeof body.avatar === 'string' && body.avatar.trim() ? { avatar: body.avatar.trim() } : {}),
      },
      select: SAFE_USER_PROFILE_FIELDS,
    });

    return {
      message: 'User updated successfully',
      user: updated,
    };
  }

  /**
   * Delete employee (Admin/SuperAdmin only).
   * You cannot delete yourself, and an Admin can only delete Employees.
   */
  @Delete('users/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN')
  async deleteUser(@Param('id') id: string, @Req() req: any) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found in system ledger');
    }
    if (user.id === req.user.id) {
      throw new ForbiddenException('You cannot delete your own account.');
    }
    if (!this.canManage(req.user, user)) {
      throw new ForbiddenException('Only a Super Admin can delete Admin or Super Admin accounts.');
    }

    const cleanEmail = user.email.toLowerCase().trim();
    const userExpenses = await this.prisma.expense.findMany({
      where: { employeeId: id },
      select: { id: true },
    });
    const expenseIds = userExpenses.map((e) => e.id);

    // All-or-nothing: a failure part-way must not leave half-deleted records
    await this.prisma.$transaction([
      // Unlink any subordinate employees whose manager is this user
      this.prisma.user.updateMany({ where: { managerId: id }, data: { managerId: null } }),
      // The user's own claims and everything attached to them
      this.prisma.expenseItem.deleteMany({ where: { expenseId: { in: expenseIds } } }),
      this.prisma.expenseApproval.deleteMany({ where: { expenseId: { in: expenseIds } } }),
      this.prisma.reimbursement.deleteMany({ where: { expenseId: { in: expenseIds } } }),
      this.prisma.expenseTag.deleteMany({ where: { expenseId: { in: expenseIds } } }),
      this.prisma.expense.deleteMany({ where: { id: { in: expenseIds } } }),
      // Approvals this user made on other people's claims (required by the foreign key)
      this.prisma.expenseApproval.deleteMany({ where: { approverId: id } }),
      this.prisma.auditLog.deleteMany({ where: { userId: id } }),
      this.prisma.notification.deleteMany({ where: { userId: id } }),
      this.prisma.userSession.deleteMany({ where: { userId: id } }),
      this.prisma.verificationChallenge.deleteMany({ where: { email: cleanEmail } }),
      this.prisma.user.delete({ where: { id } }),
      // Legacy directory mirror record, if one exists
      this.prisma.employeeIdentity.deleteMany({ where: { primaryEmail: cleanEmail } }),
    ]);

    return {
      message: `Employee ${user.name} (${cleanEmail}) completely deleted from database.`,
    };
  }
}
