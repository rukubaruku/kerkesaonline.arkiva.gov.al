import { z } from 'zod';
import { emptyMessage } from './messages';

/* ───────────── Formatet ───────────── */

/** NID shqiptar: shkronjë + 8 shifra + shkronjë, p.sh. J00101001A */
export const NID_REGEX = /^[A-Z]\d{8}[A-Z]$/;

/** Numri i dokumentit në kartën e identitetit: 6–12 shkronja ose shifra */
export const DOCUMENT_NUMBER_REGEX = /^[A-Z0-9]{6,12}$/;

/** Numër celular shqiptar pa prefiksin +355, p.sh. 691234567 */
export const MOBILE_REGEX = /^6[6-9]\d{7}$/;

const NAME_REGEX = /^[A-Za-zËëÇç]+(?:[ '\-][A-Za-zËëÇç]+)*$/;

export const PASSWORD_MIN_LENGTH = 8;
export const EMAIL_CODE_LENGTH = 6;
export const EMAIL_CODE_TTL_MINUTES = 15;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
export const EMAIL_CODE_RESEND_SECONDS = 60;
export const ID_MAX_ATTEMPTS = 5;
export const ID_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const ID_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Heq hapësirat dhe e kthen në shkronja të mëdha */
export const normalizeCode = (v: string) => v.replace(/[\s-]/g, '').toUpperCase();

/** Pranon 069 123 4567, +355 69 123 4567, 355691234567 dhe kthen 691234567 */
export const normalizeMobile = (v: string) => {
  let d = v.replace(/\D/g, '');
  if (d.startsWith('355')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return d;
};

export const formatMobile = (national: string) =>
  `+355 ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`;

/* ───────────── Fjalëkalimi ───────────── */

export const passwordRules = [
  {
    id: 'length',
    label: `Të paktën ${PASSWORD_MIN_LENGTH} karaktere`,
    test: (p: string) => p.length >= PASSWORD_MIN_LENGTH,
  },
  { id: 'letter', label: 'Të paktën një shkronjë', test: (p: string) => /[A-Za-zËëÇç]/.test(p) },
  { id: 'digit', label: 'Të paktën një shifër', test: (p: string) => /\d/.test(p) },
] as const;

/** 0–4: sa i fortë është fjalëkalimi */
export const passwordScore = (p: string): number => {
  if (!p) return 0;
  let s = passwordRules.filter((r) => r.test(p)).length;
  if (p.length >= 14 || /[^A-Za-z0-9ËëÇç]/.test(p)) s += 1;
  return Math.min(s, 4);
};

/* ───────────── Skemat ───────────── */

const personName = (label: string) =>
  z
    .string({ required_error: emptyMessage(label) })
    .trim()
    .min(1, emptyMessage(label))
    .min(2, `${label} duhet të ketë të paktën 2 shkronja`)
    .max(60, `${label} është shumë i gjatë`)
    .regex(NAME_REGEX, 'Përdorni vetëm shkronja');

/** Numri i dokumentit të kartës së identitetit, p.sh. AA1234567 */
const documentNumber = () =>
  z
    .string()
    .transform(normalizeCode)
    .refine((v) => v.length > 0, emptyMessage('Numri i dokumentit'))
    .refine((v) => v.length === 0 || DOCUMENT_NUMBER_REGEX.test(v), 'Numri i dokumentit ka 6–12 shkronja ose shifra');

export const registerSchema = z
  .object({
    firstName: personName('Emri'),
    fatherName: personName('Atësia'),
    lastName: personName('Mbiemri'),
    email: z.string().trim().toLowerCase().min(1, emptyMessage('Email')).email('Adresa e email-it nuk është e saktë'),
    phone: z
      .string()
      .min(1, emptyMessage('Numri i celularit'))
      .transform(normalizeMobile)
      .refine((v) => MOBILE_REGEX.test(v), 'Shkruani një numër celulari shqiptar, p.sh. 069 123 4567'),
    password: z
      .string()
      .min(1, emptyMessage('Fjalëkalimi'))
      .refine((p) => passwordRules.every((r) => r.test(p)), 'Fjalëkalimi nuk i plotëson kërkesat'),
    confirmPassword: z.string().min(1, emptyMessage('Përsëritja e fjalëkalimit')),
    documentNumber: documentNumber(),
    // Formulari dërgohet si multipart (bashkë me foton e kartës), ku vlera vjen si tekst
    acceptPrivacy: z.preprocess(
      (v) => v === true || v === 'true',
      z.literal(true, { errorMap: () => ({ message: 'Duhet të pranoni njoftimin për privatësinë' }) }),
    ),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Fjalëkalimet nuk përputhen',
  });

/* ───────────── Profili i qytetarit ───────────── */

const emailField = () =>
  z.string().trim().toLowerCase().min(1, emptyMessage('Email')).email('Adresa e email-it nuk është e saktë');
const mobileField = () =>
  z
    .string()
    .min(1, emptyMessage('Numri i celularit'))
    .transform(normalizeMobile)
    .refine((v) => MOBILE_REGEX.test(v), 'Shkruani një numër celulari shqiptar, p.sh. 069 123 4567');
const newPassword = () =>
  z
    .string()
    .min(1, emptyMessage('Fjalëkalimi'))
    .refine((p) => passwordRules.every((r) => r.test(p)), 'Fjalëkalimi nuk i plotëson kërkesat');

export const profilePhoneSchema = z.object({ phone: mobileField() });
export type ProfilePhoneInput = z.input<typeof profilePhoneSchema>;

/** Email-i i ri konfirmohet me kod; kërkohet edhe fjalëkalimi aktual */
export const profileEmailSchema = z.object({
  email: emailField(),
  password: z.string().min(1, emptyMessage('Fjalëkalimi aktual')),
});
export type ProfileEmailInput = z.input<typeof profileEmailSchema>;

export const profilePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, emptyMessage('Fjalëkalimi aktual')),
    password: newPassword(),
    confirmPassword: z.string().min(1, emptyMessage('Përsëritja e fjalëkalimit')),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Fjalëkalimet nuk përputhen',
  });
export type ProfilePasswordInput = z.input<typeof profilePasswordSchema>;

export type RegisterInput = z.input<typeof registerSchema>;
export type RegisterData = z.output<typeof registerSchema>;

export const verifyEmailSchema = z.object({
  code: z
    .string()
    .min(1, emptyMessage('Kodi'))
    .regex(new RegExp(`^\\d{${EMAIL_CODE_LENGTH}}$`), `Kodi ka ${EMAIL_CODE_LENGTH} shifra`),
});
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, emptyMessage('Email')).email('Adresa e email-it nuk është e saktë'),
  password: z.string().min(1, emptyMessage('Fjalëkalimi')),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Ringarkimi i kartës pas refuzimit nga Informacioni */
export const idDetailsSchema = z.object({ documentNumber: documentNumber() });
export type IdDetailsInput = z.input<typeof idDetailsSchema>;
export type IdDetailsData = z.output<typeof idDetailsSchema>;

/* ───────────── Përgjigjet e API-t ───────────── */

export type IdStatus = 'E_PAVERIFIKUAR' | 'NE_PERPUNIM' | 'E_VERIFIKUAR' | 'PER_KONTROLL_MANUAL' | 'REFUZUAR';
export type IdCheckResult = 'PERPUTHET' | 'NUK_PERPUTHET' | 'NUK_LEXOHET';
export type IdField = 'documentNumber' | 'nid' | 'firstName' | 'lastName' | 'expired' | 'checkDigits' | 'nidTaken';

export const idFieldLabels: Record<IdField, string> = {
  documentNumber: 'Numri i dokumentit nuk përputhet me kartën',
  nid: 'Numri personal nuk përputhet me kartën',
  firstName: 'Emri në kartë ndryshon nga emri i llogarisë',
  lastName: 'Mbiemri në kartë ndryshon nga mbiemri i llogarisë',
  expired: 'Karta e identitetit ka skaduar',
  checkDigits: 'Të dhënat në kartë nuk u lexuan qartë',
  nidTaken: 'Ky numër personal është i lidhur me një llogari tjetër',
};

export interface MeResponse {
  id: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  fatherName: string;
  lastName: string;
  phone: string;
  idStatus: IdStatus;
  /** A kërkohet verifikimi i kartës së identitetit (mund të çaktivizohet nga konfigurimi) */
  idCheckRequired: boolean;
  /** Njoftimet e palexuara në llogari */
  unreadNotifications: number;
  /** Kur mund të kërkohet një kod i ri (vetëm kur email-i nuk është konfirmuar) */
  codeResendAvailableAt: string | null;
  /** Email-i i ri që pret konfirmimin me kod */
  pendingEmail: string | null;
  /** Numri i kartës së identitetit të verifikuar */
  idDocumentNumber: string | null;
}

/** Njoftim në llogarinë e qytetarit (p.sh. përgjigjja është gati) */
export interface CitizenNotificationItem {
  id: string;
  text: string;
  requestId: string | null;
  requestCode: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface PublicConfig {
  idCheckRequired: boolean;
}

/** Llogaria mund të përdoret: email-i i konfirmuar dhe, nëse kërkohet, karta e dërguar */
export function citizenReady(me: MeResponse): boolean {
  if (!me.emailVerified) return false;
  if (!me.idCheckRequired) return true;
  return me.idStatus === 'E_VERIFIKUAR' || me.idStatus === 'PER_KONTROLL_MANUAL';
}

export interface IdVerificationResponse {
  id: string;
  status: 'NE_PERPUNIM' | 'PERFUNDUAR';
  result: IdCheckResult | null;
  mismatchedFields: IdField[];
  attemptsUsed: number;
  attemptsLeft: number;
  idStatus: IdStatus;
  /** Shpjegimi i punonjësit kur e refuzon kartën në kontrollin manual */
  reviewNote: string | null;
}

export interface ApiError {
  message: string;
  fieldErrors?: Record<string, string>;
}

export * from './messages';
export * from './requests';
export * from './staff';
export * from './i18n';
