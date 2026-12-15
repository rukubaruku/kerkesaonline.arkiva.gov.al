import { ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import type { Citizen } from '@prisma/client';
import {
  EMAIL_CODE_LENGTH,
  EMAIL_CODE_MAX_ATTEMPTS,
  EMAIL_CODE_RESEND_SECONDS,
  EMAIL_CODE_TTL_MINUTES,
  type LoginInput,
  type MeResponse,
  type RegisterData,
} from '@arkiva/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { env } from '../common/env';
import { fieldError } from '../common/http';
import { IdVerificationService } from '../id-verification/id-verification.service';

// Hash i llogaritur një herë, që koha e përgjigjes të jetë e njëjtë edhe kur email-i nuk ekziston
const DUMMY_HASH = argon2.hash('fjalekalim-qe-nuk-perdoret');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly cards: IdVerificationService,
  ) {}

  /** Regjistrimi me kartën e identitetit; profili shkon te Informacioni pasi konfirmohet email-i */
  async register(data: RegisterData, front: Express.Multer.File | undefined): Promise<Citizen> {
    const existing = await this.prisma.citizen.findUnique({ where: { email: data.email } });
    if (existing?.emailVerifiedAt) {
      throw new ConflictException({
        message: 'Ky email është i regjistruar',
        fieldErrors: { email: 'Ky email është i regjistruar. Hyni në llogari ose rivendosni fjalëkalimin.' },
      });
    }

    // Kur qytetari ndryshon të dhënat para konfirmimit të email-it, karta e ngarkuar më parë mbetet
    const pendingCard = existing
      ? await this.prisma.idVerification.findFirst({
          where: { citizenId: existing.id, reviewedAt: null },
          orderBy: { createdAt: 'desc' },
        })
      : null;
    if (front || !pendingCard) await this.cards.checkImage(front);

    const profile = {
      firstName: data.firstName,
      fatherName: data.fatherName,
      lastName: data.lastName,
      phone: data.phone,
      passwordHash: await argon2.hash(data.password),
    };

    // Një regjistrim i papërfunduar me të njëjtin email përditësohet, nuk krijohet i dyti
    const citizen = existing
      ? await this.prisma.citizen.update({ where: { id: existing.id }, data: profile })
      : await this.prisma.citizen.create({ data: { email: data.email, ...profile } });

    if (front) {
      if (pendingCard)
        await this.prisma.idVerification.deleteMany({ where: { citizenId: citizen.id, reviewedAt: null } });
      await this.cards.saveCard(citizen.id, data.documentNumber, front);
    } else if (pendingCard) {
      await this.prisma.idVerification.update({
        where: { id: pendingCard.id },
        data: { typedDocumentNumber: data.documentNumber },
      });
    }

    await this.issueCode(citizen);
    return citizen;
  }

  async verifyEmail(citizenId: string, code: string): Promise<void> {
    const citizen = await this.prisma.citizen.findUniqueOrThrow({ where: { id: citizenId } });
    if (citizen.emailVerifiedAt) return;

    const latest = await this.prisma.emailCode.findFirst({
      where: { citizenId, purpose: 'REGJISTRIM', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest || latest.expiresAt < new Date()) {
      throw fieldError('code', 'Kodi ka skaduar. Kërkoni një kod të ri.');
    }
    if (latest.attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
      throw fieldError('code', 'Keni provuar shumë herë. Kërkoni një kod të ri.');
    }

    const ok = safeEqual(latest.codeHash, this.hashCode(code));
    await this.prisma.emailCode.update({
      where: { id: latest.id },
      data: ok ? { usedAt: new Date() } : { attempts: { increment: 1 } },
    });

    if (!ok) {
      const left = EMAIL_CODE_MAX_ATTEMPTS - latest.attempts - 1;
      throw fieldError(
        'code',
        left > 0
          ? `Kodi nuk është i saktë. Ju ${left === 1 ? 'mbetet 1 përpjekje' : `mbeten ${left} përpjekje`}.`
          : 'Kodi nuk është i saktë. Kërkoni një kod të ri.',
      );
    }

    // Me email-in e konfirmuar, karta shkon për verifikim te Informacioni
    const card =
      env.CITIZEN_ID_CHECK === 'on' && citizen.idStatus === 'E_PAVERIFIKUAR'
        ? await this.prisma.idVerification.findFirst({ where: { citizenId, reviewedAt: null } })
        : null;
    await this.prisma.citizen.update({
      where: { id: citizenId },
      data: { emailVerifiedAt: new Date(), ...(card && { idStatus: 'PER_KONTROLL_MANUAL' }) },
    });
  }

  async resendCode(citizenId: string): Promise<void> {
    const citizen = await this.prisma.citizen.findUniqueOrThrow({ where: { id: citizenId } });
    if (citizen.emailVerifiedAt) return;
    const availableAt = await this.resendAvailableAt(citizenId);
    if (availableAt && availableAt > new Date()) {
      const seconds = Math.ceil((availableAt.getTime() - Date.now()) / 1000);
      throw new HttpException(
        { message: `Prisni ${seconds} sekonda para se të kërkoni një kod të ri` },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    await this.issueCode(citizen);
  }

  async login({ email, password }: LoginInput): Promise<Citizen> {
    const citizen = await this.prisma.citizen.findUnique({ where: { email } });
    const valid = await argon2.verify(citizen?.passwordHash ?? (await DUMMY_HASH), password);
    if (!citizen || !valid) {
      throw new UnauthorizedException({ message: 'Email-i ose fjalëkalimi nuk është i saktë' });
    }
    return citizen;
  }

  async me(citizenId: string): Promise<MeResponse> {
    const c = await this.prisma.citizen.findUniqueOrThrow({ where: { id: citizenId } });
    const resendAt = c.emailVerifiedAt ? null : await this.resendAvailableAt(c.id);
    return {
      id: c.id,
      email: c.email,
      emailVerified: !!c.emailVerifiedAt,
      firstName: c.firstName,
      fatherName: c.fatherName,
      lastName: c.lastName,
      phone: c.phone,
      idStatus: c.idStatus,
      idCheckRequired: env.CITIZEN_ID_CHECK === 'on',
      unreadNotifications: await this.prisma.citizenNotification.count({ where: { citizenId: c.id, readAt: null } }),
      codeResendAvailableAt: resendAt ? resendAt.toISOString() : null,
    };
  }

  private async issueCode(citizen: Citizen) {
    const code = randomInt(0, 10 ** EMAIL_CODE_LENGTH)
      .toString()
      .padStart(EMAIL_CODE_LENGTH, '0');
    await this.prisma.$transaction([
      // Kodet e vjetra nuk vlejnë më
      this.prisma.emailCode.updateMany({
        where: { citizenId: citizen.id, purpose: 'REGJISTRIM', usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.emailCode.create({
        data: {
          citizenId: citizen.id,
          purpose: 'REGJISTRIM',
          codeHash: this.hashCode(code),
          expiresAt: new Date(Date.now() + EMAIL_CODE_TTL_MINUTES * 60_000),
        },
      }),
    ]);
    await this.mail.sendVerificationCode(citizen.email, citizen.firstName, code);
  }

  private async resendAvailableAt(citizenId: string): Promise<Date | null> {
    const last = await this.prisma.emailCode.findFirst({
      where: { citizenId, purpose: 'REGJISTRIM' },
      orderBy: { createdAt: 'desc' },
    });
    return last ? new Date(last.createdAt.getTime() + EMAIL_CODE_RESEND_SECONDS * 1000) : null;
  }

  private hashCode(code: string) {
    return createHmac('sha256', env.CODE_SECRET).update(code).digest('hex');
  }
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
