import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaService } from './database/prisma.service';

@Controller('api/v1')
@SkipThrottle()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  getHealth() {
    return {
      status: 'healthy',
      message: 'Kenzo Kore Expense Management System API is live',
      timestamp: new Date().toISOString(),
    };
  }

  /** Deep health check: also verifies the database answers (use this for uptime monitoring). */
  @Get('health')
  async getDeepHealth() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ status: 'unhealthy', database: 'unreachable' });
    }
    return { status: 'healthy', database: 'ok', timestamp: new Date().toISOString() };
  }
}
