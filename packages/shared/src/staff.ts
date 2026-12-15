import { z } from 'zod';
import { emptyMessage } from './messages';
import type {
  BiographicForm,
  InvoiceStatus,
  Priority,
  RequestDocType,
  RequestStatus,
  ResponseFileType,
  ServiceType,
} from './requests';

/* ─────────────────────────────────────────────────────────────
   Paneli i punonjësit: rolet, skemat e veprimeve, përgjigjet e API-t
   ───────────────────────────────────────────────────────────── */

export type StaffRole = 'ADMIN' | 'INFORMACION' | 'SEKTORI' | 'PERGJEGJES';

export const STAFF_ROLES: StaffRole[] = ['ADMIN', 'INFORMACION', 'SEKTORI', 'PERGJEGJES'];

export const staffRoleLabels: Record<StaffRole, string> = {
  ADMIN: 'Superadmin',
  INFORMACION: 'Informacioni',
  SEKTORI: 'Sektori i shërbimit ndaj qytetarëve',
  PERGJEGJES: 'Përgjegjës i Sektorit',
};

/**
 * Kush bën çfarë. Superadmini (ADMIN) lejohet kudo, pa u shtuar këtu.
 * - payment: konfirmon pagesën, refuzon mandatin, verifikon kartat
 * - sector: merr kërkesën në shqyrtim, e kthen për plotësim, përgatit përgjigjen
 * - head: miraton ose kthen përgjigjen
 */
export const ROLE_GROUPS = {
  payment: ['INFORMACION'],
  sector: ['SEKTORI'],
  head: ['PERGJEGJES'],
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
  INFORMACION: 'Konfirmon ose refuzon pagesën, printon kërkesën, verifikon kartat e identitetit.',
  SEKTORI: 'Shqyrton kërkesat që i caktohen, kërkon materiale shtesë, përgatit përgjigjen.',
  PERGJEGJES: 'Cakton punonjësin për çdo kërkesë, miraton përgjigjen ose ia kthen me arsye.',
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
export const staffMemberSchema = z.object({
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
    .array(z.enum(['ADMIN', 'INFORMACION', 'SEKTORI', 'PERGJEGJES']))
    .min(1, 'Zgjidhni të paktën një rol')
    .transform((r) => [...new Set(r)]),
});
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
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  /** Kërkesat që ka aktualisht në shqyrtim */
  openRequests: number;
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

/** Arsyeja kur përgjegjësi e kthen përgjigjen te punonjësi */
export const staffReturnSchema = z.object({ message: message(5, 'arsyen e kthimit', 'Arsyeja e kthimit') });

/** Mesazh për qytetarin: refuzim mandati, kthim për plotësim, refuzim kërkese */
export const staffMessageSchema = z.object({
  message: message(10, 'shpjegimin për qytetarin', 'Shpjegimi për qytetarin'),
});
export type StaffMessageInput = z.infer<typeof staffMessageSchema>;

/** Përgjegjësi i kalon kërkesën një punonjësi të sektorit */
export const assignSchema = z.object({ staffId: z.string().uuid('Zgjidhni punonjësin') });
export type AssignInput = z.infer<typeof assignSchema>;

/** Punonjësi i sektorit që mund të caktohet, me numrin e kërkesave që ka në punë */
export interface StaffAssignee {
  id: string;
  name: string;
  open: number;
}

/* ───────────── Radhët e kërkesave ───────────── */

export type QueueTab =
  | 'te-gjitha'
  | 'te-reja'
  | 'verifikim'
  | 'pret-pagesen'
  | 'te-miat'
  | 'shqyrtim'
  | 'plotesim'
  | 'perfunduar'
  | 'refuzuar';

/** Menutë e faqes së kërkesave; superadmini i sheh të gjitha përveç "Të miat" */
export const QUEUE_TABS: { key: QueueTab; label: string; roles: StaffRole[] }[] = [
  { key: 'te-gjitha', label: 'Të gjitha', roles: ['PERGJEGJES'] },
  // Kërkesat me kartë dhe pagesë të verifikuara nga Informacioni, ende pa punonjës
  { key: 'te-reja', label: 'Të reja', roles: ['SEKTORI', 'PERGJEGJES'] },
  { key: 'verifikim', label: 'Mandat i ngarkuar', roles: ['INFORMACION', 'PERGJEGJES'] },
  { key: 'pret-pagesen', label: 'Në pritje të pagesës', roles: ['INFORMACION', 'PERGJEGJES'] },
  { key: 'te-miat', label: 'Të miat', roles: ['SEKTORI'] },
  // Punonjësi i sektorit sheh këtu edhe kërkesat e kolegëve, me emrin e atij që i ka marrë
  { key: 'shqyrtim', label: 'Në shqyrtim', roles: ['SEKTORI', 'PERGJEGJES'] },
  { key: 'plotesim', label: 'Për plotësim dokumentesh', roles: ['SEKTORI', 'PERGJEGJES'] },
  { key: 'perfunduar', label: 'Përfunduar', roles: ['SEKTORI', 'PERGJEGJES'] },
  { key: 'refuzuar', label: 'Refuzuar', roles: ['SEKTORI', 'PERGJEGJES'] },
];

export const queueTabsFor = (roles: StaffRole[]) =>
  QUEUE_TABS.filter((t) =>
    t.key === 'te-miat' ? roles.includes('SEKTORI') : roles.includes('ADMIN') || t.roles.some((r) => roles.includes(r)),
  );

/** Informacioni e sheh mandatin si punë për verifikim; të tjerët si gjendje të kërkesës */
export const queueTabLabel = (t: { key: QueueTab; label: string }, roles: StaffRole[]) =>
  t.key === 'verifikim' && roles.includes('INFORMACION') ? 'Verifikim pagese' : t.label;

/** Menuja që hapet e para, sipas rolit */
export function defaultQueueTab(roles: StaffRole[]): QueueTab {
  if (roles.includes('ADMIN') || roles.includes('PERGJEGJES')) return 'te-gjitha';
  if (roles.includes('SEKTORI')) return 'te-reja';
  return 'verifikim';
}

/** Punonjësi i sektorit (pa rol drejtues) sheh vetëm kërkesat e veta te të mbyllurat */
export const seesOnlyOwn = (roles: StaffRole[]) =>
  roles.includes('SEKTORI') && !roles.includes('PERGJEGJES') && !roles.includes('ADMIN');

export const staffNoteSchema = z.object({ text: message(2, 'shënimin', 'Shënimi') });

/** Miratimi manual i kartës: punonjësi konfirmon numrat që lexon në foto */
export const approveIdSchema = z.object({
  nid: z
    .string()
    .transform((v) => v.replace(/\s/g, '').toUpperCase())
    .refine((v) => v.length > 0, emptyMessage('Numri personal'))
    .refine((v) => !v || /^[A-Z]\d{8}[A-Z]$/.test(v), 'Numri personal ka formatin J00101001A'),
  documentNumber: z
    .string()
    .transform((v) => v.replace(/\s/g, '').toUpperCase())
    .refine((v) => v.length > 0, emptyMessage('Numri i dokumentit'))
    .refine((v) => !v || /^[A-Z0-9]{6,12}$/.test(v), 'Numri i dokumentit ka 6–12 shkronja ose shifra'),
  expiresOn: z
    .string()
    .min(1, emptyMessage('Data e skadencës'))
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data e skadencës nuk është e saktë')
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
  /** A kërkohet verifikimi i kartës së qytetarit */
  idCheck: boolean;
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
  assignee: string | null;
  /** Përgjegjësi e ka kthyer dhe punonjësi ende nuk e ka ridërguar */
  returned: boolean;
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
  type: ResponseFileType;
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
  coverLetter: StaffResponseFile | null;
  materials: StaffResponseFile[];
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
  assignee: { id: string; name: string } | null;
  response: StaffResponse | null;
  form: BiographicForm;
  citizenIdVerified: boolean;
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
  history: StaffHistoryEntry[];
  notes: StaffNote[];
}

export interface IdReview {
  verificationId: string;
  citizen: {
    id: string;
    name: string;
    firstName: string;
    fatherName: string;
    lastName: string;
    email: string;
    registeredAt: string;
  };
  typedDocumentNumber: string;
  /** Vetëm te verifikimet e vjetra (me selfie dhe lexim MRZ) */
  typedNid: string | null;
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
  selfieId: string | null;
  createdAt: string;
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
  PAGES_INVOICE_ISSUED: 'Lëshoi faturën për përgjigjen',
  PAGES_SET: 'Shënoi përgjigje pa fletë për pagesë',
  PAGES_PAYMENT_CONFIRMED: 'Konfirmoi pagesën për përgjigjen',
  PAYMENT_SLIP_REJECTED: 'Refuzoi mandatin',
  REQUEST_TAKEN: 'Mori kërkesën në shqyrtim',
  REQUEST_ASSIGNED: 'Caktoi punonjësin për kërkesën',
  REQUEST_RELEASED: 'Liroi kërkesën',
  REQUEST_RETURNED: 'Ktheu kërkesën për plotësim',
  REQUEST_REJECTED: 'Refuzoi kërkesën',
  NOTE_ADDED: 'Shtoi shënim',
  RESPONSE_FILE_UPLOADED: 'Ngarkoi skedar përgjigjeje',
  RESPONSE_FILE_REMOVED: 'Hoqi skedar përgjigjeje',
  RESPONSE_SUBMITTED: 'Dërgoi përgjigjen për miratim',
  RESPONSE_APPROVED: 'Miratoi përgjigjen',
  RESPONSE_RETURNED: 'Ktheu përgjigjen për shqyrtim',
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
