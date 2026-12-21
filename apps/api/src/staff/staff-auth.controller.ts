import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import argon2 from 'argon2';
import type { Request } from 'express';
import type { Staff } from '@prisma/client';
import {
  EMAIL_CODE_LENGTH,
  EMAIL_CODE_RESEND_SECONDS,
  STAFF_CODE_MAX_ATTEMPTS,
  STAFF_CODE_MAX_SENDS,
  STAFF_CODE_TTL_MINUTES,
  changePasswordSchema,
  staffLoginSchema,
  verifyEmailSchema,
  type ChangePasswordInput,
  type StaffLoginChallenge,
  type StaffLoginInput,
  type StaffLoginResult,
  type StaffMe,
  type VerifyEmailInput,
} from '@arkiva/shared';
import { env } from '../common/env';
import { MailService } from '../mail/mail.service';
import { fieldError } from '../common/http';
import { ZodPipe, endSession } from '../common/http';
import { PrismaService } from '../prisma/prisma.service';
import { AllowPendingPassword, CurrentStaff, StaffGuard, staffRoles } from './staff-http';

// Krahasim me një hash fiktiv kur email-i nuk ekziston, që koha e përgjigjes të mos e zbulojë
const DUMMY_HASH = argon2.hash('fjalekalim-qe-nuk-perdoret');

@Controller('staff/auth')
export class StaffAuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  /**
   * Hapi i parë: email + fjalëkalim. Me 2FA aktiv (parazgjedhja), sesioni nuk hapet ende:
   * punonjësit i dërgohet një kod me email dhe hyrja përfundon te /staff/auth/verify.
   */
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(
    @Body(new ZodPipe(staffLoginSchema)) body: StaffLoginInput,
    @Req() req: Request,
  ): Promise<StaffLoginResult> {
    const staff = await this.prisma.staff.findUnique({ where: { email: body.email } });
    const ok = await argon2.verify(staff?.passwordHash ?? (await DUMMY_HASH), body.password);
    if (!staff || !ok || !staff.active) {
      await this.prisma.auditLog.create({
        data: {
          actorType: 'PUNONJES',
          actorId: staff?.id,
          action: 'STAFF_LOGIN_FAILED',
          entityType: 'Staff',
          entityId: body.email,
          ip: req.ip,
        },
      });
      throw new UnauthorizedException({ message: 'Email-i ose fjalëkalimi nuk është i saktë' });
    }
    if (env.STAFF_2FA === 'off') return this.openSession(staff, req);

    // Sesion i ri, pa staffId: vetëm hyrja në pritje të kodit
    await regenerate(req);
    return this.sendCode(staff, req, 1);
  }

  /** Hapi i dytë: kodi nga email-i */
  @Post('verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verify(@Body(new ZodPipe(verifyEmailSchema)) body: VerifyEmailInput, @Req() req: Request): Promise<StaffMe> {
    const pending = req.session.staffPending;
    if (!pending || pending.expires < Date.now()) {
      delete req.session.staffPending;
      throw new UnauthorizedException({
        message: 'Kodi ka skaduar. Hyni përsëri me email dhe fjalëkalim.',
        code: 'LOGIN_EXPIRED',
      });
    }
    if (!safeEqual(pending.codeHash, hashCode(body.code))) {
      pending.attempts += 1;
      await this.prisma.auditLog.create({
        data: {
          actorType: 'PUNONJES',
          actorId: pending.id,
          action: 'STAFF_2FA_FAILED',
          entityType: 'Staff',
          entityId: pending.id,
          ip: req.ip,
        },
      });
      if (pending.attempts >= STAFF_CODE_MAX_ATTEMPTS) {
        delete req.session.staffPending;
        throw new UnauthorizedException({
          message: 'Kodi u shkrua gabim disa herë. Hyni përsëri me email dhe fjalëkalim.',
          code: 'LOGIN_EXPIRED',
        });
      }
      const left = STAFF_CODE_MAX_ATTEMPTS - pending.attempts;
      throw fieldError(
        'code',
        `Kodi nuk është i saktë. ${left === 1 ? 'Ju mbetet 1 provë.' : `Ju mbeten ${left} prova.`}`,
      );
    }
    const staff = await this.prisma.staff.findUnique({ where: { id: pending.id } });
    if (!staff?.active) {
      delete req.session.staffPending;
      throw new UnauthorizedException({ message: 'Llogaria nuk është aktive.', code: 'LOGIN_EXPIRED' });
    }
    return this.openSession(staff, req);
  }

  @Post('resend')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async resend(@Req() req: Request): Promise<StaffLoginChallenge> {
    const pending = req.session.staffPending;
    const staff =
      pending && pending.expires > Date.now()
        ? await this.prisma.staff.findUnique({ where: { id: pending.id } })
        : null;
    if (!pending || !staff?.active) {
      delete req.session.staffPending;
      throw new UnauthorizedException({
        message: 'Kodi ka skaduar. Hyni përsëri me email dhe fjalëkalim.',
        code: 'LOGIN_EXPIRED',
      });
    }
    if (Date.now() < pending.sentAt + EMAIL_CODE_RESEND_SECONDS * 1000)
      throw new HttpException(
        { message: 'Prisni pak para se të kërkoni një kod të ri.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    if (pending.sends >= STAFF_CODE_MAX_SENDS)
      throw new HttpException(
        { message: 'U dërguan shumë kode. Hyni përsëri pas pak minutash.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    return this.sendCode(staff, req, pending.sends + 1);
  }

  private async sendCode(staff: Staff, req: Request, sends: number): Promise<StaffLoginChallenge> {
    const code = randomInt(0, 10 ** EMAIL_CODE_LENGTH)
      .toString()
      .padStart(EMAIL_CODE_LENGTH, '0');
    const now = Date.now();
    try {
      await this.mail.sendStaffLoginCode(staff.email, staff.firstName, code, STAFF_CODE_TTL_MINUTES);
    } catch {
      throw new ServiceUnavailableException({ message: 'Kodi nuk u dërgua dot me email. Provoni përsëri pas pak.' });
    }
    req.session.staffPending = {
      id: staff.id,
      codeHash: hashCode(code),
      expires: now + STAFF_CODE_TTL_MINUTES * 60_000,
      attempts: 0,
      sends,
      sentAt: now,
    };
    await new Promise<void>((resolve, reject) => req.session.save((e) => (e ? reject(e) : resolve())));
    await this.prisma.auditLog.create({
      data: {
        actorType: 'PUNONJES',
        actorId: staff.id,
        action: 'STAFF_2FA_SENT',
        entityType: 'Staff',
        entityId: staff.id,
        ip: req.ip,
      },
    });
    return {
      twoFactor: true,
      sentTo: maskEmail(staff.email),
      resendAvailableAt: new Date(now + EMAIL_CODE_RESEND_SECONDS * 1000).toISOString(),
    };
  }

  private async openSession(staff: Staff, req: Request): Promise<StaffMe> {
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate((err) => {
        if (err) return reject(err);
        req.session.staffId = staff.id;
        req.session.save((e) => (e ? reject(e) : resolve()));
      }),
    );
    await this.prisma.$transaction([
      this.prisma.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } }),
      this.prisma.auditLog.create({
        data: {
          actorType: 'PUNONJES',
          actorId: staff.id,
          action: 'STAFF_LOGIN',
          entityType: 'Staff',
          entityId: staff.id,
          ip: req.ip,
        },
      }),
    ]);
    return this.toMe(staff);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request) {
    const staffId = req.session?.staffId;
    if (staffId)
      await this.prisma.auditLog.create({
        data: {
          actorType: 'PUNONJES',
          actorId: staffId,
          action: 'STAFF_LOGOUT',
          entityType: 'Staff',
          entityId: staffId,
          ip: req.ip,
        },
      });
    await endSession(req);
  }

  @Get('me')
  @UseGuards(StaffGuard)
  @AllowPendingPassword()
  me(@CurrentStaff() staff: Staff) {
    return this.toMe(staff);
  }

  /** Fjalëkalimi i vet; i detyrueshëm pas fjalëkalimit të përkohshëm nga superadmini */
  @Post('password')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  @AllowPendingPassword()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async changePassword(
    @CurrentStaff() staff: Staff,
    @Body(new ZodPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Req() req: Request,
  ): Promise<StaffMe> {
    if (!(await argon2.verify(staff.passwordHash, body.current)))
      throw fieldError('current', 'Fjalëkalimi aktual nuk është i saktë');
    const sid = req.sessionID;
    const updated = await this.prisma.$transaction(async (tx) => {
      const s = await tx.staff.update({
        where: { id: staff.id },
        data: { passwordHash: await argon2.hash(body.next), mustChangePassword: false },
      });
      // Sesionet e tjera të këtij punonjësi mbyllen; ky mbetet i hapur
      await tx.session.deleteMany({ where: { sid: { not: sid }, data: { contains: `"staffId":"${staff.id}"` } } });
      await tx.auditLog.create({
        data: {
          actorType: 'PUNONJES',
          actorId: staff.id,
          action: 'STAFF_PASSWORD_CHANGED',
          entityType: 'Staff',
          entityId: staff.id,
          ip: req.ip,
        },
      });
      return s;
    });
    return this.toMe(updated);
  }

  private async toMe(s: Staff): Promise<StaffMe> {
    return {
      id: s.id,
      email: s.email,
      firstName: s.firstName,
      lastName: s.lastName,
      roles: staffRoles(s),
      institution: s.institution,
      mustChangePassword: s.mustChangePassword,
      unreadNotifications: await this.prisma.staffNotification.count({ where: { staffId: s.id, readAt: null } }),
    };
  }
}

const regenerate = (req: Request) =>
  new Promise<void>((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));

const hashCode = (code: string) => createHmac('sha256', env.CODE_SECRET).update(`staff:${code}`).digest('hex');

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** an***@arkiva.gov.al: mjafton që punonjësi ta njohë adresën */
const maskEmail = (email: string) => {
  const [user, domain] = email.split('@');
  return `${user.slice(0, Math.min(2, user.length))}***@${domain}`;
};
