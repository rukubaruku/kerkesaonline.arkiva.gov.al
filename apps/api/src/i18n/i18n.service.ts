import { BadRequestException, Injectable } from '@nestjs/common';
import type { Staff } from '@prisma/client';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { I18nDictionary, TranslationInput, TranslationsResponse } from '@arkiva/shared';
import { currentIp } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { staffName } from '../staff/staff-http';

const DIR = resolve(__dirname, '../../assets/i18n');
const readJson = <T>(file: string, fallback: T): T => {
  try {
    return JSON.parse(readFileSync(resolve(DIR, file), 'utf8')) as T;
  } catch {
    return fallback;
  }
};

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

/**
 * Përkthimet e ndërfaqes. Lista e teksteve (catalog.json) mblidhet nga kodi gjatë ndërtimit;
 * en.json mban përkthimet fillestare; superadmini i ndryshon dhe ndryshimet ruhen në databazë.
 */
@Injectable()
export class I18nService {
  private readonly catalog: string[] = readJson<string[]>('catalog.json', []);
  private readonly defaults: Record<string, string> = readJson<Record<string, string>>('en.json', {});
  private readonly inCatalog = new Set(this.catalog);
  private cache: I18nDictionary | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Fjalori për portalin; mbahet në memorie derisa superadmini të ndryshojë diçka */
  async dictionary(): Promise<I18nDictionary> {
    if (this.cache) return this.cache;
    const custom = await this.prisma.translation.findMany({ select: { source: true, en: true } });
    const own = new Map(custom.map((c) => [c.source, c.en]));
    const entries: Record<string, string> = {};
    for (const s of this.catalog) {
      const en = own.get(s) ?? this.defaults[s];
      if (en) entries[s] = en;
    }
    const version = sha1(JSON.stringify(entries)).slice(0, 12);
    this.cache = { version, entries };
    return this.cache;
  }

  async list(): Promise<TranslationsResponse> {
    const custom = await this.prisma.translation.findMany();
    const by = new Map(custom.map((c) => [c.source, c]));
    const editors = await this.prisma.staff.findMany({
      where: { id: { in: [...new Set(custom.map((c) => c.updatedById).filter((x): x is string => !!x))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const editor = new Map(editors.map((e) => [e.id, staffName(e)]));
    const rows = this.catalog.map((source) => {
      const c = by.get(source);
      const defaultEn = this.defaults[source] ?? '';
      return {
        source,
        en: c?.en ?? defaultEn,
        defaultEn,
        custom: !!c,
        updatedBy: c?.updatedById ? (editor.get(c.updatedById) ?? null) : null,
        updatedAt: c?.updatedAt.toISOString() ?? null,
      };
    });
    return { rows, total: rows.length, translated: rows.filter((r) => r.en.trim()).length };
  }

  /** Ruan përkthimin; bosh ose i njëjtë me atë fillestar = kthehet te përkthimi fillestar */
  async save(staff: Staff, input: TranslationInput) {
    const source = input.source;
    if (!this.inCatalog.has(source)) throw new BadRequestException({ message: 'Ky tekst nuk është në listën e përkthimeve' });
    const en = input.en.replace(/\s+/g, ' ').trim();
    const id = sha1(source);
    const before = await this.prisma.translation.findUnique({ where: { id } });
    const previous = before?.en ?? this.defaults[source] ?? '';
    await this.prisma.$transaction(async (tx) => {
      if (!en || en === this.defaults[source]) await tx.translation.deleteMany({ where: { id } });
      else
        await tx.translation.upsert({
          where: { id },
          create: { id, source, en, updatedById: staff.id },
          update: { en, updatedById: staff.id },
        });
      if (previous !== en)
        await tx.auditLog.create({
          data: {
            actorType: 'PUNONJES',
            actorId: staff.id,
            action: 'TRANSLATION_UPDATED',
            entityType: 'Translation',
            entityId: id,
            ip: currentIp(),
            metadata: { teksti: source.slice(0, 200), anglisht: (en || this.defaults[source] || '').slice(0, 200) },
          },
        });
    });
    this.cache = null;
    return (await this.list()).rows.find((r) => r.source === source)!;
  }
}
