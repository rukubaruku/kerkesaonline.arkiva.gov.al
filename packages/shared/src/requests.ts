import { z } from 'zod';

/* ─────────────────────────────────────────────────────────────
   Kërkesat: listat, tarifat dhe rregullat e formularit biografik.
   Të njëjtat kontrolle përdoren në portal (gjatë plotësimit)
   dhe në API (në dërgim), që rezultati të jetë gjithmonë i njëjtë.
   ───────────────────────────────────────────────────────────── */

export type ServiceType = 'BIOGRAFIKE' | 'PRONESORE';
export type Priority = 'NORMAL' | 'PERSHPEJTUAR';
export type RequestStatus =
  | 'DRAFT'
  | 'PRET_PAGESEN'
  | 'NE_VERIFIKIM'
  | 'PER_PLOTESIM'
  | 'REFUZUAR'
  | 'NE_KERKIM'
  | 'PRET_FOTOKOPJET'
  | 'NE_NENSHKRIM'
  | 'PERFUNDUAR'
  | 'RISHIKIM';

export const requestStatusLabels: Record<RequestStatus, string> = {
  DRAFT: 'Draft',
  PRET_PAGESEN: 'Pret pagesën',
  NE_VERIFIKIM: 'Në verifikim',
  PER_PLOTESIM: 'Për plotësim',
  REFUZUAR: 'E refuzuar',
  NE_KERKIM: 'Në kërkim',
  PRET_FOTOKOPJET: 'Pret pagesën e fotokopjeve',
  NE_NENSHKRIM: 'Në nënshkrim',
  PERFUNDUAR: 'E përfunduar',
  RISHIKIM: 'Në rishikim',
};

export const serviceLabels: Record<ServiceType, string> = {
  BIOGRAFIKE: 'Të dhëna biografike',
  PRONESORE: 'Të dhëna pronësore',
};

/** Tarifat sipas planit. API-ja i merr nga tabela FeeConfig kur ka vlera aty. */
export const FEES: Record<ServiceType, Record<Priority, number> & { copy: number }> = {
  BIOGRAFIKE: { NORMAL: 500, PERSHPEJTUAR: 4000, copy: 50 },
  PRONESORE: { NORMAL: 1500, PERSHPEJTUAR: 10000, copy: 100 },
};

export const REVIEW_WINDOW_WORK_DAYS = 15;
export const MAX_DRAFTS = 10;
export const REQUEST_DOC_MAX_BYTES = 10 * 1024 * 1024;
export const REQUEST_DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const REQUEST_DOCS_MAX = 20;

export const formatLek = (n: number) => `${n.toLocaleString('de-DE')} lekë`;

/** Afati i përgjigjes, si tekst për qytetarin */
export function deadlineText(service: ServiceType, priority: Priority, onlySchool = false) {
  if (priority === 'NORMAL') return '23 ditë pune';
  if (service === 'PRONESORE') return '5 ditë pune';
  return onlySchool ? '24 orë' : '3 ditë pune';
}

/* ───────────── Listat ───────────── */

export const COUNTIES = [
  'Berat',
  'Dibër',
  'Durrës',
  'Elbasan',
  'Fier',
  'Gjirokastër',
  'Korçë',
  'Kukës',
  'Lezhë',
  'Shkodër',
  'Tiranë',
  'Vlorë',
] as const;

export type ApplicantRole = 'KERKUES' | 'I_AUTORIZUAR';
export type BiographicRelation = 'VETE_PERSONI' | 'PRIND' | 'GJYSH' | 'STERGJYSH' | 'KATRAGJYSH';

export const biographicRelations: { value: BiographicRelation; label: string }[] = [
  { value: 'VETE_PERSONI', label: 'Vetë personi' },
  { value: 'PRIND', label: 'Prind (nëna ose babai)' },
  { value: 'GJYSH', label: 'Gjysh / gjyshe' },
  { value: 'STERGJYSH', label: 'Stërgjysh / stërgjyshe' },
  { value: 'KATRAGJYSH', label: 'Katragjysh / katragjyshe' },
];

export const personalDocLabels = {
  PAGEZIM: 'Akt pagëzimi / lindjeje',
  MARTESE: 'Akt martese',
  VDEKJE: 'Akt vdekjeje',
  NDRYSHIM_EMRI: 'Ndryshim emri / mbiemri',
  NDARJE_TRUNGU: 'Ndarje trungu familjar',
  ADOPTIM_KUJDESTARI: 'Adoptim / kujdestari',
  E_DREJTE_BANIMI: 'E drejtë banimi',
} as const;
export type PersonalDocType = keyof typeof personalDocLabels;

export const schoolLevelLabels = {
  CIKLI_FILLOR: 'Cikli fillor / 8-vjeçare',
  I_MESEM: 'I mesëm',
  I_LARTE: 'I lartë',
} as const;
export type SchoolLevel = keyof typeof schoolLevelLabels;

export const schoolModeLabels = {
  ME_SHKEPUTJE: 'Me shkëputje',
  PA_SHKEPUTJE: 'Pa shkëputje',
} as const;
export type SchoolMode = keyof typeof schoolModeLabels;

export const persecutionLabels = {
  BURGIM: 'Burgim',
  DENIM: 'Dënim',
  KULAK: 'Kulak',
  FALJE: 'Falje',
} as const;
export type PersecutionType = keyof typeof persecutionLabels;

export const veteranLabels = {
  MEDALJE_TITUJ_DEKORATA: 'Medalje, tituj, dekorata',
  DESHMOR_DENUAR_PARTIZAN_VETERAN: 'Dëshmor, i dënuar, partizan, veteran',
} as const;
export type VeteranType = keyof typeof veteranLabels;

/** Dokumentet që qytetari ngarkon te një kërkesë */
export const requestDocLabels = {
  TRUNG_FAMILJAR: 'Certifikata e trungut familjar',
  AKT_TRASHEGIMIE: 'Akti i trashëgimisë',
  PROKURE: 'Prokura',
  NDRYSHIM_GJENERALITETESH: 'Dokumenti i ndryshimit të gjeneraliteteve',
  FLETE_SHTESE: 'Fletë shtesë',
} as const;
export type RequestDocType = keyof typeof requestDocLabels;
export const REQUEST_DOC_TYPE_KEYS = Object.keys(requestDocLabels) as [RequestDocType, ...RequestDocType[]];

const keysOf = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

/* ───────────── Formulari biografik ───────────── */

const CURRENT_YEAR = new Date().getFullYear();
const text = (max: number) => z.string().trim().max(max, `Maksimumi ${max} karaktere`).default('');
const year = z
  .union([z.number().int(), z.null()])
  .default(null)
  .refine((v) => v === null || (v >= 1850 && v <= CURRENT_YEAR), `Viti duhet të jetë nga 1850 deri në ${CURRENT_YEAR}`);
const list = <T extends [string, ...string[]]>(values: T) => z.array(z.enum(values)).max(values.length).default([]);

export const workPeriodSchema = z.object({
  institution: text(190),
  fromYear: year,
  toYear: year,
});
export type WorkPeriodInput = z.input<typeof workPeriodSchema>;

/**
 * Forma e plotë e kërkesës biografike, siç ruhet si draft.
 * Kjo skemë kontrollon vetëm formatin; plotësia kontrollohet nga `biographicIssues` në dërgim.
 */
export const biographicFormSchema = z.object({
  priority: z.enum(['NORMAL', 'PERSHPEJTUAR']).nullable().default(null),

  // Seksioni I: kërkuesi. Kur aplikohet me prokurë, këtu shkruhet personi që ka dhënë prokurën.
  applicantRole: z.enum(['KERKUES', 'I_AUTORIZUAR']).default('KERKUES'),
  applicantFirstName: text(60),
  applicantFatherName: text(60),
  applicantLastName: text(60),
  applicantPhone: text(30),
  applicantAddress: text(190),

  // Seksioni II: lidhja dhe personi për të cilin kërkohen të dhënat
  relation: z.enum(['VETE_PERSONI', 'PRIND', 'GJYSH', 'STERGJYSH', 'KATRAGJYSH']).nullable().default(null),
  subjectFirstName: text(60),
  subjectFatherName: text(60),
  subjectLastName: text(60),
  hasNameChange: z.boolean().default(false),

  // Seksioni III: të dhënat që kërkohen
  county: z.union([z.enum(COUNTIES), z.literal('')]).default(''),
  cityOrVillage: text(120),

  personalDocs: list(keysOf(personalDocLabels)),
  personalDocsPeriod: text(60),

  schoolLevels: list(keysOf(schoolLevelLabels)),
  schoolMode: z.enum(keysOf(schoolModeLabels)).nullable().default(null),
  schoolName: text(190),
  schoolBranch: text(120),
  schoolPeriod: text(60),
  registryNumber: text(40),
  studyRightGrant: z.boolean().default(false),

  workPeriods: z.array(workPeriodSchema).max(30, 'Maksimumi 30 rreshta').default([]),
  appointmentDismissal: z.boolean().default(false),
  appointmentExactDate: z.boolean().default(true),
  appointmentDate: z
    .string()
    .default('')
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data nuk është e saktë'),
  appointmentFromYear: year,
  appointmentToYear: year,

  persecution: list(keysOf(persecutionLabels)),
  persecutionPeriod: text(60),

  veteran: list(keysOf(veteranLabels)),

  notes: text(2000),
  acceptedRules: z.boolean().default(false),
});

export type BiographicForm = z.output<typeof biographicFormSchema>;
export type BiographicFormInput = z.input<typeof biographicFormSchema>;
export const emptyBiographicForm = (): BiographicForm => biographicFormSchema.parse({});

export const APPOINTMENT_MAX_YEARS = 5;

/** Hapat e formularit: çdo gabim i përket hapit ku shfaqet fusha */
export type BiographicStep = 'kerkuesi' | 'te-dhenat' | 'dokumentet' | 'permbledhja';

export const stepOfField = (field: string): BiographicStep => {
  if (field.startsWith('doc.')) return 'dokumentet';
  if (field === 'priority' || field === 'acceptedRules') return 'permbledhja';
  if (/^(applicant|relation|subject|hasNameChange)/.test(field)) return 'kerkuesi';
  return 'te-dhenat';
};

const hasObject = (f: BiographicForm) =>
  f.personalDocs.length > 0 ||
  f.schoolLevels.length > 0 ||
  f.workPeriods.length > 0 ||
  f.appointmentDismissal ||
  f.persecution.length > 0 ||
  f.veteran.length > 0 ||
  f.notes.trim().length > 0;

/** Dokumentet e detyrueshme sipas përgjigjeve në formular */
export function requiredDocs(f: Pick<BiographicForm, 'relation' | 'applicantRole' | 'hasNameChange'>) {
  const docs: { key: 'lidhja' | 'prokura' | 'gjeneralitete'; types: RequestDocType[]; label: string; why: string }[] = [];
  if (f.relation && f.relation !== 'VETE_PERSONI')
    docs.push({
      key: 'lidhja',
      types: ['TRUNG_FAMILJAR', 'AKT_TRASHEGIMIE'],
      label: 'Certifikata e trungut familjar ose akti i trashëgimisë',
      why: 'Vërteton lidhjen tuaj me personin.',
    });
  if (f.applicantRole === 'I_AUTORIZUAR')
    docs.push({
      key: 'prokura',
      types: ['PROKURE'],
      label: 'Prokura',
      why: 'Aplikoni në emër të një personi tjetër.',
    });
  if (f.hasNameChange)
    docs.push({
      key: 'gjeneralitete',
      types: ['NDRYSHIM_GJENERALITETESH'],
      label: 'Dokumenti i ndryshimit të gjeneraliteteve',
      why: 'Vendim gjykate, vendim bashkie ose certifikatë që tregon ndryshimin.',
    });
  return docs;
}

/** Mesazhet kur një fushë e detyrueshme mungon */
const need: Record<string, string> = {
  applicantFirstName: 'Shkruani emrin e kërkuesit',
  applicantFatherName: 'Shkruani atësinë e kërkuesit',
  applicantLastName: 'Shkruani mbiemrin e kërkuesit',
  relation: 'Zgjidhni lidhjen me personin',
  subjectFirstName: 'Shkruani emrin e personit',
  subjectLastName: 'Shkruani mbiemrin e personit',
  county: 'Zgjidhni qarkun',
  cityOrVillage: 'Shkruani qytetin ose fshatin',
  schoolName: 'Shkruani emrin e shkollës',
  schoolPeriod: 'Shkruani vitet e shkollimit',
  priority: 'Zgjidhni llojin e shërbimit',
  acceptedRules: 'Duhet të konfirmoni rregullat',
};

/**
 * Kontrolli i plotë para dërgimit.
 * Kthen { fusha: mesazhi }; bosh do të thotë që kërkesa mund të dërgohet.
 * `docTypes`: llojet e dokumenteve të ngarkuara.
 */
export function biographicIssues(f: BiographicForm, docTypes: RequestDocType[] = []): Record<string, string> {
  const e: Record<string, string> = {};
  const req = (k: keyof BiographicForm) => {
    const v = f[k];
    if (v === null || v === '' || v === false || (typeof v === 'string' && !v.trim())) e[k] ??= need[k];
  };

  // Kërkuesi
  if (f.applicantRole === 'I_AUTORIZUAR') {
    req('applicantFirstName');
    req('applicantFatherName');
    req('applicantLastName');
  }

  // Lidhja dhe personi
  req('relation');
  if (f.relation !== 'VETE_PERSONI') {
    req('subjectFirstName');
    req('subjectLastName');
  }

  // Vendi
  req('county');
  req('cityOrVillage');

  // Objekti i kërkesës
  if (!hasObject(f)) e.objects = 'Zgjidhni të paktën një nga të dhënat që kërkoni';

  if (f.schoolLevels.length > 0) {
    req('schoolName');
    req('schoolPeriod');
  }

  f.workPeriods.forEach((w, i) => {
    if (!w.institution.trim()) e[`workPeriods.${i}.institution`] = 'Shkruani institucionin';
    if (w.fromYear === null) e[`workPeriods.${i}.fromYear`] = 'Shkruani vitin e fillimit';
    if (w.fromYear !== null && w.toYear !== null && w.toYear < w.fromYear)
      e[`workPeriods.${i}.toYear`] = 'Nuk mund të jetë para vitit të fillimit';
  });

  if (f.appointmentDismissal) {
    if (f.appointmentExactDate) {
      if (!f.appointmentDate) e.appointmentDate = 'Shkruani datën';
    } else if (f.appointmentFromYear === null) e.appointmentFromYear = 'Shkruani vitin e fillimit';
    else if (f.appointmentToYear === null) e.appointmentToYear = 'Shkruani vitin e mbarimit';
    else if (f.appointmentToYear < f.appointmentFromYear)
      e.appointmentToYear = 'Nuk mund të jetë para vitit të fillimit';
    else if (f.appointmentToYear - f.appointmentFromYear > APPOINTMENT_MAX_YEARS)
      e.appointmentToYear = `Periudha mund të jetë deri në ${APPOINTMENT_MAX_YEARS} vjet`;
  }

  // Dokumentet
  for (const d of requiredDocs(f)) {
    if (!d.types.some((t) => docTypes.includes(t))) e[`doc.${d.key}`] = `Ngarkoni: ${d.label.toLowerCase()}`;
  }

  // Shërbimi dhe konfirmimi
  req('priority');
  req('acceptedRules');
  return e;
}

/** Kur kërkohen vetëm dokumente shkollore, afati i përshpejtuar është 24 orë */
export const onlySchool = (f: BiographicForm) =>
  f.schoolLevels.length > 0 &&
  f.personalDocs.length === 0 &&
  f.workPeriods.length === 0 &&
  !f.appointmentDismissal &&
  f.persecution.length === 0 &&
  f.veteran.length === 0;

/* ───────────── Përgjigjet e API-t ───────────── */

export interface RequestDocument {
  id: string;
  type: RequestDocType;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export type InvoiceStatus = 'E_PAPAGUAR' | 'MANDAT_I_NGARKUAR' | 'E_KONFIRMUAR' | 'E_REFUZUAR';

export const invoiceStatusLabels: Record<InvoiceStatus, string> = {
  E_PAPAGUAR: 'E papaguar',
  MANDAT_I_NGARKUAR: 'Mandati në verifikim',
  E_KONFIRMUAR: 'E konfirmuar',
  E_REFUZUAR: 'Mandati u refuzua',
};

export interface RequestInvoice {
  referenceCode: string;
  amountLek: number;
  status: InvoiceStatus;
  issuedAt: string;
  /** Mandati i ngarkuar nga qytetari */
  slip: { id: string; originalName: string; uploadedAt: string } | null;
  /** Arsyeja kur punonjësi e refuzon mandatin */
  rejectionNote: string | null;
}

export interface RequestSummary {
  id: string;
  code: string | null;
  serviceType: ServiceType;
  status: RequestStatus;
  priority: Priority | null;
  subjectName: string;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}

export interface BiographicRequestDetail extends RequestSummary {
  form: BiographicForm;
  documents: RequestDocument[];
  invoice: RequestInvoice | null;
  /** Mesazhi i punonjësit për statusin aktual (p.sh. çfarë duhet plotësuar) */
  staffMessage: string | null;
  /** Kërkuesi kur aplikon vetë: të dhënat nga llogaria e verifikuar */
  account: { firstName: string; fatherName: string; lastName: string; phone: string; idVerified: boolean };
}

/* ───────────── Përmbledhja e të dhënave të kërkuara ───────────── */

const names = <T extends string>(list: T[], labels: Record<T, string>) => list.map((k) => labels[k]).join(', ');
const withPeriod = (s: string, period: string) => (period ? `${s} (${period})` : s);

/**
 * Të dhënat që kërkohen, si rreshta [etiketa, vlera].
 * `full`: për punonjësin, me të gjitha hollësitë dhe shënimet e plota.
 */
export function biographicObjectRows(v: BiographicForm, full = false): [string, string][] {
  const rows: [string, string][] = [];
  if (v.personalDocs.length)
    rows.push(['Dokumente personale', withPeriod(names(v.personalDocs, personalDocLabels), v.personalDocsPeriod)]);
  if (v.schoolLevels.length) {
    const parts = [names(v.schoolLevels, schoolLevelLabels), v.schoolName, v.schoolPeriod];
    if (full) parts.push(v.schoolBranch, v.schoolMode ? schoolModeLabels[v.schoolMode] : '', v.registryNumber && `amza ${v.registryNumber}`);
    if (v.studyRightGrant) parts.push('e drejtë studimi');
    rows.push(['Dokumente shkollore', parts.filter(Boolean).join(' · ')]);
  }
  if (v.workPeriods.length)
    rows.push(['Vite pune', v.workPeriods.map((w) => `${w.institution} (${w.fromYear ?? '?'}–${w.toYear ?? '…'})`).join('; ')]);
  if (v.appointmentDismissal)
    rows.push([
      'Emërim / largim / pushim',
      v.appointmentExactDate
        ? v.appointmentDate.split('-').reverse().join('.')
        : `${v.appointmentFromYear ?? '?'}–${v.appointmentToYear ?? '?'}`,
    ]);
  if (v.persecution.length)
    rows.push(['Ish të përndjekur', withPeriod(names(v.persecution, persecutionLabels), v.persecutionPeriod)]);
  if (v.veteran.length) rows.push(['Veteranë', names(v.veteran, veteranLabels)]);
  if (v.notes) rows.push(['Shënime', full || v.notes.length <= 140 ? v.notes : `${v.notes.slice(0, 140)}…`]);
  return rows;
}
