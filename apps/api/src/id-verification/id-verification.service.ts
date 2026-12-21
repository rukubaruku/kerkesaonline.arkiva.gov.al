import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import sharp from 'sharp';
import type { IdVerification } from '@prisma/client';
import { ID_IMAGE_MAX_BYTES, ID_IMAGE_TYPES, ID_MAX_ATTEMPTS, type IdVerificationResponse } from '@arkiva/shared';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { fieldError, uploadName } from '../common/http';

const MIN_IMAGE_WIDTH = 600;

/**
 * Karta e identitetit e qytetarit: ana e përparme dhe numri i dokumentit.
 * Nuk ka lexim automatik: çdo kartë e verifikon një punonjës i Informacionit.
 */
@Injectable()
export class IdVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Kontrollon foton para se të ruhet çdo gjë tjetër */
  async checkImage(file: Express.Multer.File | undefined) {
    if (!file) throw fieldError('front', 'Ngarkoni foton e kartës së identitetit');
    if (file.size > ID_IMAGE_MAX_BYTES) throw fieldError('front', 'Fotoja është më e madhe se 10 MB');
    if (!(ID_IMAGE_TYPES as readonly string[]).includes(file.mimetype)) {
      throw fieldError('front', 'Ngarkoni një foto JPG, PNG ose WEBP');
    }
    // Kontrollon përmbajtjen reale, jo vetëm llojin e deklaruar
    const meta = await sharp(file.buffer)
      .metadata()
      .catch(() => null);
    if (!meta || !['jpeg', 'png', 'webp'].includes(meta.format ?? '')) {
      throw fieldError('front', 'Skedari nuk është foto e vlefshme');
    }
    if (Math.max(meta.width ?? 0, meta.height ?? 0) < MIN_IMAGE_WIDTH) {
      throw fieldError('front', 'Fotoja ka rezolucion shumë të ulët. Bëni një foto më nga afër.');
    }
  }

  /** Ruan foton e kartës dhe numrin e dokumentit; foto duhet kontrolluar më parë me checkImage */
  async saveCard(citizenId: string, documentNumber: string, front: Express.Multer.File): Promise<IdVerification> {
    const stored = await this.storage.put('karta-id', front.buffer);
    return this.prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          type: 'KARTE_ID_PARA',
          citizenId,
          storageKey: stored.storageKey,
          sha256: stored.sha256,
          originalName: uploadName(front, 'karta', 200),
          mimeType: front.mimetype,
          sizeBytes: front.size,
        },
      });
      // Numri i kartës ruhet te llogaria; Informacioni e kontrollon te çdo kërkesë
      await tx.citizen.update({ where: { id: citizenId }, data: { idDocumentNumber: documentNumber } });
      return tx.idVerification.create({
        data: { citizenId, typedDocumentNumber: documentNumber, frontDocumentId: doc.id, processedAt: new Date() },
      });
    });
  }

  /** Karta e re (pas refuzimit, ose kur e vjetra ka skaduar): shkon direkt për verifikim te Informacioni */
  async resubmit(
    citizenId: string,
    documentNumber: string,
    front: Express.Multer.File | undefined,
  ): Promise<IdVerificationResponse> {
    const citizen = await this.prisma.citizen.findUniqueOrThrow({ where: { id: citizenId } });
    if (!citizen.emailVerifiedAt) throw new ForbiddenException({ message: 'Konfirmoni fillimisht email-in' });
    if (citizen.idStatus === 'PER_KONTROLL_MANUAL') {
      throw new ConflictException({ message: 'Karta juaj është në verifikim nga një punonjës' });
    }

    const used = await this.prisma.idVerification.count({ where: await this.attemptsWhere(citizenId) });
    if (used >= ID_MAX_ATTEMPTS)
      throw new ForbiddenException({ message: 'Keni arritur numrin maksimal të përpjekjeve' });

    await this.checkImage(front);
    const v = await this.saveCard(citizenId, documentNumber, front!);
    await this.prisma.citizen.update({ where: { id: citizenId }, data: { idStatus: 'PER_KONTROLL_MANUAL' } });
    return this.toResponse(v, used + 1, 'PER_KONTROLL_MANUAL');
  }

  async latest(citizenId: string): Promise<IdVerificationResponse | null> {
    const [v, used, citizen] = await Promise.all([
      this.prisma.idVerification.findFirst({ where: { citizenId }, orderBy: { createdAt: 'desc' } }),
      this.attemptsWhere(citizenId).then((where) => this.prisma.idVerification.count({ where })),
      this.prisma.citizen.findUniqueOrThrow({ where: { id: citizenId }, select: { idStatus: true } }),
    ]);
    return v ? this.toResponse(v, used, citizen.idStatus) : null;
  }

  /** Përpjekjet numërohen nga refuzimi i fundit i punonjësit, që qytetari të ketë sërish 5 përpjekje */
  private async attemptsWhere(citizenId: string) {
    const rejected = await this.prisma.idVerification.findFirst({
      where: { citizenId, approved: false },
      orderBy: { reviewedAt: 'desc' },
      select: { reviewedAt: true },
    });
    return { citizenId, ...(rejected?.reviewedAt && { createdAt: { gt: rejected.reviewedAt } }) };
  }

  private toResponse(
    v: IdVerification,
    used: number,
    idStatus: IdVerificationResponse['idStatus'],
  ): IdVerificationResponse {
    return {
      id: v.id,
      status: 'PERFUNDUAR',
      result: v.result,
      mismatchedFields: [],
      attemptsUsed: used,
      attemptsLeft: Math.max(0, ID_MAX_ATTEMPTS - used),
      idStatus,
      reviewNote: v.approved === false ? v.reviewNote : null,
    };
  }
}
