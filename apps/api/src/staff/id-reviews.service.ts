import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Staff } from '@prisma/client';
import type { IdReview } from '@arkiva/shared';
import { env } from '../common/env';
import { fieldError } from '../common/http';
import { currentIp } from '../common/request-context';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Verifikimi i profilit: Informacioni krahason kartën e identitetit me të dhënat e qytetarit dhe vendos */
@Injectable()
export class IdReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async list(): Promise<IdReview[]> {
    const citizens = await this.prisma.citizen.findMany({
      where: { idStatus: 'PER_KONTROLL_MANUAL' },
      orderBy: { updatedAt: 'asc' },
      take: 100,
      include: { idVerifications: { orderBy: { createdAt: 'desc' } } },
    });
    return citizens
      .filter((c) => c.idVerifications.length > 0)
      .map((c) => {
        const v = c.idVerifications[0];
        return {
          verificationId: v.id,
          citizen: {
            id: c.id,
            name: `${c.firstName} ${c.lastName}`,
            firstName: c.firstName,
            fatherName: c.fatherName,
            lastName: c.lastName,
            email: c.email,
            registeredAt: c.createdAt.toISOString(),
          },
          typedDocumentNumber: v.typedDocumentNumber,
          typedNid: v.typedNid,
          mrz: {
            documentNumber: v.mrzDocumentNumber,
            nid: v.mrzNid,
            firstName: v.mrzFirstName,
            lastName: v.mrzLastName,
            birthDate: day(v.mrzBirthDate),
            expiresOn: day(v.mrzExpiresOn),
            checkDigitsValid: v.checkDigitsValid,
          },
          result: v.result,
          mismatchedFields: Array.isArray(v.mismatchedFields) ? (v.mismatchedFields as string[]) : [],
          attempts: c.idVerifications.length,
          frontId: v.frontDocumentId,
          backId: v.backDocumentId,
          selfieId: v.selfieDocumentId,
          createdAt: v.createdAt.toISOString(),
        };
      });
  }

  async approve(
    staff: Staff,
    verificationId: string,
    input: { nid: string; documentNumber: string; expiresOn: string },
  ) {
    const v = await this.pending(verificationId);
    const taken = await this.prisma.citizen.findFirst({ where: { nid: input.nid, NOT: { id: v.citizenId } } });
    if (taken) throw fieldError('nid', 'Ky numër personal është i lidhur me një llogari tjetër');
    const now = new Date();
    try {
      await this.prisma.$transaction([
        this.prisma.idVerification.update({
          where: { id: v.id },
          data: { approved: true, reviewedById: staff.id, reviewedAt: now },
        }),
        this.prisma.citizen.update({
          where: { id: v.citizenId },
          data: {
            idStatus: 'E_VERIFIKUAR',
            idVerifiedAt: now,
            nid: input.nid,
            idDocumentNumber: input.documentNumber,
            idExpiresOn: new Date(`${input.expiresOn}T00:00:00Z`),
          },
        }),
        this.prisma.auditLog.create({
          data: {
            actorType: 'PUNONJES',
            actorId: staff.id,
            action: 'ID_APPROVED',
            entityType: 'Citizen',
            entityId: v.citizenId,
            ip: currentIp(),
          },
        }),
      ]);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw fieldError('nid', 'Ky numër personal është i lidhur me një llogari tjetër');
      throw e;
    }
    this.mail.notify(
      v.citizen.email,
      v.citizen.firstName,
      'Karta juaj e identitetit u verifikua',
      [
        'Një punonjës i arkivit e verifikoi kartën tuaj të identitetit.',
        'Tani mund të dërgoni kërkesat nga llogaria juaj.',
      ],
      { url: `${env.PORTAL_URL}/llogaria`, label: 'Hapni llogarinë' },
    );
  }

  /** Refuzimi: qytetari ngarkon një foto të re, me numrin e përpjekjeve të rinisur */
  async reject(staff: Staff, verificationId: string, message: string) {
    const v = await this.pending(verificationId);
    await this.prisma.$transaction([
      this.prisma.idVerification.update({
        where: { id: v.id },
        data: { approved: false, reviewedById: staff.id, reviewedAt: new Date(), reviewNote: message },
      }),
      this.prisma.citizen.update({ where: { id: v.citizenId }, data: { idStatus: 'E_PAVERIFIKUAR' } }),
      this.prisma.auditLog.create({
        data: {
          actorType: 'PUNONJES',
          actorId: staff.id,
          action: 'ID_REJECTED',
          entityType: 'Citizen',
          entityId: v.citizenId,
          ip: currentIp(),
        },
      }),
    ]);
    this.mail.notify(
      v.citizen.email,
      v.citizen.firstName,
      'Karta juaj e identitetit nuk u verifikua',
      [
        'Një punonjës i arkivit e shqyrtoi foton e kartës suaj të identitetit, por nuk mundi ta verifikonte.',
        `Arsyeja: ${message}`,
        'Hyni në llogari dhe ngarkoni një foto të re të kartës.',
      ],
      { url: `${env.PORTAL_URL}/regjistrim`, label: 'Ngarkoni foton e kartës' },
    );
  }

  private async pending(verificationId: string) {
    const v = await this.prisma.idVerification.findUnique({
      where: { id: verificationId },
      include: { citizen: true },
    });
    if (!v) throw new NotFoundException({ message: 'Verifikimi nuk u gjet' });
    if (v.citizen.idStatus !== 'PER_KONTROLL_MANUAL' || v.reviewedAt)
      throw new ConflictException({ message: 'Kjo kartë është shqyrtuar tashmë' });
    return v;
  }
}
