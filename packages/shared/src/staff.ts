import { z } from 'zod';
import { emptyMessage } from './messages';
import type {
  BiographicForm,
  InvoiceStatus,
  Priority,
  RequestDocType,
  RequestAppeal,
  RequestStatus,
  ResponseFileType,
  ServiceType,
} from './requests';

/* ─────────────────────────────────────────────────────────────
   Paneli i punonjësit: rolet, skemat e veprimeve, përgjigjet e API-t
   ───────────────────────────────────────────────────────────── */

export type StaffRole = 'ADMIN' | 'INFORMACION' | 'SEKTORI';

export const STAFF_ROLES: StaffRole[] = ['ADMIN', 'INFORMACION', 'SEKTORI'];
const STAFF_ROLE_ENUM = ['ADMIN', 'INFORMACION', 'SEKTORI'] as const;

export const staffRoleLabels: Record<StaffRole, string> = {
  ADMIN: 'Superadmin',
  INFORMACION: 'Informacioni',
  SEKTORI: 'Sektori i Shërbimit ndaj Qytetarëve',
};

/** Institucionet ku punojnë specialistët; një kërkesë mund t'u dërgohet disa prej tyre */
export const INSTITUTION_ENUM = ['AQSH', 'ASHV_TIRANE', 'ASHV_FIER', 'ASHV_LEZHE', 'ASHV_ELBASAN', 'FA', 'MB'] as const;
export type Institution = (typeof INSTITUTION_ENUM)[number];
export const INSTITUTIONS: Institution[] = [...INSTITUTION_ENUM];
export const institutionLabels: Record<Institution, string> = {
  AQSH: 'AQSH',
  ASHV_TIRANE: 'ASHV Tiranë',
  ASHV_FIER: 'ASHV Fier',
  ASHV_LEZHE: 'ASHV Lezhë',
  ASHV_ELBASAN: 'ASHV Elbasan',
  FA: 'FA',
  MB: 'MB',
};
/** Emri i institucionit për t'u shfaqur (edhe për vlera të panjohura) */
export const institutionLabel = (i: string | null | undefined) => (i ? (institutionLabels[i as Institution] ?? i) : '');
export const institutionEnum = z.enum(INSTITUTION_ENUM);

/**
 * Kush bën çfarë. Superadmini (ADMIN) lejohet kudo, pa u shtuar këtu.
 * - payment: Informacioni: verifikon pagesat, printon kërkesën për protokoll, vendos fletët e përgjigjes,
 *   ngarkon përgjigjen e nënshkruar dhe shqyrton kartelat e rishikimit
 * - sector: Sektori i Shërbimit ndaj Qytetarëve: shkarkon kërkesën dhe ua dërgon me email atyre që e zgjidhin
 */
export const ROLE_GROUPS = {
  payment: ['INFORMACION'],
  sector: ['SEKTORI'],
} satisfies Record<string, StaffRole[]>;
export type RoleGroup = keyof typeof ROLE_GROUPS;

export const can = (roles: StaffRole[], group: RoleGroup) =>
  roles.includes('ADMIN') || ROLE_GROUPS[group].some((r) => roles.includes(r));

/** Përgjigjja: madhësia e skedarëve dhe sa materiale lejohen */
export const RESPONSE_FILE_MAX_BYTES = 20 * 1024 * 1024;
export const RESPONSE_MATERIALS_MAX = 30;

/** Çfarë bën secili rol, siç shfaqet te faqja e punonjësve */
export const staffRoleDescriptions: Record<StaffRole, string> = {
  ADMIN: 'Çdo veprim në sistem, menaxhimi i punonjësve dhe auditimi i veprimeve.',
  INFORMACION:
    'Verifikon pagesat, printon kërkesën për protokoll, vendos numrin e fletëve të përgjigjes, ngarkon përgjigjen e nënshkruar dhe shqyrton kartelat e rishikimit.',
  SEKTORI:
    'Merr kërkesat e pranuara, i shkarkon dhe ua dërgon me email punonjësve që i zgjidhin. Sheh gjendjen e çdo kërkese.',
};

export const STAFF_PASSWORD_MIN = 8;

const personName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, emptyMessage(label))
    .min(2, `${label} duhet të ketë të paktën 2 shkronja`)
    .max(60, 'Maksimumi 60 karaktere');

/** Superadmini krijon ose ndryshon një punonjës */
export const staffMemberSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, emptyMessage('Email'))
      .email('Adresa e email-it nuk është e saktë')
      .max(120),
    firstName: personName('Emri'),
    lastName: personName('Mbiemri'),
    roles: z
      .array(z.enum(STAFF_ROLE_ENUM))
      .min(1, 'Zgjidhni të paktën një rol')
      .transform((r) => [...new Set(r)]),
    institution: institutionEnum.nullable().default(null),
  })
  .transform((v) => ({ ...v, institution: null }));
export type StaffMemberInput = z.input<typeof staffMemberSchema>;

/** Punonjësi ndryshon fjalëkalimin e vet (edhe të përkohshmin, në hyrjen e parë) */
export const changePasswordSchema = z
  .object({
    current: z.string().min(1, emptyMessage('Fjalëkalimi aktual')),
    next: z
      .string()
      .min(1, emptyMessage('Fjalëkalimi i ri'))
      .min(STAFF_PASSWORD_MIN, `Të paktën ${STAFF_PASSWORD_MIN} karaktere`)
      .max(200)
      .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), 'Përdorni shkronja dhe shifra'),
    repeat: z.string().min(1, emptyMessage('Përsëritja e fjalëkalimit')),
  })
  .refine((v) => v.next === v.repeat, { path: ['repeat'], message: 'Fjalëkalimet nuk përputhen' })
  .refine((v) => v.next !== v.current, { path: ['next'], message: 'Zgjidhni një fjalëkalim të ri, jo të njëjtin' });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export interface StaffMember {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: StaffRole[];
  institution: Institution | null;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Fjalëkalimi i përkohshëm shfaqet vetëm një herë, te superadmini */
export interface StaffMemberSaved {
  member: StaffMember;
  tempPassword?: string;
}

export const staffLoginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, emptyMessage('Email')).email('Adresa e email-it nuk është e saktë'),
  password: z.string().min(1, emptyMessage('Fjalëkalimi')),
});
export type StaffLoginInput = z.infer<typeof staffLoginSchema>;

/** Hapi i dytë i hyrjes: kodi me email */
export const STAFF_CODE_TTL_MINUTES = 10;
export const STAFF_CODE_MAX_ATTEMPTS = 5;
export const STAFF_CODE_MAX_SENDS = 5;
export interface StaffLoginChallenge {
  twoFactor: true;
  /** Email-i i maskuar, p.sh. an***@arkiva.gov.al */
  sentTo: string;
  resendAvailableAt: string;
}
export type StaffLoginResult = StaffMe | StaffLoginChallenge;
export const isLoginChallenge = (r: StaffLoginResult): r is StaffLoginChallenge => 'twoFactor' in r;

const message = (min: number, label: string, name: string) =>
  z
    .string()
    .trim()
    .min(1, emptyMessage(name))
    .min(min, `Shkruani ${label} (të paktën ${min} karaktere)`)
    .max(2000, 'Maksimumi 2000 karaktere');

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

/** Fletët e përgjigjes që qytetari paguan para se të marrë përgjigjen; 0 = pa fletë */
export const responsePagesSchema = z.object({
  pages: z.coerce
    .number({ invalid_type_error: 'Shkruani numrin e fletëve' })
    .int('Numri i fletëve është numër i plotë')
    .min(0, 'Numri i fletëve nuk mund të jetë negativ')
    .max(5000, 'Maksimumi 5000 fletë'),
});
export type ResponsePagesInput = z.input<typeof responsePagesSchema>;

/** Mesazh për qytetarin: refuzim mandati, kthim për plotësim, refuzim kërkese */
export const staffMessageSchema = z.object({
  message: message(10, 'shpjegimin për qytetarin', 'Shpjegimi për qytetarin'),
});
export type StaffMessageInput = z.infer<typeof staffMessageSchema>;

/* ───────────── Radhët e kërkesave ───────────── */

export type QueueTab =
  | 'te-gjitha'
  | 'verifikim'
  | 'pret-pagesen'
  | 'plotesim'
  | 'te-sektori'
  | 'pagese-pergjigje'
  | 'pret-pergjigjen'
  | 'rishikime'
  | 'perfunduar'
  | 'refuzuar';

/** Menutë e faqes së kërkesave; superadmini i sheh të gjitha */
export const QUEUE_TABS: { key: QueueTab; label: string; roles: StaffRole[] }[] = [
  { key: 'te-gjitha', label: 'Të gjitha', roles: ['INFORMACION', 'SEKTORI'] },
  { key: 'verifikim', label: 'Verifikim pagese', roles: ['INFORMACION'] },
  { key: 'pret-pagesen', label: 'Në pritje të pagesës', roles: ['INFORMACION'] },
  // Pagesa u konfirmua: kërkesa është te Sektori derisa Informacioni të vendosë fletët e përgjigjes
  { key: 'te-sektori', label: 'Te Sektori', roles: ['INFORMACION', 'SEKTORI'] },
  { key: 'plotesim', label: 'Për plotësim dokumentesh', roles: ['INFORMACION', 'SEKTORI'] },
  { key: 'pagese-pergjigje', label: 'Pagesa e kopjeve', roles: ['INFORMACION'] },
  // Fletët u paguan (ose nuk ka): pritet përgjigjja e nënshkruar
  { key: 'pret-pergjigjen', label: 'Pret përgjigjen e nënshkruar', roles: ['INFORMACION'] },
  { key: 'rishikime', label: 'Rishikime', roles: ['INFORMACION'] },
  { key: 'perfunduar', label: 'Përfunduar', roles: ['INFORMACION', 'SEKTORI'] },
  { key: 'refuzuar', label: 'Refuzuar', roles: ['INFORMACION'] },
];

export const queueTabsFor = (roles: StaffRole[]) =>
  QUEUE_TABS.filter((t) => roles.includes('ADMIN') || t.roles.some((r) => roles.includes(r)));

/** Sektori e sheh menunë e kërkesave të veta si "Për trajtim" */
export const queueTabLabel = (t: { key: QueueTab; label: string }, roles?: StaffRole[]) =>
  t.key === 'te-sektori' && roles?.length === 1 && roles[0] === 'SEKTORI' ? 'Për trajtim' : t.label;

/** Menuja që hapet e para, sipas rolit */
export function defaultQueueTab(roles: StaffRole[]): QueueTab {
  if (roles.includes('ADMIN')) return 'te-gjitha';
  if (roles.includes('INFORMACION')) return 'verifikim';
  if (roles.includes('SEKTORI')) return 'te-sektori';
  return 'te-gjitha';
}

export const staffNoteSchema = z.object({ text: message(2, 'shënimin', 'Shënimi') });

/* ───────────── Përgjigjet ───────────── */

export interface StaffMe {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: StaffRole[];
  institution: Institution | null;
  unreadNotifications: number;
  /** Duhet të vendosë fjalëkalimin e vet para se të punojë */
  mustChangePassword: boolean;
}

export interface StaffNotificationItem {
  id: string;
  text: string;
  requestId: string | null;
  requestCode: string | null;
  readAt: string | null;
  createdAt: string;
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
  /** Institucionet e raundit aktual; done = specialisti ka dërguar përgjigjen */
  institutions: { institution: Institution; done: boolean }[];
  /** Kërkesa po trajtohet sërish pas një kartele rishikimi */
  appealForwarded: boolean;
  /** Kur e shkarkoi kërkesën Sektori */
  sectorDownloadedAt: string | null;
}

export interface StaffQueueResponse {
  rows: StaffRequestRow[];
  counts: Partial<Record<QueueTab, number>>;
}

export interface StaffDocument {
  id: string;
  type: RequestDocType | 'MANDAT_PAGESE' | 'KARTE_ID_PARA' | 'KARTE_ID_MBRAPA' | 'KARTE_ID_SELFIE';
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
  /** Shënim i brendshëm, p.sh. arsyeja e kthimit nga përgjegjësi; qytetari nuk e sheh */
  internalNote: string | null;
  actor: string;
  createdAt: string;
}

export interface StaffResponseFile {
  id: string;
  type: ResponseFileType | 'PERGJIGJE_SPECIALISTI';
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  createdAt: string;
}

export interface StaffResponse {
  id: string;
  preparedBy: string | null;
  submittedAt: string | null;
  returnedAt: string | null;
  returnReason: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  version: number;
  coverLetter: StaffResponseFile | null;
  materials: StaffResponseFile[];
}

/** Pjesa e një institucioni në kërkesë */
export interface StaffAssignment {
  id: string;
  institution: Institution;
  round: number;
  pages: number | null;
  submittedAt: string | null;
  submittedBy: string | null;
  files: StaffResponseFile[];
}

export interface StaffNote {
  id: string;
  text: string;
  author: string;
  createdAt: string;
}

export interface StaffInvoice {
  id: string;
  referenceCode: string;
  amountLek: number;
  pages: number | null;
  status: InvoiceStatus;
  issuedAt: string;
  slip: StaffDocument | null;
  slipUploadedAt: string | null;
  bankName: string | null;
  bankTransactionNr: string | null;
  payerName: string | null;
  paidAmountLek: number | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  rejectionNote: string | null;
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
  response: StaffResponse | null;
  /** Institucionet e raundit aktual (raundi > 1 pas ankimit) */
  assignments: StaffAssignment[];
  round: number;
  form: BiographicForm;
  /** Karta dhe numri i dokumentit nga regjistrimi: i sheh Informacioni (verifikon kërkuesin) dhe superadmini */
  account: { idDocumentNumber: string | null; idCardId: string | null } | null;
  /** Vetëm për superadminin; për rolet e tjera null */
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
    idSelfieId: string | null;
  } | null;
  documents: StaffDocument[];
  invoice: StaffInvoice | null;
  /** Fletët e përgjigjes: 0 kur nuk ka fletë për t'u paguar; null kur ende nuk janë vendosur */
  pagesFound: number | null;
  /** Fatura e fletëve të përgjigjes */
  pagesInvoice: StaffInvoice | null;
  /** Kartela e fundit e rishikimit nga qytetari */
  appeal: (RequestAppeal & { decidedBy: string | null }) | null;
  /** Kartela e rishikimit u pranua: kërkesa trajtohet sërish nga Sektori */
  appealForwarded: boolean;
  /** Kur e shkarkoi kërkesën Sektori, dhe kush */
  sectorDownloadedAt: string | null;
  sectorDownloadedBy: string | null;
  history: StaffHistoryEntry[];
  notes: StaffNote[];
}

/* ───────────── Auditimi: veprimet e punonjësve (superadmin) ───────────── */

export const auditActionLabels: Record<string, string> = {
  STAFF_LOGIN: 'Hyrje në panel',
  STAFF_LOGIN_FAILED: 'Hyrje e dështuar',
  STAFF_2FA_SENT: 'Iu dërgua kodi i hyrjes',
  STAFF_2FA_FAILED: 'Kod hyrjeje i gabuar',
  STAFF_LOGOUT: 'Dalje nga paneli',
  STAFF_CREATED: 'Krijoi punonjës',
  STAFF_UPDATED: 'Ndryshoi punonjës',
  STAFF_ACTIVATED: 'Aktivizoi punonjës',
  STAFF_DEACTIVATED: 'Çaktivizoi punonjës',
  STAFF_PASSWORD_RESET: 'Rivendosi fjalëkalimin e punonjësit',
  STAFF_PASSWORD_CHANGED: 'Ndryshoi fjalëkalimin e vet',
  DOCUMENT_VIEWED: 'Hapi një dokument',
  DOSSIER_DOWNLOADED: 'Printoi / shkarkoi dosjen',
  PAYMENT_CONFIRMED: 'Konfirmoi pagesën',
  PAGES_INVOICE_ISSUED: 'Lëshoi faturën për kopjet',
  PAGES_SET: 'Shënoi përgjigje pa fletë për pagesë',
  REQUEST_DOWNLOADED: 'Shkarkoi kërkesën',
  RESPONSE_READY: 'Shënoi përgjigjen si gati',
  PAGES_PAYMENT_CONFIRMED: 'Konfirmoi pagesën për kopjet',
  PAYMENT_SLIP_REJECTED: 'Refuzoi mandatin',
  REQUEST_FORWARDED: 'Caktoi specialistët për kërkesën',
  SPECIALIST_SUBMITTED: 'Dërgoi përgjigjen e institucionit',
  SPECIALIST_REOPENED: 'Rihapi përgjigjen e institucionit',
  REQUEST_RETURNED: 'Ktheu kërkesën për plotësim',
  REQUEST_REJECTED: 'Refuzoi kërkesën',
  NOTE_ADDED: 'Shtoi shënim',
  RESPONSE_FILE_UPLOADED: 'Ngarkoi skedar përgjigjeje',
  RESPONSE_FILE_REMOVED: 'Hoqi skedar përgjigjeje',
  RESPONSE_SENT: 'I dërgoi përgjigjen qytetarit',
  APPEAL_REJECTED: 'Nuk e pranoi kartelën e rishikimit',
  APPEAL_ESCALATED: 'Ia kaloi ankimin Përgjegjësit të sektorit',
  APPEAL_FORWARDED: 'Pranoi kartelën e rishikimit',
  APPEAL_PRINTED: 'Printoi kartelën e rishikimit',
  ID_APPROVED: 'Miratoi kartën e identitetit',
  ID_REJECTED: 'Refuzoi kartën e identitetit',
  REQUEST_SUBMITTED: 'Qytetari dërgoi kërkesën',
  REQUEST_RESUBMITTED: 'Qytetari ridërgoi kërkesën',
  TRANSLATION_UPDATED: 'Ndryshoi një përkthim',
};

export interface AuditEntry {
  id: string;
  createdAt: string;
  actorType: 'QYTETAR' | 'PUNONJES' | 'SISTEM';
  actor: string | null;
  action: string;
  entityType: string;
  entityId: string;
  /** Kur veprimi lidhet me një kërkesë */
  request: { id: string; code: string | null } | null;
  ip: string | null;
  details: string | null;
}

export interface AuditPage {
  entries: AuditEntry[];
  /** Kursori për faqen tjetër, ose null në fund */
  next: string | null;
  staff: { id: string; name: string }[];
}
