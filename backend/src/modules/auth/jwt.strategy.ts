import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../database/prisma.service';
import { appConfig } from '../../config/env';
import { passwordVersion } from '../../common/password-version';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  pv?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: appConfig.getJwtSecret(),
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('User session invalid, suspended, or revoked.');
    }
    // Tokens issued before the last password change are no longer valid
    if (payload.pv !== passwordVersion(user.passwordHash)) {
      throw new UnauthorizedException('Your session has ended because the password was changed. Please sign in again.');
    }
    return user;
  }
}
