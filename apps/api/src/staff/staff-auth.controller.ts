import { Body, Controller, Get, HttpCode, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import argon2 from 'argon2';
import type { Request } from 'express';
import type { Staff } from '@prisma/client';
import { staffLoginSchema, type StaffLoginInput, type StaffMe } from '@arkiva/shared';
import { ZodPipe, endSession } from '../common/http';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentStaff, StaffGuard, staffRoles } from './staff-http';

// Krahasim me një hash fiktiv kur email-i nuk ekziston, që koha e përgjigjes të mos e zbulojë
const DUMMY_HASH = argon2.hash('fjalekalim-qe-nuk-perdoret');

@Controller('staff/auth')
export class StaffAuthController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(@Body(new ZodPipe(staffLoginSchema)) body: StaffLoginInput, @Req() req: Request): Promise<StaffMe> {
    const staff = await this.prisma.staff.findUnique({ where: { email: body.email } });
    const ok = await argon2.verify(staff?.passwordHash ?? (await DUMMY_HASH), body.password);
    if (!staff || !ok || !staff.active) {
      await this.prisma.auditLog.create({
        data: { actorType: 'PUNONJES', actorId: staff?.id, action: 'STAFF_LOGIN_FAILED', entityType: 'Staff', entityId: body.email, ip: req.ip },
      });
      throw new UnauthorizedException({ message: 'Email-i ose fjalëkalimi nuk është i saktë' });
    }
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate((err) => {
        if (err) return reject(err);
        req.session.staffId = staff.id;
        req.session.save((e) => (e ? reject(e) : resolve()));
      }),
    );
    await this.prisma.auditLog.create({
      data: { actorType: 'PUNONJES', actorId: staff.id, action: 'STAFF_LOGIN', entityType: 'Staff', entityId: staff.id, ip: req.ip },
    });
    return this.toMe(staff);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request) {
    const staffId = req.session?.staffId;
    if (staffId)
      await this.prisma.auditLog.create({
        data: { actorType: 'PUNONJES', actorId: staffId, action: 'STAFF_LOGOUT', entityType: 'Staff', entityId: staffId, ip: req.ip },
      });
    await endSession(req);
  }

  @Get('me')
  @UseGuards(StaffGuard)
  me(@CurrentStaff() staff: Staff) {
    return this.toMe(staff);
  }

  private async toMe(s: Staff): Promise<StaffMe> {
    return {
      id: s.id,
      email: s.email,
      firstName: s.firstName,
      lastName: s.lastName,
      roles: staffRoles(s),
      pendingIdReviews: await this.prisma.citizen.count({ where: { idStatus: 'PER_KONTROLL_MANUAL' } }),
      unreadNotifications: await this.prisma.staffNotification.count({ where: { staffId: s.id, readAt: null } }),
    };
  }
}
