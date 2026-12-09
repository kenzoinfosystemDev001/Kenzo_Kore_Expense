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
  HttpCode,
  HttpStatus,
  Ip,
  Headers,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './decorators/roles.decorator';
import { IdentityService } from '../identity/identity.service';
import { PasswordService } from './services/password.service';
import { VerificationService } from './services/verification.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { EmailService } from './services/email.service';

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly identityService: IdentityService,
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
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Ip() ip: string) {
    const cleanEmail = dto.email.trim().toLowerCase();

    // 1. Fetch User Record
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
    });

    // 2. Verify password hash using Bcrypt (same message for unknown email or wrong password)
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password credentials.');
    }

    const isMatch = await this.passwordService.comparePassword(dto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid email or password credentials.');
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
    const payload = { sub: user.id, email: user.email, role: user.role };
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

    if (!user) {
      // Do not reveal email existence to prevent user enumeration
      return {
        success: true,
        message: `If an account exists for ${cleanEmail}, a verification code has been dispatched.`,
      };
    }

    const challenge = await this.verificationService.createChallenge(cleanEmail, 'PASSWORD_RESET');
    return challenge;
  }

  @Post('reset-password')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto, @Ip() ip: string) {
    const cleanEmail = dto.email.trim().toLowerCase();

    // 1. Verify OTP
    await this.verificationService.verifyChallenge(cleanEmail, dto.otp, 'PASSWORD_RESET');

    // 2. Hash new password
    const passwordHash = await this.passwordService.hashPassword(dto.newPassword);

    // 3. Update User
    const updated = await this.prisma.user.update({
      where: { email: cleanEmail },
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
  async listUsers() {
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

  /**
   * Register a new employee (Admin/SuperAdmin endpoint)
   * Creates an immediately ACTIVE user in PostgreSQL with password and zero OTP/activation required
   */
  @Post('register')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN')
  async registerEmployee(@Body() body: any) {
    if (!body.email || !body.name) {
      throw new BadRequestException('Employee name and email address are required.');
    }

    const cleanEmail = body.email.trim().toLowerCase();
    const normalizedRole = (body.role || '').toUpperCase().includes('SUPER')
      ? 'SUPER_ADMIN'
      : (body.role || '').toUpperCase().includes('ADMIN')
      ? 'ADMIN'
      : 'EMPLOYEE';

    // Validate & hash the initial password FIRST, so a weak password never leaves half-created records
    const rawPassword = body.password && body.password.trim().length >= 4 ? body.password.trim() : 'Kenzo@2026';
    const passwordHash = await this.passwordService.hashPassword(rawPassword);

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

    // Upsert EmployeeIdentity
    const identity = await this.prisma.employeeIdentity.upsert({
      where: { primaryEmail: cleanEmail },
      update: {
        displayName: body.name,
        jobTitle: body.designation || 'Corporate Staff',
        department: defaultDept.name,
        costCenter: defaultCostCenter.name,
        status: 'ACTIVE',
      },
      create: {
        externalDirectoryId: `reg_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        primaryEmail: cleanEmail,
        displayName: body.name,
        firstName: body.name.split(' ')[0] || 'Employee',
        lastName: body.name.split(' ').slice(1).join(' ') || '',
        jobTitle: body.designation || 'Corporate Staff',
        department: defaultDept.name,
        costCenter: defaultCostCenter.name,
        status: 'ACTIVE',
        source: 'MANUAL_SYNC',
      },
    });

    const activatedAt = new Date();
    const emailVerifiedAt = new Date();

    // Create / Update user in PostgreSQL database as immediately ACTIVE
    const user = await this.prisma.user.upsert({
      where: { email: cleanEmail },
      update: {
        name: body.name,
        designation: body.designation || 'Corporate Staff',
        role: normalizedRole,
        avatar: body.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&h=150&q=80',
        employeeIdentityId: identity.id,
        passwordHash,
        status: 'ACTIVE',
        activatedAt,
        emailVerifiedAt,
      },
      create: {
        email: cleanEmail,
        name: body.name,
        designation: body.designation || 'Corporate Staff',
        role: normalizedRole,
        avatar: body.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&h=150&q=80',
        status: 'ACTIVE',
        passwordHash,
        activatedAt,
        emailVerifiedAt,
        departmentId: defaultDept.id,
        costCenterId: defaultCostCenter.id,
        employeeIdentityId: identity.id,
      },
    });

    return {
      message: `Employee ${user.name} successfully created with active credentials. They can log in directly with their email and password.`,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role === 'SUPER_ADMIN' ? 'Super Admin' : user.role === 'ADMIN' ? 'Admin' : 'Employee',
        designation: user.designation,
        status: user.status,
        joiningDate: user.joiningDate ? user.joiningDate.toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        avatar: user.avatar,
      },
    };
  }

  /**
   * Check Directory Sync and Integration Health
   */
  @Get('directory-status')
  async getDirectoryStatus() {
    return this.identityService.getDirectoryStatus();
  }

  /**
   * Check Email Delivery Subsystem Health
   */
  @Get('email-health')
  async getEmailHealth() {
    return this.emailService.checkHealth();
  }

  /**
   * Change password endpoint for logged-in user
   */
  @Put('users/:id/password')
  @UseGuards(JwtAuthGuard)
  async changePassword(@Param('id') id: string, @Body() body: { password: string }, @Req() req: any) {
    if (!body.password || body.password.length < 6) {
      throw new BadRequestException('Password must be at least 6 characters long.');
    }

    // Resolve target user: match parameter ID, or fallback to JWT user ID / email
    let user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { id: id },
          { id: req.user.id },
          { email: req.user.email },
        ],
      },
    });

    if (!user) {
      throw new NotFoundException('User not found in system database');
    }

    const isSelf = user.id === req.user.id || user.email.toLowerCase() === req.user.email?.toLowerCase();
    const isAdmin = req.user.role === 'SUPER_ADMIN' || req.user.role === 'ADMIN';

    if (!isSelf && !isAdmin) {
      throw new ForbiddenException('You are not authorized to modify another user credentials.');
    }

    const passwordHash = await this.passwordService.hashPassword(body.password);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return {
      message: 'Password updated successfully',
      userId: user.id,
    };
  }

  /**
   * Update profile/avatar for user
   */
  @Put('users/:id')
  @UseGuards(JwtAuthGuard)
  async updateUser(
    @Param('id') id: string,
    @Body() body: { name?: string; email?: string; designation?: string; avatar?: string },
    @Req() req: any,
  ) {
    // Resolve target user: match parameter ID, or fallback to JWT user ID / email
    let user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { id: id },
          { id: req.user.id },
          { email: req.user.email },
        ],
      },
    });

    if (!user) {
      throw new NotFoundException('User not found in system database');
    }

    const isSelf = user.id === req.user.id || user.email.toLowerCase() === req.user.email?.toLowerCase();
    const isAdmin = req.user.role === 'SUPER_ADMIN' || req.user.role === 'ADMIN';

    if (!isSelf && !isAdmin) {
      throw new ForbiddenException('You are not authorized to modify another user profile.');
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        ...(body.name ? { name: body.name } : {}),
        ...(body.designation ? { designation: body.designation } : {}),
        ...(body.avatar ? { avatar: body.avatar } : {}),
      },
    });

    return {
      message: 'User updated successfully',
      user: updated,
    };
  }

  /**
   * Delete employee (Admin/SuperAdmin only)
   * Cascade deletes all user claims, approvals and sessions
   */
  @Delete('users/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN')
  async deleteUser(@Param('id') id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found in system ledger');
    }

    const cleanEmail = user.email.toLowerCase().trim();

    // 1. Unlink any subordinate employees whose manager is this user
    await this.prisma.user.updateMany({
      where: { managerId: id },
      data: { managerId: null },
    });

    // 2. Fetch all expenses belonging to this employee
    const userExpenses = await this.prisma.expense.findMany({
      where: { employeeId: id },
      select: { id: true },
    });
    const expenseIds = userExpenses.map((e) => e.id);

    // 3. Delete all related expense items, approvals, reimbursements, tags and the expenses
    if (expenseIds.length > 0) {
      await this.prisma.expenseItem.deleteMany({ where: { expenseId: { in: expenseIds } } });
      await this.prisma.expenseApproval.deleteMany({ where: { expenseId: { in: expenseIds } } });
      await this.prisma.reimbursement.deleteMany({ where: { expenseId: { in: expenseIds } } });
      await this.prisma.expenseTag.deleteMany({ where: { expenseId: { in: expenseIds } } });
      await this.prisma.expense.deleteMany({ where: { id: { in: expenseIds } } });
    }

    // 4. Delete approvals where this user was the approver
    await this.prisma.expenseApproval.deleteMany({ where: { approverId: id } });

    // 5. Delete audit logs, notifications, user sessions, and challenges
    await this.prisma.auditLog.deleteMany({ where: { userId: id } });
    await this.prisma.notification.deleteMany({ where: { userId: id } });
    await this.prisma.userSession.deleteMany({ where: { userId: id } }).catch(() => null);
    await this.prisma.verificationChallenge.deleteMany({ where: { email: cleanEmail } });

    // 6. Delete the User record from PostgreSQL
    const deleted = await this.prisma.user.delete({
      where: { id },
    });

    // 7. Remove mirror EmployeeIdentity record
    await this.prisma.employeeIdentity.deleteMany({
      where: { primaryEmail: cleanEmail },
    }).catch(() => null);

    return {
      message: `Employee ${deleted.name} (${cleanEmail}) completely deleted from database.`,
    };
  }
}
