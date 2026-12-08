import { z } from 'zod';

/** Gjuhët e ndërfaqes: shqipja është burimi, anglishtja përkthimi */
export type Lang = 'sq' | 'en';

/** Fjalori që merr portali: teksti shqip → anglisht */
export interface I18nDictionary {
  version: string;
  entries: Record<string, string>;
}

/** Një rresht te menuja "Përkthime" */
export interface TranslationRow {
  source: string;
  /** Përkthimi që shfaqet (i superadminit, ose ai fillestar) */
  en: string;
  /** Përkthimi fillestar që vjen me sistemin */
  defaultEn: string;
  /** Ndryshuar nga superadmini */
  custom: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface TranslationsResponse {
  rows: TranslationRow[];
  total: number;
  translated: number;
}

export const translationSchema = z.object({
  source: z.string().min(1).max(2000),
  en: z.string().max(4000),
});
export type TranslationInput = z.infer<typeof translationSchema>;
