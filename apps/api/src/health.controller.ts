import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { PublicConfig } from '@arkiva/shared';
import { PrismaService } from './prisma/prisma.service';
import { env } from './common/env';

/** Për deploy-in dhe monitorimin: API-ja punon dhe arrin databazën */
@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException('Databaza nuk përgjigjet');
    }
  }
}

/** Konfigurimi që portali duhet ta dijë para hyrjes (p.sh. hapat e regjistrimit) */
@Controller('config')
@SkipThrottle()
export class PublicConfigController {
  @Get()
  get(): PublicConfig {
    return { idCheckRequired: env.CITIZEN_ID_CHECK === 'on' };
  }
}
