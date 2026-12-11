import { ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { Prisma, type IdVerification } from '@prisma/client';
import {
  ID_IMAGE_MAX_BYTES,
  ID_IMAGE_TYPES,
  ID_MAX_ATTEMPTS,
  NID_REGEX,
  type IdField,
  type IdVerificationResponse,
} from '@arkiva/shared';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { fieldError, uploadName } from '../common/http';
import { MrzReader, type MrzRead } from './mrz-reader';

const MIN_IMAGE_WIDTH = 600;
/** Selfie bëhet me kamerën e pajisjes; shumë kamera laptopi japin 640×480 */
const MIN_SELFIE_WIDTH = 480;

@Injectable()
export class IdVerificationService {
  private readonly logger = new Logger('VerifikimiID');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly reader: MrzReader,
  ) {}

  async submit(
    citizenId: string,
    input: { documentNumber: string; nid: string },
    front: Express.Multer.File | undefined,
    back: Express.Multer.File | undefined,
    selfie: Express.Multer.File | undefined,
  ): Promise<IdVerificationResponse> {
    const citizen = await this.prisma.citizen.findUniqueOrThrow({ where: { id: citizenId } });
    if (!citizen.emailVerifiedAt) throw new ForbiddenException({ message: 'Konfirmoni fillimisht email-in' });
    if (citizen.idStatus === 'E_VERIFIKUAR') throw new ConflictException({ message: 'Karta juaj është verifikuar tashmë' });
    if (citizen.idStatus === 'NE_PERPUNIM') throw new ConflictException({ message: 'Karta po lexohet. Prisni pak sekonda.' });
    if (citizen.idStatus === 'PER_KONTROLL_MANUAL') {
      throw new ConflictException({ message: 'Karta juaj është në kontroll nga një punonjës' });
    }

    const used = await this.prisma.idVerification.count({ where: await this.attemptsWhere(citizenId) });
    if (used >= ID_MAX_ATTEMPTS) throw new ForbiddenException({ message: 'Keni arritur numrin maksimal të përpjekjeve' });

    await this.checkImage('front', front);
    await this.checkImage('back', back);
    await this.checkImage('selfie', selfie);

    const [f, b, sf] = await Promise.all([
      this.storage.put('karta-id', front!.buffer),
      this.storage.put('karta-id', back!.buffer),
      this.storage.put('karta-id', selfie!.buffer),
    ]);
    const doc = (type: 'KARTE_ID_PARA' | 'KARTE_ID_MBRAPA' | 'KARTE_ID_SELFIE', file: Express.Multer.File, stored: typeof f) => ({
      type,
      citizenId,
      storageKey: stored.storageKey,
      sha256: stored.sha256,
      originalName: uploadName(file, 'karta', 200),
      mimeType: file.mimetype,
      sizeBytes: file.size,
    });

    const verification = await this.prisma.$transaction(async (tx) => {
      const frontDoc = await tx.document.create({ data: doc('KARTE_ID_PARA', front!, f) });
      const backDoc = await tx.document.create({ data: doc('KARTE_ID_MBRAPA', back!, b) });
      const selfieDoc = await tx.document.create({ data: doc('KARTE_ID_SELFIE', selfie!, sf) });
      const v = await tx.idVerification.create({
        data: {
          citizenId,
          typedDocumentNumber: input.documentNumber,
          typedNid: input.nid,
          frontDocumentId: frontDoc.id,
          backDocumentId: backDoc.id,
          selfieDocumentId: selfieDoc.id,
        },
      });
      await tx.citizen.update({ where: { id: citizenId }, data: { idStatus: 'NE_PERPUNIM' } });
      return v;
    });

    // Leximi bëhet në sfond; portali pyet për rezultatin
    setImmediate(() => {
      this.process(verification.id, back!.buffer).catch((err) => this.logger.error(err));
    });

    return this.toResponse(verification, used + 1, 'NE_PERPUNIM');
  }

  async latest(citizenId: string): Promise<IdVerificationResponse | null> {
    const [v, used, citizen] = await Promise.all([
      this.prisma.idVerification.findFirst({ where: { citizenId }, orderBy: { createdAt: 'desc' } }),
      this.attemptsWhere(citizenId).then((where) => this.prisma.idVerification.count({ where })),
      this.prisma.citizen.findUniqueOrThrow({ where: { id: citizenId }, select: { idStatus: true } }),
    ]);
    return v ? this.toResponse(v, used, citizen.idStatus) : null;
  }

  /** Lexon MRZ-në, krahason me të dhënat e shkruara dhe vendos statusin e llogarisë */
  async process(verificationId: string, backImage: Buffer) {
    const v = await this.prisma.idVerification.findUniqueOrThrow({
      where: { id: verificationId },
      include: { citizen: true },
    });

    let mrz: MrzRead | null = null;
    try {
      mrz = await this.reader.read(backImage);
    } catch (err) {
      this.logger.error(`Leximi dështoi për ${verificationId}: ${(err as Error).message}`);
    }

    const nidInMrz = mrz ? [mrz.optional1, mrz.optional2].find((x) => x && NID_REGEX.test(x)) ?? null : null;
    const mismatched: IdField[] = [];
    let result: 'PERPUTHET' | 'NUK_PERPUTHET' | 'NUK_LEXOHET';

    if (!mrz || !mrz.checkDigitsValid || !nidInMrz) {
      result = 'NUK_LEXOHET';
      if (mrz && !mrz.checkDigitsValid) mismatched.push('checkDigits');
    } else {
      if (mrz.documentNumber !== v.typedDocumentNumber) mismatched.push('documentNumber');
      if (nidInMrz !== v.typedNid) mismatched.push('nid');
      if (!sameName(mrz.lastName, v.citizen.lastName)) mismatched.push('lastName');
      if (!sameFirstName(mrz.firstName, v.citizen.firstName)) mismatched.push('firstName');
      if (isExpired(mrz.expirationDate)) mismatched.push('expired');
      if (mismatched.length === 0) {
        const taken = await this.prisma.citizen.findFirst({
          where: { nid: nidInMrz, NOT: { id: v.citizenId } },
          select: { id: true },
        });
        if (taken) mismatched.push('nidTaken');
      }
      result = mismatched.length ? 'NUK_PERPUTHET' : 'PERPUTHET';
    }

    const since = await this.attemptsWhere(v.citizenId);
    const used = await this.prisma.idVerification.count({ where: since });
    const unreadableCount =
      (await this.prisma.idVerification.count({ where: { ...since, result: 'NUK_LEXOHET' } })) +
      (result === 'NUK_LEXOHET' ? 1 : 0);

    // Pas 3 leximeve të pasuksesshme, ose kur mbarojnë përpjekjet, e shikon punonjësi
    const idStatus =
      result === 'PERPUTHET'
        ? 'E_VERIFIKUAR'
        : unreadableCount >= 3 || used >= ID_MAX_ATTEMPTS
          ? 'PER_KONTROLL_MANUAL'
          : 'E_PAVERIFIKUAR';

    await this.prisma.$transaction([
      this.prisma.idVerification.update({
        where: { id: v.id },
        data: {
          mrzRaw: mrz?.raw,
          mrzDocumentNumber: mrz?.documentNumber,
          mrzNid: nidInMrz,
          mrzFirstName: mrz?.firstName,
          mrzLastName: mrz?.lastName,
          mrzBirthDate: mrz?.birthDate ? yymmdd(mrz.birthDate, 'past') : null,
          mrzExpiresOn: mrz?.expirationDate ? yymmdd(mrz.expirationDate, 'future') : null,
          checkDigitsValid: mrz?.checkDigitsValid ?? null,
          mismatchedFields: mismatched,
          result,
          processedAt: new Date(),
        },
      }),
      this.prisma.citizen.update({
        where: { id: v.citizenId },
        data:
          result === 'PERPUTHET'
            ? {
                idStatus,
                idVerifiedAt: new Date(),
                nid: nidInMrz,
                idDocumentNumber: mrz!.documentNumber,
                idExpiresOn: yymmdd(mrz!.expirationDate!, 'future'),
              }
            : { idStatus },
      }),
    ]).catch(async (err) => {
      // Dy llogari që verifikojnë të njëjtin NID në të njëjtën kohë
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        await this.prisma.$transaction([
          this.prisma.idVerification.update({
            where: { id: v.id },
            data: { result: 'NUK_PERPUTHET', mismatchedFields: ['nidTaken'], processedAt: new Date() },
          }),
          this.prisma.citizen.update({ where: { id: v.citizenId }, data: { idStatus: 'E_PAVERIFIKUAR' } }),
        ]);
        return;
      }
      throw err;
    });

    this.logger.log(`Verifikimi ${verificationId}: ${result}${mismatched.length ? ` (${mismatched.join(', ')})` : ''}`);
  }

  private async checkImage(field: 'front' | 'back' | 'selfie', file: Express.Multer.File | undefined) {
    if (!file)
      throw fieldError(
        field,
        field === 'selfie' ? 'Bëni një selfie me kamerë' : `Ngarkoni foton e anës ${field === 'front' ? 'e përparme' : 'e pasme'} të kartës`,
      );
    if (file.size > ID_IMAGE_MAX_BYTES) throw fieldError(field, 'Fotoja është më e madhe se 10 MB');
    if (!(ID_IMAGE_TYPES as readonly string[]).includes(file.mimetype)) {
      throw fieldError(field, 'Ngarkoni një foto JPG, PNG ose WEBP');
    }
    // Kontrollon përmbajtjen reale, jo vetëm llojin e deklaruar
    const meta = await sharp(file.buffer).metadata().catch(() => null);
    if (!meta || !['jpeg', 'png', 'webp'].includes(meta.format ?? '')) {
      throw fieldError(field, 'Skedari nuk është foto e vlefshme');
    }
    if (Math.max(meta.width ?? 0, meta.height ?? 0) < (field === 'selfie' ? MIN_SELFIE_WIDTH : MIN_IMAGE_WIDTH)) {
      throw fieldError(field, 'Fotoja ka rezolucion shumë të ulët. Bëni një foto më nga afër.');
    }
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

  private toResponse(v: IdVerification, used: number, idStatus: IdVerificationResponse['idStatus']): IdVerificationResponse {
    return {
      id: v.id,
      status: v.processedAt ? 'PERFUNDUAR' : 'NE_PERPUNIM',
      result: v.result,
      mismatchedFields: Array.isArray(v.mismatchedFields) ? (v.mismatchedFields as IdField[]) : [],
      attemptsUsed: used,
      attemptsLeft: Math.max(0, ID_MAX_ATTEMPTS - used),
      idStatus,
      reviewNote: v.approved === false ? v.reviewNote : null,
    };
  }
}

/* ───────── Krahasimi i emrave ───────── */

/** MRZ përdor vetëm A–Z: Ë→E, Ç→C; hapësirat, vizat dhe apostrofët hiqen */
const mrzForm = (s: string) =>
  s
    .toUpperCase()
    .replace(/Ë/g, 'E')
    .replace(/Ç/g, 'C')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z]/g, '');

const sameName = (fromMrz: string | null, typed: string) => {
  if (!fromMrz) return false;
  const a = mrzForm(fromMrz);
  const b = mrzForm(typed);
  // Emrat e gjatë priten në MRZ
  return a === b || (a.length >= 20 && b.startsWith(a));
};

/** Mjafton që emri i parë i llogarisë të jetë emri i parë në kartë */
const sameFirstName = (fromMrz: string | null, typed: string) => {
  if (!fromMrz) return false;
  const first = (s: string) => mrzForm(s.trim().split(/\s+/)[0] ?? '');
  return first(fromMrz) === first(typed) || sameName(fromMrz, typed);
};

const yymmdd = (v: string, era: 'past' | 'future') => {
  const yy = Number(v.slice(0, 2));
  const nowYY = new Date().getUTCFullYear() % 100;
  const century = era === 'future' ? 2000 : yy > nowYY ? 1900 : 2000;
  return new Date(Date.UTC(century + yy, Number(v.slice(2, 4)) - 1, Number(v.slice(4, 6))));
};

const isExpired = (expiration: string | null) => {
  if (!expiration) return true;
  const end = yymmdd(expiration, 'future');
  end.setUTCHours(23, 59, 59);
  return end < new Date();
};
