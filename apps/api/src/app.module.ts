import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.service';
import { StorageModule } from './storage/storage.service';
import { MailModule } from './mail/mail.service';
import { AuthModule } from './auth/auth.controller';
import { IdVerificationModule } from './id-verification/id-verification.controller';
import { RequestsModule } from './requests/requests.controller';
import { StaffModule } from './staff/staff.module';
import { HealthController, PublicConfigController } from './health.controller';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    PrismaModule,
    StorageModule,
    MailModule,
    AuthModule,
    IdVerificationModule,
    RequestsModule,
    StaffModule,
  ],
  controllers: [HealthController, PublicConfigController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
