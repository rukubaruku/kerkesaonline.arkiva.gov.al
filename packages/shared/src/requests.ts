import { z } from 'zod';
import { emptyMessage } from './messages';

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
  | 'PRANUAR'
  | 'NE_SHQYRTIM'
  | 'NE_MIRATIM'
  | 'PERGJIGJE_GATI'
  | 'PRET_FOTOKOPJET'
  | 'PER_DERGIM'
  | 'PERFUNDUAR'
  | 'RISHIKIM';

export const requestStatusLabels: Record<RequestStatus, string> = {
  DRAFT: 'E padërguar',
  PRET_PAGESEN: 'Paguani tarifën',
  NE_VERIFIKIM: 'Pagesa në verifikim',
  PER_PLOTESIM: 'Plotësoni dokumentet',
  REFUZUAR: 'E refuzuar',
  PRANUAR: 'Në trajtim',
  NE_SHQYRTIM: 'Në shqyrtim',
  NE_MIRATIM: 'Në miratim',
  PERGJIGJE_GATI: 'Përgjigjja gati',
  PRET_FOTOKOPJET: 'Paguani për kopjet',
  PER_DERGIM: 'Përgjigjja po nënshkruhet',
  PERFUNDUAR: 'E përfunduar',
  RISHIKIM: 'Rishikim në shqyrtim',
};

/** Statuset siç i shohin punonjësit: tregojnë kush e ka kërkesën */
export const staffStatusLabels: Record<RequestStatus, string> = {
  ...requestStatusLabels,
  PRET_PAGESEN: 'Pret pagesën e tarifës',
  NE_VERIFIKIM: 'Mandati për verifikim',
  PER_PLOTESIM: 'Te qytetari për plotësim',
  PRANUAR: 'Te Sektori',
  NE_SHQYRTIM: 'Te Sektori',
  PRET_FOTOKOPJET: 'Pret pagesën për kopjet',
  PER_DERGIM: 'Pret përgjigjen e nënshkruar',
  RISHIKIM: 'Kartelë rishikimi për shqyrtim',
};

/** Mandati i kopjeve është ngarkuar dhe pret verifikimin e Informacionit */
export const pagesReviewLabel = { citizen: 'Pagesa për kopjet në verifikim', staff: 'Mandati i kopjeve për verifikim' };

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

/** Çmimi i një flete të përgjigjes (fotokopje), sipas llojit të kërkesës */
export const pagePrice = (service: ServiceType) => FEES[service].copy;
export const MAX_RESPONSE_PAGES = 5000;

export const formatLek = (n: number) => `${n.toLocaleString('de-DE')} lekë`;

/** Afati i shërbimit normal, në ditë pune */
export const NORMAL_WORK_DAYS: Record<ServiceType, number> = { BIOGRAFIKE: 15, PRONESORE: 23 };

/** Afati i përgjigjes, si tekst për qytetarin */
export function deadlineText(service: ServiceType, priority: Priority, onlySchool = false) {
  if (priority === 'NORMAL') return `${NORMAL_WORK_DAYS[service]} ditë pune`;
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
/** Te kërkesat pronësore pranohen edhe trashëgimtarët e tjerë dhe kërkesat për llogari të një institucioni */
export type RequestRelation = BiographicRelation | 'TRASHEGIMTAR_TJETER' | 'INSTITUCION';

/** Te kërkesat biografike pranohen vetëm vetë personi, prindi dhe gjyshi */
export const biographicRelations: { value: BiographicRelation; label: string }[] = [
  { value: 'VETE_PERSONI', label: 'Vetë personi' },
  { value: 'PRIND', label: 'Prind (nëna ose babai)' },
  { value: 'GJYSH', label: 'Gjysh / gjyshe' },
];

export const propertyRelations: { value: RequestRelation; label: string; desc?: string }[] = [
  ...biographicRelations,
  { value: 'STERGJYSH', label: 'Stërgjysh / stërgjyshe' },
  { value: 'KATRAGJYSH', label: 'Katragjysh / katragjyshe' },
  {
    value: 'TRASHEGIMTAR_TJETER',
    label: 'Trashëgimtar tjetër',
    desc: 'Me akt trashëgimie, kontratë dhurimi, pjesëtimi ose shitblerjeje, ose vendim gjykate.',
  },
  {
    value: 'INSTITUCION',
    label: 'Nuk jam trashëgimtar: ma kërkon një institucion shtetëror',
    desc: 'Dokumenti kërkohet për origjinën e pronës. Bashkëlidhni shkresën e institucionit.',
  },
];

export const relationLabel = (r: RequestRelation | null) => propertyRelations.find((x) => x.value === r)?.label ?? '';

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
/** Dokumentet personale që zgjidhen në formular; aktet e martesës dhe vdekjes mbeten vetëm te kërkesat e vjetra */
export const personalDocOptions = Object.fromEntries(
  Object.entries(personalDocLabels).filter(([k]) => k !== 'MARTESE' && k !== 'VDEKJE'),
) as Omit<typeof personalDocLabels, 'MARTESE' | 'VDEKJE'>;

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
  KARTE_IDENTITETI: 'Karta e identitetit e kërkuesit',
  CERTIFIKATE_FAMILJARE: 'Certifikatë familjare',
  TRUNG_FAMILJAR: 'Certifikatë trungu',
  CERTIFIKATE_MARTESE: 'Certifikatë martese',
  CERTIFIKATE_VDEKJE: 'Certifikatë vdekjeje',
  AKT_TRASHEGIMIE: 'Dëshmi trashëgimie',
  TESTAMENT: 'Testament',
  CERTIFIKATE: 'Certifikatë (familjare, martese, trungu, vdekje)',
  DOKUMENT_ZYRTAR: 'Dokument zyrtar që vërteton lidhjen me pronarin',
  PROKURE: 'Prokurë / autorizim',
  NDRYSHIM_GJENERALITETESH: 'Dokumenti i ndryshimit të gjeneraliteteve',
  KONTRATE: 'Kontratë dhurimi, pjesëtimi ose shitblerjeje',
  VENDIM_GJYKATE: 'Vendim gjykate',
  AKT_INSTITUCIONI: 'Shkresa e institucionit që kërkon origjinën e pronës',
  FLETE_SHTESE: 'Dokumente të tjera',
} as const;

/* ───────────── Kërkesa pronësore ───────────── */

export const propertyPeriodLabels = {
  PARA_1912: 'Para vitit 1912 (periudha osmane)',
  NGA_1912_DERI_1945: '1912–1945',
  PAS_1945: 'Pas vitit 1945',
} as const;
export type PropertyPeriod = keyof typeof propertyPeriodLabels;

export const propertyDocLabels = {
  LEJE_NDERTIMI: 'Leje ndërtimi',
  SHPRONESIM_SHTETEZIM: 'Vendim shpronësimi / shtetëzimi',
  AKT_NOTERIAL: 'Akt noterial',
  PRIVATIZIM: 'Dokumente privatizimi',
  KREDI: 'Kredi',
} as const;
export type PropertyDocType = keyof typeof propertyDocLabels;

export const previousIndicationLabels = {
  TE_GJITHA: 'Të gjitha',
  ASNJE: 'Asnjë',
  DISA: 'Disa, konkretisht',
} as const;
export type PreviousIndications = keyof typeof previousIndicationLabels;

/** Pas 1945 kërkimi bëhet për një periudhë deri në 5 vjet */
export const PROPERTY_PERIOD_MAX_YEARS = 5;
/** Çdo periudhë kërkimi në formularin biografik: deri në 5 vjet */
export const SEARCH_PERIOD_MAX_YEARS = 5;
export type RequestDocType = keyof typeof requestDocLabels;
export const REQUEST_DOC_TYPE_KEYS = Object.keys(requestDocLabels) as [RequestDocType, ...RequestDocType[]];

const keysOf = <T extends Record<string, string>>(o: T) =>
  Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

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
  /** Institucioni që ka dhënë emërimin */
  appointedBy: text(190),
  /** Qyteti ose fshati */
  place: text(120),
  fromYear: year,
  toYear: year,
});
export type WorkPeriodInput = z.input<typeof workPeriodSchema>;

/** Treguesi arkivor nga një kërkesë e mëparshme: Fondi, Viti, Dosja, fleta */
export const indicationSchema = z.object({
  fond: text(20),
  year: text(20),
  file: text(20),
  sheet: text(20),
});
export type ArchiveIndicationInput = z.input<typeof indicationSchema>;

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
  relation: z
    .enum(['VETE_PERSONI', 'PRIND', 'GJYSH', 'STERGJYSH', 'KATRAGJYSH', 'TRASHEGIMTAR_TJETER', 'INSTITUCION'])
    .nullable()
    .default(null),
  subjectFirstName: text(60),
  subjectFatherName: text(60),
  subjectLastName: text(60),
  hasNameChange: z.boolean().default(false),

  // Seksioni III: të dhënat që kërkohen
  county: z.union([z.enum(COUNTIES), z.literal('')]).default(''),
  cityOrVillage: text(120),

  personalDocs: list(keysOf(personalDocLabels)),
  /** Tekst i lirë te kërkesat e vjetra; tani periudha jepet me vite */
  personalDocsPeriod: text(60),
  personalDocsFromYear: year,
  personalDocsToYear: year,

  schoolLevels: list(keysOf(schoolLevelLabels)),
  schoolMode: z.enum(keysOf(schoolModeLabels)).nullable().default(null),
  schoolName: text(190),
  schoolBranch: text(120),
  schoolPeriod: text(60),
  schoolFromYear: year,
  schoolToYear: year,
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
  persecutionFromYear: year,
  persecutionToYear: year,
  persecutionCity: text(120),

  veteran: list(keysOf(veteranLabels)),
  veteranFromYear: year,
  veteranToYear: year,
  /** Numri i dekretit, nëse dihet */
  veteranDecree: text(60),

  notes: text(2000),

  // Vetëm kërkesa pronësore. Vendndodhja përdor `county` dhe `cityOrVillage`.
  propertyPeriod: z.enum(keysOf(propertyPeriodLabels)).nullable().default(null),
  propertyFromYear: year,
  propertyToYear: year,
  propertyDocs: list(keysOf(propertyDocLabels)),
  propertyOther: text(2000),
  previousRequest: z.boolean().nullable().default(null),
  previousProtNumber: text(40),
  previousDate: z
    .string()
    .default('')
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data nuk është e saktë'),
  previousIndications: z.enum(keysOf(previousIndicationLabels)).nullable().default(null),
  indications: z.array(indicationSchema).max(30, 'Maksimumi 30 rreshta').default([]),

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

/** Dokumentet që vërtetojnë lidhjen me pronarin, te kërkesat pronësore */
export const PROPERTY_RELATION_DOCS: RequestDocType[] = [
  'CERTIFIKATE_FAMILJARE',
  'TRUNG_FAMILJAR',
  'CERTIFIKATE_VDEKJE',
  'VENDIM_GJYKATE',
  'AKT_TRASHEGIMIE',
  'TESTAMENT',
  'DOKUMENT_ZYRTAR',
];

/** Dokumentet opsionale te seksioni i dokumenteve, sipas llojit të kërkesës */
export function optionalDocs(
  f: Pick<BiographicForm, 'relation' | 'applicantRole' | 'hasNameChange'>,
  service: ServiceType = 'BIOGRAFIKE',
): { key: string; types: RequestDocType[]; label: string; why: string }[] {
  const required = new Set(requiredDocs(f, service).flatMap((d) => d.types));
  const all: { key: string; types: RequestDocType[]; label: string; why: string }[] =
    service === 'PRONESORE'
      ? [
          ...(required.has('CERTIFIKATE_FAMILJARE')
            ? []
            : [
                {
                  key: 'lidhje-shtese',
                  types: PROPERTY_RELATION_DOCS,
                  label: 'Dokumente për lidhjen me pronarin',
                  why: 'Certifikatë familjare, trungu ose vdekjeje, vendim gjykate, dëshmi trashëgimie, testament ose dokument tjetër zyrtar.',
                },
              ]),
        ]
      : [
          {
            key: 'martese',
            types: ['CERTIFIKATE_MARTESE'],
            label: requestDocLabels.CERTIFIKATE_MARTESE,
            why: 'Nëse mbiemri ka ndryshuar pas martesës.',
          },
          {
            key: 'familjare',
            types: ['CERTIFIKATE_FAMILJARE'],
            label: requestDocLabels.CERTIFIKATE_FAMILJARE,
            why: 'Ndihmon për të vërtetuar lidhjen me personin.',
          },
        ];
  if (!required.has('PROKURE'))
    all.push({
      key: 'prokure',
      types: ['PROKURE'],
      label: requestDocLabels.PROKURE,
      why: 'Nëse keni prokurë ose autorizim nga personi për të cilin kërkoni.',
    });
  all.push({
    key: 'shtese',
    types: ['FLETE_SHTESE'],
    label: requestDocLabels.FLETE_SHTESE,
    why: 'Çdo dokument tjetër që ndihmon kërkimin: dëftesë e vjetër, librezë pune, fotokopje.',
  });
  return all;
}

/** Dokumentet e detyrueshme sipas përgjigjeve në formular */
export function requiredDocs(
  f: Pick<BiographicForm, 'relation' | 'applicantRole' | 'hasNameChange'>,
  service: ServiceType = 'BIOGRAFIKE',
) {
  const docs: {
    key: 'karta' | 'lidhja' | 'prokura' | 'gjeneralitete';
    types: RequestDocType[];
    label: string;
    why: string;
  }[] = [
    {
      key: 'karta',
      types: ['KARTE_IDENTITETI'],
      label: 'Karta e identitetit e kërkuesit',
      why: 'Ana e përparme e kartës (me foton tuaj), foto ose skanim i qartë. Kërkohet për çdo kërkesë.',
    },
  ];
  if (f.relation === 'TRASHEGIMTAR_TJETER')
    docs.push({
      key: 'lidhja',
      types: ['AKT_TRASHEGIMIE', 'KONTRATE', 'VENDIM_GJYKATE'],
      label: 'Akti i trashëgimisë, kontrata ose vendimi i gjykatës',
      why: 'Vërteton që jeni trashëgimtar ose fitues i së drejtës mbi pronën.',
    });
  else if (f.relation === 'INSTITUCION')
    docs.push({
      key: 'lidhja',
      types: ['AKT_INSTITUCIONI'],
      label: 'Shkresa e institucionit që kërkon origjinën e pronës',
      why: 'Institucioni shtetëror që ju ka kërkuar dokumentin.',
    });
  else if (f.relation && f.relation !== 'VETE_PERSONI' && service === 'PRONESORE')
    docs.push({
      key: 'lidhja',
      types: PROPERTY_RELATION_DOCS,
      label: 'Dokumenti që vërteton lidhjen me pronarin',
      why: 'Certifikatë familjare, certifikatë trungu, certifikatë vdekjeje, vendim gjykate, dëshmi trashëgimie, testament ose çdo dokument zyrtar që vërteton lidhjen tuaj me pronarin.',
    });
  else if (f.relation && f.relation !== 'VETE_PERSONI')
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
      label: 'Prokurë / autorizim',
      why: 'Aplikoni për një person tjetër: prokura ose autorizimi është i detyrueshëm.',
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
  applicantFirstName: emptyMessage('Emri i kërkuesit'),
  applicantFatherName: emptyMessage('Atësia e kërkuesit'),
  applicantLastName: emptyMessage('Mbiemri i kërkuesit'),
  relation: 'Zgjidhni lidhjen me personin',
  subjectFirstName: emptyMessage('Emri'),
  subjectLastName: emptyMessage('Mbiemri'),
  propertyPeriod: 'Zgjidhni periudhën kohore',
  previousRequest: 'Zgjidhni Po ose Jo',
  previousProtNumber: emptyMessage('Numri i protokollit'),
  previousIndications: 'Zgjidhni cilat indikacione doni të rimerrni',
  county: 'Zgjidhni qarkun',
  cityOrVillage: emptyMessage('Qyteti ose fshati'),
  schoolName: emptyMessage('Emri i shkollës'),
  schoolBranch: emptyMessage('Dega / profili'),
  persecutionCity: emptyMessage('Qyteti'),
  priority: 'Zgjidhni llojin e shërbimit',
  acceptedRules: 'Duhet të konfirmoni rregullat',
};

/**
 * Kontrolli i plotë para dërgimit.
 * Kthen { fusha: mesazhi }; bosh do të thotë që kërkesa mund të dërgohet.
 * `docTypes`: llojet e dokumenteve të ngarkuara.
 */
export function biographicIssues(
  f: BiographicForm,
  docTypes: RequestDocType[] = [],
  service: ServiceType = 'BIOGRAFIKE',
): Record<string, string> {
  const property = service === 'PRONESORE';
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

  // Lidhja dhe personi (te pronësoret: pronari)
  req('relation');
  if (!property && f.relation && !biographicRelations.some((r) => r.value === f.relation))
    e.relation = 'Të dhënat biografike jepen vetëm për vetë personin, prindin ose gjyshin';
  if (f.relation !== 'VETE_PERSONI') {
    req('subjectFirstName');
    req('subjectLastName');
  }

  // Vendi
  req('county');
  req('cityOrVillage');

  if (property) {
    propertyIssues(f, e, req);
  } else {
    biographicObjectIssues(f, e, req);
  }

  // Dokumentet
  for (const d of requiredDocs(f, service)) {
    if (!d.types.some((t) => docTypes.includes(t))) e[`doc.${d.key}`] = `Ngarkoni: ${d.label.toLowerCase()}`;
  }

  // Shërbimi dhe konfirmimi
  req('priority');
  req('acceptedRules');
  return e;
}

type Req = (k: keyof BiographicForm) => void;

function propertyIssues(f: BiographicForm, e: Record<string, string>, req: Req) {
  req('propertyPeriod');
  if (f.propertyPeriod === 'PAS_1945') {
    if (f.propertyFromYear === null) e.propertyFromYear = emptyMessage('Viti i fillimit');
    else if (f.propertyFromYear < 1945) e.propertyFromYear = 'Për këtë periudhë viti fillon nga 1945';
    if (f.propertyToYear === null) e.propertyToYear = emptyMessage('Viti i mbarimit');
    else if (f.propertyFromYear !== null && f.propertyToYear < f.propertyFromYear)
      e.propertyToYear = 'Nuk mund të jetë para vitit të fillimit';
    else if (f.propertyFromYear !== null && f.propertyToYear - f.propertyFromYear > PROPERTY_PERIOD_MAX_YEARS)
      e.propertyToYear = `Periudha mund të jetë deri në ${PROPERTY_PERIOD_MAX_YEARS} vjet`;
  }
  if (f.propertyDocs.length === 0 && !f.propertyOther.trim())
    e.objects = 'Zgjidhni dokumentet që kërkoni ose përshkruajini te "Tjetër"';

  if (f.previousRequest === null) e.previousRequest = need.previousRequest;
  if (f.previousRequest) {
    req('previousProtNumber');
    req('previousIndications');
    if (f.previousIndications === 'DISA') {
      if (!f.indications.length) e.indications = 'Shtoni të paktën një indikacion';
      f.indications.forEach((x, i) => {
        if (!x.fond.trim()) e[`indications.${i}.fond`] = emptyMessage('Fondi');
      });
    }
  }
}

/** Periudha me vite: e detyrueshme, nga ≤ deri, jo më shumë se 5 vjet */
function yearRange(
  e: Record<string, string>,
  fromKey: string,
  toKey: string,
  from: number | null,
  to: number | null,
  max = SEARCH_PERIOD_MAX_YEARS,
) {
  if (from === null) e[fromKey] = emptyMessage('Viti i fillimit');
  if (to === null) e[toKey] = emptyMessage('Viti i mbarimit');
  else if (from !== null && to < from) e[toKey] = 'Nuk mund të jetë para vitit të fillimit';
  else if (from !== null && to - from > max) e[toKey] = `Periudha mund të jetë deri në ${max} vjet`;
}

function biographicObjectIssues(f: BiographicForm, e: Record<string, string>, req: Req) {
  // Objekti i kërkesës
  if (!hasObject(f)) e.objects = 'Zgjidhni të paktën një nga të dhënat që kërkoni';

  if (f.personalDocs.length > 0)
    yearRange(e, 'personalDocsFromYear', 'personalDocsToYear', f.personalDocsFromYear, f.personalDocsToYear);

  if (f.schoolLevels.length > 0) {
    req('schoolName');
    req('schoolBranch');
    yearRange(e, 'schoolFromYear', 'schoolToYear', f.schoolFromYear, f.schoolToYear);
  }

  f.workPeriods.forEach((w, i) => {
    if (!w.institution.trim()) e[`workPeriods.${i}.institution`] = emptyMessage('Institucioni');
    if (!w.place.trim()) e[`workPeriods.${i}.place`] = emptyMessage('Qyteti ose fshati');
    yearRange(e, `workPeriods.${i}.fromYear`, `workPeriods.${i}.toYear`, w.fromYear, w.toYear);
  });

  if (f.appointmentDismissal) {
    if (f.appointmentExactDate) {
      if (!f.appointmentDate) e.appointmentDate = emptyMessage('Data');
    } else
      yearRange(
        e,
        'appointmentFromYear',
        'appointmentToYear',
        f.appointmentFromYear,
        f.appointmentToYear,
        APPOINTMENT_MAX_YEARS,
      );
  }

  if (f.persecution.length > 0) {
    req('persecutionCity');
    yearRange(e, 'persecutionFromYear', 'persecutionToYear', f.persecutionFromYear, f.persecutionToYear);
  }

  if (f.veteran.length > 0) yearRange(e, 'veteranFromYear', 'veteranToYear', f.veteranFromYear, f.veteranToYear);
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
  /** Vetëm te fatura e fletëve të përgjigjes */
  pages: number | null;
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
  /** Mandati i pagesës për kopjet është ngarkuar dhe pret verifikimin */
  pagesSlipInReview: boolean;
}

/** Skedarët e përgjigjes, siç i sheh qytetari pasi miratohet */
export type ResponseFileType = 'SHKRESE_PERCJELLESE' | 'MATERIAL_PERGJIGJE';
export const responseFileLabels: Record<ResponseFileType, string> = {
  SHKRESE_PERCJELLESE: 'Shkresa',
  MATERIAL_PERGJIGJE: 'Përgjigjja',
};

/** Si i sheh qytetari skedarët e përgjigjes: shkresa e nënshkruar dhe dokumentet e specialistëve */
export const citizenResponseFileLabels: Record<ResponseFileType | 'PERGJIGJE_SPECIALISTI', string> = {
  SHKRESE_PERCJELLESE: 'Shkresa e nënshkruar',
  MATERIAL_PERGJIGJE: 'Përgjigjja',
  PERGJIGJE_SPECIALISTI: 'Dokument i përgjigjes',
};

/* ───────────── Rishikimi ───────────── */

/** Qytetari mund të kërkojë rishikim të përgjigjes brenda kësaj kohe nga dërgimi (ditë kalendarike) */
export const APPEAL_DAYS = 14;
export type AppealStatus = 'HAPUR' | 'REFUZUAR' | 'PRANUAR';
export const appealStatusLabels: Record<AppealStatus, string> = {
  HAPUR: 'Në shqyrtim',
  REFUZUAR: 'Nuk u pranua',
  PRANUAR: 'U pranua: përgjigjja u rishikua',
};
/** Kartela e rishikimit: arsyet, sipas formularit tip të Drejtorisë së Shërbimeve Arkivore */
export const revisionReasonLabels = {
  EMER_TJETER: 'Kërkohen të dhëna me emër tjetër',
  PERIUDHE_TJETER: 'Kërkohen të dhëna në tjetër periudhë',
  DOKUMENTACION: 'Plotësim i dokumentacionit të munguar',
  INDIKACIONE: 'Kërkohen indikacione shtesë nga ato të kërkuara më herët',
  VENDNDODHJE: 'Kërkohen të dhëna në qark/rreth/qytet/lagje/fshat tjetër',
  TJETER: 'Tjetër',
  RIFRESKIM: 'Rifreskim dokumentesh',
} as const;
export type RevisionReasonType = keyof typeof revisionReasonLabels;
export const REVISION_REASONS = Object.keys(revisionReasonLabels) as RevisionReasonType[];
/** Rifreskimi i dokumenteve nuk ka "Cilëso": bashkëlidhet përgjigjja e marrë më parë */
export const revisionNeedsDetail = (t: RevisionReasonType) => t !== 'RIFRESKIM';
export const REVISION_NOTICE =
  'Nëse ndryshoni objektin e kërkesës (të dhëna të tjera nga ato që kërkuat), kërkesa trajtohet si aplikim i ri me procedurën e përzgjedhur.';
export interface RevisionReason {
  type: RevisionReasonType;
  detail: string;
}
export const revisionOutcomeLabels = { POZITIVE: 'Pozitive', NEGATIVE: 'Negative' } as const;
export type RevisionOutcome = keyof typeof revisionOutcomeLabels;

const REVISION_REASONS_MAX = 7;
export const appealSchema = z
  .object({
    reasons: z
      .array(
        z.object({
          type: z.enum(Object.keys(revisionReasonLabels) as [RevisionReasonType, ...RevisionReasonType[]]),
          detail: z.string().trim().max(1000, 'Maksimumi 1000 karaktere').default(''),
        }),
      )
      .max(REVISION_REASONS_MAX)
      .default([]),
    acknowledged: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (!v.reasons.length) ctx.addIssue({ code: 'custom', path: ['reasons'], message: 'Zgjidhni arsyen e rishikimit' });
    v.reasons.forEach((r, i) => {
      if (revisionNeedsDetail(r.type) && r.detail.length < 3)
        ctx.addIssue({ code: 'custom', path: ['reasons', i, 'detail'], message: 'Cilësoni çfarë kërkoni' });
    });
    if (!v.acknowledged)
      ctx.addIssue({ code: 'custom', path: ['acknowledged'], message: 'Konfirmoni që e keni lexuar njoftimin' });
  })
  .transform((v) => ({
    reasons: REVISION_REASONS.flatMap((t) => v.reasons.filter((r) => r.type === t).slice(0, 1)),
  }));
/** Arsyet e kartelës si tekst, për historikun dhe email-in */
export const revisionText = (reasons: RevisionReason[]) =>
  reasons
    .map((r) => (r.detail ? `${revisionReasonLabels[r.type]}: ${r.detail}` : revisionReasonLabels[r.type]))
    .join('; ');
export type AppealInput = z.input<typeof appealSchema>;
export interface RequestAppeal {
  id: string;
  reason: string;
  /** Arsyet e kartelës së rishikimit; bosh te ankimet e vjetra me tekst të lirë */
  reasons: RevisionReason[];
  /** Rezultati i rishikimit, kur dërgohet përgjigjja e rishikuar */
  outcome: RevisionOutcome | null;
  status: AppealStatus;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  forwardedAt: string | null;
}
/** Afati i fundit i ankimit për një përgjigje të dërguar */
export const appealDeadline = (publishedAt: string | Date) =>
  new Date(new Date(publishedAt).getTime() + APPEAL_DAYS * 86_400_000);
export interface ResponseFile {
  id: string;
  type: ResponseFileType | 'PERGJIGJE_SPECIALISTI';
  /** Institucioni që e ngarkoi dokumentin (AQSH, ASHV, FA, MB) */
  institution: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface BiographicRequestDetail extends RequestSummary {
  form: BiographicForm;
  documents: RequestDocument[];
  invoice: RequestInvoice | null;
  /** Fatura e fletëve të përgjigjes, kur punonjësi e ka lëshuar */
  pagesInvoice: RequestInvoice | null;
  /** Mesazhi i punonjësit për statusin aktual (p.sh. çfarë duhet plotësuar) */
  staffMessage: string | null;
  /** Përgjigjja e miratuar; bosh deri sa përgjegjësi i Sektorit ta miratojë */
  response: { publishedAt: string; version: number; files: ResponseFile[] } | null;
  /** Ankimi i fundit për përgjigjen (nëse ka) */
  appeal: RequestAppeal | null;
  /** A mund të ankohet tani qytetari për përgjigjen */
  canAppeal: boolean;
  /** Kërkuesi kur aplikon vetë: të dhënat nga llogaria e verifikuar */
  account: {
    firstName: string;
    fatherName: string;
    lastName: string;
    phone: string;
    idVerified: boolean;
    idCheckRequired: boolean;
  };
}

/* ───────────── Përmbledhja e të dhënave të kërkuara ───────────── */

const names = <T extends string>(list: T[], labels: Record<T, string>) => list.map((k) => labels[k]).join(', ');
const withPeriod = (s: string, period: string) => (period ? `${s} (${period})` : s);

/**
 * Të dhënat që kërkohen, si rreshta [etiketa, vlera].
 * `full`: për punonjësin, me të gjitha hollësitë dhe shënimet e plota.
 */
/** Periudha me vite; te kërkesat e vjetra, teksti i lirë */
const span = (from: number | null, to: number | null, legacy = '') =>
  from || to ? [from, to].filter(Boolean).join('–') : legacy;

export function biographicObjectRows(v: BiographicForm, full = false): [string, string][] {
  const rows: [string, string][] = [];
  if (v.personalDocs.length)
    rows.push([
      'Dokumente personale',
      withPeriod(
        names(v.personalDocs, personalDocLabels),
        span(v.personalDocsFromYear, v.personalDocsToYear, v.personalDocsPeriod),
      ),
    ]);
  if (v.schoolLevels.length) {
    const parts = [
      names(v.schoolLevels, schoolLevelLabels),
      v.schoolName,
      span(v.schoolFromYear, v.schoolToYear, v.schoolPeriod),
    ];
    if (full)
      parts.push(
        v.schoolBranch,
        v.schoolMode ? schoolModeLabels[v.schoolMode] : '',
        v.registryNumber && `amza ${v.registryNumber}`,
      );
    if (v.studyRightGrant) parts.push('e drejtë studimi');
    rows.push(['Dokumente shkollore', parts.filter(Boolean).join(' · ')]);
  }
  if (v.workPeriods.length)
    rows.push([
      'Vite pune',
      v.workPeriods
        .map(
          (w) =>
            `${[w.institution, w.place].filter(Boolean).join(', ')} (${w.fromYear ?? '?'}–${w.toYear ?? '…'})` +
            (full && w.appointedBy ? `, emëruar nga ${w.appointedBy}` : ''),
        )
        .join('; '),
    ]);
  if (v.appointmentDismissal)
    rows.push([
      'Emërim / largim / pushim',
      v.appointmentExactDate
        ? v.appointmentDate.split('-').reverse().join('.')
        : `${v.appointmentFromYear ?? '?'}–${v.appointmentToYear ?? '?'}`,
    ]);
  if (v.persecution.length)
    rows.push([
      'Ish të përndjekur',
      withPeriod(
        [names(v.persecution, persecutionLabels), v.persecutionCity].filter(Boolean).join(', '),
        span(v.persecutionFromYear, v.persecutionToYear, v.persecutionPeriod),
      ),
    ]);
  if (v.veteran.length)
    rows.push([
      'Veteranë',
      withPeriod(
        [names(v.veteran, veteranLabels), v.veteranDecree && `dekreti nr. ${v.veteranDecree}`]
          .filter(Boolean)
          .join(', '),
        span(v.veteranFromYear, v.veteranToYear),
      ),
    ]);
  if (v.notes) rows.push(['Shënime', full || v.notes.length <= 140 ? v.notes : `${v.notes.slice(0, 140)}…`]);
  return rows;
}

/** Të dhënat që kërkohen te një kërkesë pronësore, si rreshta [etiketa, vlera] */
export function propertyObjectRows(v: BiographicForm): [string, string][] {
  const rows: [string, string][] = [];
  if (v.propertyPeriod) {
    const range =
      v.propertyPeriod === 'PAS_1945' && v.propertyFromYear
        ? ` (${v.propertyFromYear}–${v.propertyToYear ?? '…'})`
        : '';
    rows.push(['Periudha', propertyPeriodLabels[v.propertyPeriod] + range]);
  }
  if (v.propertyDocs.length) rows.push(['Dokumentet', names(v.propertyDocs, propertyDocLabels)]);
  if (v.propertyOther) rows.push(['Tjetër', v.propertyOther]);
  if (v.previousRequest !== null)
    rows.push([
      'Kërkesë e mëparshme në AQSH',
      v.previousRequest
        ? [
            'Po',
            v.previousProtNumber && `nr. prot. ${v.previousProtNumber}`,
            v.previousDate && `datë ${v.previousDate.split('-').reverse().join('.')}`,
            v.previousIndications &&
              `rimerr: ${previousIndicationLabels[v.previousIndications].replace(', konkretisht', '').toLowerCase()}`,
          ]
            .filter(Boolean)
            .join(' · ')
        : 'Jo',
    ]);
  if (v.previousRequest && v.previousIndications === 'DISA' && v.indications.length)
    rows.push([
      'Indikacionet',
      v.indications.map((x) => `F.${x.fond}, V.${x.year}, D.${x.file}, fl.${x.sheet}`).join('; '),
    ]);
  return rows;
}

export const objectRows = (service: ServiceType, v: BiographicForm, full = false) =>
  service === 'PRONESORE' ? propertyObjectRows(v) : biographicObjectRows(v, full);
