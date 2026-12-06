import { z } from 'zod';
import type {
  BiographicForm,
  InvoiceStatus,
  Priority,
  RequestDocType,
  RequestStatus,
  ServiceType,
} from './requests';

/* ─────────────────────────────────────────────────────────────
   Paneli i punonjësit: rolet, skemat e veprimeve, përgjigjet e API-t
   ───────────────────────────────────────────────────────────── */

export type StaffRole = 'ADMIN' | 'PRANUES' | 'KERKIM' | 'NENSHKRUES';

export const staffRoleLabels: Record<StaffRole, string> = {
  ADMIN: 'Administrator',
  PRANUES: 'Pranues',
  KERKIM: 'Kërkim',
  NENSHKRUES: 'Nënshkrues',
};

/** Rolet që verifikojnë pagesat, dokumentet dhe kartat e identitetit */
export const RECEPTION_ROLES: StaffRole[] = ['ADMIN', 'PRANUES'];

export const staffLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Adresa e email-it nuk është e saktë'),
  password: z.string().min(1, 'Shkruani fjalëkalimin'),
});
export type StaffLoginInput = z.infer<typeof staffLoginSchema>;

const message = (min: number, label: string) =>
  z.string().trim().min(min, `Shkruani ${label} (të paktën ${min} karaktere)`).max(2000, 'Maksimumi 2000 karaktere');

/** Konfirmimi i pagesës: punonjësi e kontrollon mandatin me sy; të dhënat e bankës janë opsionale */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);
export const confirmPaymentSchema = z.object({
  bankName: optionalText(120),
  bankTransactionNr: optionalText(80),
  payerName: optionalText(120),
  paidAmountLek: z.coerce.number().int('Shuma në lekë, pa presje').min(1).optional(),
});
export type ConfirmPaymentInput = z.input<typeof confirmPaymentSchema>;

/** Mesazh për qytetarin: refuzim mandati, kthim për plotësim, refuzim kërkese */
export const staffMessageSchema = z.object({ message: message(10, 'shpjegimin për qytetarin') });
export type StaffMessageInput = z.infer<typeof staffMessageSchema>;

export const staffNoteSchema = z.object({ text: message(2, 'shënimin') });

/** Miratimi manual i kartës: punonjësi konfirmon numrat që lexon në foto */
export const approveIdSchema = z.object({
  nid: z
    .string()
    .transform((v) => v.replace(/\s/g, '').toUpperCase())
    .refine((v) => /^[A-Z]\d{8}[A-Z]$/.test(v), 'Numri personal ka formatin J00101001A'),
  documentNumber: z
    .string()
    .transform((v) => v.replace(/\s/g, '').toUpperCase())
    .refine((v) => /^[A-Z0-9]{6,12}$/.test(v), 'Numri i dokumentit ka 6–12 shkronja ose shifra'),
  expiresOn: z
    .string()
    .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v), 'Shkruani datën e skadencës')
    .refine((v) => new Date(v) > new Date(), 'Karta ka skaduar'),
});
export type ApproveIdInput = z.input<typeof approveIdSchema>;

/* ───────────── Përgjigjet ───────────── */

export interface StaffMe {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: StaffRole[];
  pendingIdReviews: number;
}

export interface StaffRequestRow {
  id: string;
  code: string | null;
  serviceType: ServiceType;
  priority: Priority | null;
  status: RequestStatus;
  applicantName: string;
  subjectName: string;
  submittedAt: string | null;
  deadlineAt: string | null;
  invoiceStatus: InvoiceStatus | null;
  hasSlip: boolean;
}

export interface StaffQueueResponse {
  rows: StaffRequestRow[];
  counts: Partial<Record<RequestStatus, number>>;
}

export interface StaffDocument {
  id: string;
  type: RequestDocType | 'MANDAT_PAGESE' | 'KARTE_ID_PARA' | 'KARTE_ID_MBRAPA';
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface StaffHistoryEntry {
  id: string;
  fromStatus: RequestStatus | null;
  toStatus: RequestStatus;
  message: string | null;
  actor: string;
  createdAt: string;
}

export interface StaffNote {
  id: string;
  text: string;
  author: string;
  createdAt: string;
}

export interface StaffRequestDetail {
  id: string;
  code: string | null;
  serviceType: ServiceType;
  status: RequestStatus;
  priority: Priority | null;
  submittedAt: string | null;
  paymentConfirmedAt: string | null;
  deadlineAt: string | null;
  rejectionReason: string | null;
  form: BiographicForm;
  citizen: {
    id: string;
    name: string;
    email: string;
    phone: string;
    nid: string | null;
    idDocumentNumber: string | null;
    idStatus: string;
    idVerifiedAt: string | null;
    idFrontId: string | null;
    idBackId: string | null;
  };
  documents: StaffDocument[];
  invoice: {
    id: string;
    referenceCode: string;
    amountLek: number;
    status: InvoiceStatus;
    slip: StaffDocument | null;
    slipUploadedAt: string | null;
    bankName: string | null;
    bankTransactionNr: string | null;
    payerName: string | null;
    paidAmountLek: number | null;
    confirmedBy: string | null;
    confirmedAt: string | null;
    rejectionNote: string | null;
  } | null;
  history: StaffHistoryEntry[];
  notes: StaffNote[];
}

export interface IdReview {
  verificationId: string;
  citizen: { id: string; name: string; fatherName: string; email: string; registeredAt: string };
  typedDocumentNumber: string;
  typedNid: string;
  mrz: {
    documentNumber: string | null;
    nid: string | null;
    firstName: string | null;
    lastName: string | null;
    birthDate: string | null;
    expiresOn: string | null;
    checkDigitsValid: boolean | null;
  };
  result: string | null;
  mismatchedFields: string[];
  attempts: number;
  frontId: string | null;
  backId: string | null;
  createdAt: string;
}
