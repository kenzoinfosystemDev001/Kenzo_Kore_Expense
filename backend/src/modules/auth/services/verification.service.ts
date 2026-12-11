import { Injectable, BadRequestException, InternalServerErrorException, Logger } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import * as crypto from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { EmailService } from './email.service';
import { appConfig } from '../../../config/env';

@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);
  private readonly OTP_EXPIRY_MINUTES = 10;
  private readonly MAX_ATTEMPTS = 5;
  private readonly RESEND_COOLDOWN_SECONDS = 60;
  private readonly MAX_CODES_PER_HOUR = 5;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly emailService: EmailService,
  ) {}

  /**
   * Keyed hash (HMAC) of the code: a plain SHA-256 of a 6-digit number can be reversed instantly
   * by anyone who reads the database; without the server secret this one cannot.
   */
  private hashOtp(otp: string): string {
    return crypto.createHmac('sha256', appConfig.getJwtSecret()).update(`otp:${otp.trim()}`).digest('hex');
  }

  /**
   * Generate, store, and dispatch a secure verification challenge (OTP) for activation or password reset.
   * STRICT GUARANTEE: Never reports success unless the email is successfully dispatched via SMTP.
   */
  async createChallenge(email: string, purpose: 'ACTIVATION' | 'PASSWORD_RESET'): Promise<{ success: boolean; message: string; expiresInSeconds: number }> {
    const cleanEmail = email.trim().toLowerCase();

    // 1. Rate limiting: one code per minute and a few per hour, so nobody can flood an inbox
    const recentChallenge = await this.prisma.verificationChallenge.findFirst({
      where: {
        email: cleanEmail,
        purpose,
        createdAt: { gte: new Date(Date.now() - this.RESEND_COOLDOWN_SECONDS * 1000) }
      },
      orderBy: { createdAt: 'desc' }
    });

    if (recentChallenge) {
      throw new BadRequestException('Please wait a minute before requesting another verification code.');
    }

    const codesLastHour = await this.prisma.verificationChallenge.count({
      where: { email: cleanEmail, purpose, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
    });
    if (codesLastHour >= this.MAX_CODES_PER_HOUR) {
      throw new BadRequestException('Too many verification codes requested. Please try again in an hour.');
    }

    // 2. Invalidate previous unused challenges for this email and purpose
    await this.prisma.verificationChallenge.updateMany({
      where: {
        email: cleanEmail,
        purpose,
        usedAt: null,
      },
      data: {
        usedAt: new Date(), // Mark previous challenges as expired
      }
    });

    // 3. Generate cryptographically secure 6-digit OTP
    const rawOtp = crypto.randomInt(100000, 1000000).toString();
    const codeHash = this.hashOtp(rawOtp);
    const expiresAt = new Date(Date.now() + this.OTP_EXPIRY_MINUTES * 60 * 1000);

    const challengeRecord = await this.prisma.verificationChallenge.create({
      data: {
        email: cleanEmail,
        codeHash,
        purpose,
        attempts: 0,
        maxAttempts: this.MAX_ATTEMPTS,
        expiresAt,
      }
    });

    // Never log the code itself: anyone with log access could use it to reset the password
    this.logger.log(`[VerificationService] OTP created for email: ${cleanEmail}`);

    // 4. Dispatch Email via Active Provider (Resend HTTPS :443)
    const emailDelivered = await this.emailService.sendVerificationOtp(cleanEmail, rawOtp, purpose);

    if (!emailDelivered) {
      // Invalidate the record if transmission failed so user is not stuck with an unreachable challenge
      await this.prisma.verificationChallenge.delete({
        where: { id: challengeRecord.id },
      }).catch(() => null);

      this.logger.error(`[VerificationService] OTP dispatch failed for email: ${cleanEmail}`);
      throw new InternalServerErrorException(
        'We verified your company account, but we could not send the verification email. Please try again shortly.'
      );
    }

    this.logger.log(`[VerificationService] OTP dispatch successful for recipient: ${cleanEmail}`);

    return {
      success: true,
      message: `A 6-digit verification code has been dispatched to ${cleanEmail}. Please check your company inbox.`,
      expiresInSeconds: this.OTP_EXPIRY_MINUTES * 60,
    };
  }

  /**
   * Verify an OTP submitted by the user.
   */
  async verifyChallenge(email: string, otp: string, purpose: 'ACTIVATION' | 'PASSWORD_RESET'): Promise<{ valid: boolean; token: string }> {
    const cleanEmail = email.trim().toLowerCase();
    const submittedHash = this.hashOtp(otp);

    // Find the latest active challenge
    const challenge = await this.prisma.verificationChallenge.findFirst({
      where: {
        email: cleanEmail,
        purpose,
        usedAt: null,
      },
      orderBy: { createdAt: 'desc' }
    });

    if (!challenge) {
      throw new BadRequestException('No active verification challenge found for this email. Please request a new code.');
    }

    // Check expiration
    if (new Date() > challenge.expiresAt) {
      await this.prisma.verificationChallenge.update({
        where: { id: challenge.id },
        data: { usedAt: new Date() }
      });
      throw new BadRequestException('The verification code has expired. Please request a new code.');
    }

    // Check attempt limit
    if (challenge.attempts >= challenge.maxAttempts) {
      await this.prisma.verificationChallenge.update({
        where: { id: challenge.id },
        data: { usedAt: new Date() }
      });
      throw new BadRequestException('Maximum verification attempts exceeded. Please request a new code.');
    }

    // Verify hash (constant-time comparison)
    const a = Buffer.from(challenge.codeHash, 'hex');
    const b = Buffer.from(submittedHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      await this.prisma.verificationChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } }
      });
      const remaining = challenge.maxAttempts - (challenge.attempts + 1);
      throw new BadRequestException(`Invalid verification code. ${remaining} attempt(s) remaining.`);
    }

    // Mark challenge as successfully used
    await this.prisma.verificationChallenge.update({
      where: { id: challenge.id },
      data: { usedAt: new Date() }
    });

    // Generate signed, short-lived activation token (valid 15 minutes)
    const token = this.jwtService.sign(
      {
        sub: cleanEmail,
        purpose: `STAGE_${purpose}_VERIFIED`,
        challengeId: challenge.id,
      },
      { expiresIn: '15m' }
    );

    return {
      valid: true,
      token,
    };
  }
}
