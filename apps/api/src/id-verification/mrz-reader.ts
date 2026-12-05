import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import sharp from 'sharp';
import { createWorker, PSM, type Worker } from 'tesseract.js';
import { env } from '../common/env';

export interface MrzRead {
  raw: string;
  documentNumber: string | null;
  optional1: string | null;
  optional2: string | null;
  firstName: string | null;
  lastName: string | null;
  birthDate: string | null; // YYMMDD
  expirationDate: string | null; // YYMMDD
  checkDigitsValid: boolean;
}

const TD1_LENGTH = 30;
const CHECKS = ['documentNumberCheckDigit', 'birthDateCheckDigit', 'expirationDateCheckDigit', 'compositeCheckDigit'];

/**
 * Lexon zonën MRZ (3 rreshta x 30 karaktere) në pjesën e pasme të kartës së identitetit.
 * Provon disa prerje të fotos dhe ndalet te leximi i parë me shifra kontrolli të sakta.
 */
@Injectable()
export class MrzReader implements OnModuleDestroy {
  private readonly logger = new Logger('MRZ');
  private worker: Promise<Worker> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  async read(image: Buffer): Promise<MrzRead | null> {
    // Një lexim në një kohë: tesseract përdor shumë CPU
    const job = this.queue.then(() => this.readNow(image));
    this.queue = job.catch(() => undefined);
    return job;
  }

  private async readNow(image: Buffer): Promise<MrzRead | null> {
    const worker = await this.getWorker();
    // Rrotullimi sipas EXIF (fotot e telefonit), pastaj punohet mbi imazhin e drejtuar
    const upright = await sharp(image, { failOn: 'none' }).rotate().toBuffer();

    let best: MrzRead | null = null;
    for (const variant of VARIANTS) {
      const buf = await prepare(upright, variant);
      const { data } = await worker.recognize(buf);
      const found = await this.extract(data.text);
      if (found?.checkDigitsValid) return found;
      if (found && !best) best = found;
    }
    return best;
  }

  private async extract(text: string): Promise<MrzRead | null> {
    const lines = text
      .split('\n')
      .map((l) => l.toUpperCase().replace(/\s/g, '').replace(/[«‹(\[{]/g, '<').replace(/[^A-Z0-9<]/g, ''))
      .filter((l) => l.length >= TD1_LENGTH - 4);

    for (let i = 0; i + 2 < lines.length; i++) {
      const candidate = lines.slice(i, i + 3).map(fit);
      if (!/^[AIC]/.test(candidate[0])) continue;
      const parsed = await parseTd1(candidate);
      if (parsed && !parsed.checkDigitsValid) {
        const repaired = await repairNid(candidate);
        if (repaired) return repaired;
      }
      if (parsed) return parsed;
    }
    return null;
  }

  private getWorker() {
    this.worker ??= (async () => {
      const w = await createWorker('ocrb', 1, {
        langPath: env.TESSDATA_DIR,
        gzip: false,
        cacheMethod: 'none',
      });
      await w.setParameters({
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<',
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      });
      this.logger.log('Leximi i MRZ është gati');
      return w;
    })();
    return this.worker;
  }

  async onModuleDestroy() {
    if (this.worker) await (await this.worker).terminate();
  }
}

interface Variant {
  angle: number; // rrotullim në gradë
  share: number; // sa pjesë e poshtme e fotos merret (1 = e gjithë)
  threshold?: number;
}

/**
 * Prerjet që provohen me radhë, nga më e shpejta te më e plota.
 * Fotot e telefonit rrallë janë krejt drejt, prandaj provohen edhe kënde të vogla.
 */
const VARIANTS: Variant[] = [
  { angle: 0, share: 0.45 },
  { angle: 0, share: 0.45, threshold: 150 },
  { angle: -3, share: 0.5 },
  { angle: 3, share: 0.5 },
  { angle: -6, share: 0.55 },
  { angle: 6, share: 0.55 },
  { angle: 0, share: 1 },
  { angle: 180, share: 0.45 }, // foto e kthyer përmbys
];

async function prepare(image: Buffer, v: Variant): Promise<Buffer> {
  const rotated =
    v.angle === 0 ? image : await sharp(image).rotate(v.angle, { background: '#ffffff' }).toBuffer();
  const { width = 0, height = 0 } = await sharp(rotated).metadata();
  const top = Math.round(height * (1 - v.share));
  let s = sharp(rotated)
    .extract({ left: 0, top, width, height: height - top })
    .resize({ width: 1600 })
    .grayscale()
    .normalize()
    .sharpen();
  if (v.threshold) s = s.threshold(v.threshold);
  return s.png().toBuffer();
}

/** Sjell rreshtin në 30 karaktere: shton '<' ose pret tepricën */
const fit = (line: string) =>
  line.length >= TD1_LENGTH ? line.slice(0, TD1_LENGTH) : line.padEnd(TD1_LENGTH, '<');

const clean = (v: string | null | undefined) => {
  const s = (v ?? '').replace(/</g, ' ').trim();
  return s.length ? s : null;
};

async function parseTd1(lines: string[]): Promise<MrzRead | null> {
  // mrz është paketë ESM; importohet në mënyrë dinamike nga kodi CommonJS
  const { parse } = await import('mrz');
  let result;
  try {
    result = parse(lines, { autocorrect: true });
  } catch {
    return null;
  }
  if (result.format !== 'TD1') return null;
  const f = result.fields as Record<string, string | null>;
  const checkDigitsValid = CHECKS.every((name) => result.details.find((d) => d.field === name)?.valid);
  return {
    raw: lines.join('\n'),
    documentNumber: clean(f.documentNumber)?.replace(/\s/g, '') ?? null,
    optional1: clean(f.optional1)?.replace(/\s/g, '') ?? null,
    optional2: clean(f.optional2)?.replace(/\s/g, '') ?? null,
    firstName: clean(f.firstName),
    lastName: clean(f.lastName),
    birthDate: f.birthDate ?? null,
    expirationDate: f.expirationDate ?? null,
    checkDigitsValid,
  };
}

/*
 * NID-ja shqiptare (shkronjë + 8 shifra + shkronjë) ruhet në fushën opsionale të rreshtit 1,
 * pozicionet 15–24. OCR-i ngatërron shpesh shkronjat me shifrat (J↔3, O↔0, B↔8...).
 * Provojmë zëvendësimet e mundshme vetëm aty ku lloji i karakterit është i gabuar,
 * dhe pranojmë një variant vetëm nëse shifra kontrolluese e përgjithshme del e saktë.
 */
const AS_LETTER: Record<string, string[]> = {
  '0': ['O', 'D', 'Q'], '1': ['I', 'J', 'L'], '2': ['Z'], '3': ['J', 'B'], '4': ['A'],
  '5': ['S'], '6': ['G'], '7': ['T', 'J'], '8': ['B'], '9': ['G', 'J'],
};
const AS_DIGIT: Record<string, string> = {
  O: '0', D: '0', Q: '0', U: '0', I: '1', L: '1', J: '1', Z: '2', A: '4', S: '5', G: '6', T: '7', B: '8',
};
const NID_START = 15;
const NID_LENGTH = 10;

async function repairNid(lines: string[]): Promise<MrzRead | null> {
  const nid = lines[0].slice(NID_START, NID_START + NID_LENGTH);
  const options = [...nid].map((ch, i) => {
    const wantsLetter = i === 0 || i === NID_LENGTH - 1;
    if (wantsLetter) return /\d/.test(ch) ? (AS_LETTER[ch] ?? [ch]) : [ch];
    return /[A-Z]/.test(ch) && AS_DIGIT[ch] ? [AS_DIGIT[ch]] : [ch];
  });
  const total = options.reduce((n, o) => n * o.length, 1);
  if (total === 1 || total > 64) return null;

  let combos = [''];
  for (const o of options) combos = combos.flatMap((c) => o.map((ch) => c + ch));
  for (const fixed of combos) {
    const line0 = lines[0].slice(0, NID_START) + fixed + lines[0].slice(NID_START + NID_LENGTH);
    const parsed = await parseTd1([line0, lines[1], lines[2]]);
    if (parsed?.checkDigitsValid) return parsed;
  }
  return null;
}
